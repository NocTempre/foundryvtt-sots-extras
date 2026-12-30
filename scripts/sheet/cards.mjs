/**
 * Targets and damage on the module's chat cards. A damage or attack roll
 * names the tokens its roller had targeted; under the result each target gets
 * a line: an attack says whether it reached the target's Threshold, damage
 * offers to apply itself to the track it hurts, less the target's Armor or
 * Grit (damage-math.mjs). Applying writes the same data the sheets write: a
 * hero's Health or Morale ability, a foe's resource.
 *
 * A hero's Warfare, Sway or Sorcery test is the system's own card; it gets
 * the same target lines, stamped as the message is created. This file is what
 * happens to a card by itself, as it is made and rolled; what a press does to
 * it is in card-acts.mjs.
 */
import { MODULE_ID } from "./pack.mjs";
import { critOf, damageModifierOf, hitTargets, shotOf } from "./card-hits.mjs";
import { actorOf } from "./tracks.mjs";
import { thresholdAgainst } from "../rules/field.mjs";
import { FACES, int } from "../numbers.mjs";
import { words } from "../text.mjs";
import { FOE_SEEN } from "../rules/sees.mjs";
import { buyDice, hitDamage, rollOf } from "./damage-roll.mjs";
import { hurt } from "./track-test.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { aidFor, giveAid, spendAid } from "../rules/teamwork.mjs";
import { strikeArea } from "../rules/area.mjs";
import { CARD, cardOf, noteCard, pending, targetsNow, tracksOf } from "./card-store.mjs";
import { raged } from "../rules/powers.mjs";
import { weaponOf } from "./ability-item.mjs";
import { hitTracks, routeFrom } from "./layout.mjs";
import { piercing, spendRaise } from "../rules/round-boost.mjs";
import { roleOf } from "./abilities.mjs";
import { effectsOn, nowOf, swap } from "../rules/effects.mjs";
import { NOW } from "../rules/effect-math.mjs";
import { THRESHOLD } from "./damage-math.mjs";
import { settled, settling } from "../rules/options.mjs";
import { registerCardActs } from "./card-acts.mjs";
import { onCard } from "../chat.mjs";
import { render } from "./card-draw.mjs";
import { registerBest } from "./best-thing.mjs";

/** @typedef {import("./card-store.mjs").Card} Card */
/** @typedef {import("./card-store.mjs").Attack} Attack */

const t = words("Card");

/**
 * Keeps each target's Thresholds on an attack card as it is made.
 * @param {any} message
 */
function stampThresholds(message) {
  const card = cardOf(message);
  if (card?.kind !== "attack" || card.thresholds || !card.targets.length) return;
  const attacker = foundry.documents.ChatMessage.getSpeakerActor(message.speaker);
  const shot = shotOf(card);
  const met = card.targets.map((x) => {
    const actor = actorOf(x.uuid);
    const on = (/** @type {"health"|"morale"} */ track) => {
      const { total, parts } = actor ? thresholdAgainst(actor, track, attacker, shot) : { total: 0, parts: [] };
      // what the roller typed over it for this attack
      const by = int(card.moved?.[track]);
      return by ? { total: total + by, parts: [...parts, t("Moved", { n: by > 0 ? `+${by}` : `−${-by}` })] } : { total, parts };
    };
    return { health: on("health"), morale: on("morale") };
  });
  const why = met.map((m) => ({ health: m.health.parts.join(", "), morale: m.morale.parts.join(", ") }));
  // rolled against the one foe's Threshold, which the system's own line would tell the players
  if (card.targets.length === 1 && message.type === "abilityTest" && actorOf(card.targets[0].uuid)?.type === "npc" && /** @type {any} */ (game.settings)?.get(MODULE_ID, FOE_SEEN) !== "all") message.updateSource({ "system.difficulty.hidden": true });
  message.updateSource({ [`${CARD}.thresholds`]: met.map((m) => ({ health: m.health.total, morale: m.morale.total })), ...(why.some((w) => w.health || w.morale) ? { [`${CARD}.why`]: why } : {}) });
}

/**
 * A result raised by a best thing in life once its damage was rolled earns the critical dice it now reaches.
 * @param {any} message
 * @param {Card} card
 */
async function moreCritical(message, card) {
  const { damage } = card;
  if (!damage || card.own || card.help || int(card.fixed) || Object.keys(card.applied ?? {}).length || !hitTargets(message, card).length) return;
  const dice = critOf(message, card) - int(damage.critDice);
  if (dice < 1) return;
  const total = int(damage.total) + (await rollOf(`${dice}d6`));
  await noteCard(message, { damage: { formula: `${damage.formula} + ${dice}d6`, total, critDice: int(damage.critDice) + dice, crit: damage.crit ?? { formula: damage.formula, total: damage.total } } });
}

/** @typedef {{id: string, dice: number, by: string}[][]} Waiting the help waiting against each target */

/** What each ally's help adds to the targets hit. */
async function aidDice(/** @type {Card} */ card, /** @type {Waiting} */ waiting, /** @type {Card["targets"]} */ hit) {
  /** @type {Record<string, {n: number, dice: number, by: string}>} */
  const aid = {};
  for (const [at, list] of waiting.entries()) {
    const dice = list.reduce((n, a) => n + int(a.dice), 0);
    if (dice && hit.includes(card.targets[at])) aid[at] = { n: await rollOf(`${dice}d6`), dice, by: list.map((a) => a.by).join(", ") };
  }
  return aid;
}

/** A berserk attacker's allies' dice show their highest too; what it cost in all. */
async function rageAid(/** @type {any} */ actor, /** @type {Awaited<ReturnType<typeof aidDice>>} */ aid) {
  let cost = 0;
  for (const a of Object.values(aid)) {
    const more = FACES * a.dice - a.n;
    if (more > 0) await hurt(actor, "morale", more);
    cost += more;
    a.n = FACES * a.dice;
  }
  return cost;
}

/** A teamwork attack that hit gives an ally dice against that foe. */
async function giveHelp(/** @type {any} */ message, /** @type {Card} */ card, /** @type {any} */ actor, /** @type {Card["targets"][number]} */ foe) {
  const crit = critOf(message, card);
  const { dice, area } = await buyDice(actor, card.extra);
  const given = int(rulesValues().teamDice) + crit + dice;
  await giveAid(actor, String(card.help?.id), actorOf(foe.uuid), given);
  await noteCard(message, { helped: { dice: given, foe: foe.name } });
  if (area) await strikeArea(actor, area, foe, tracksOf(card));
}

/** Rolls the damage of an attack that hit, with the help its attacker's allies gave. */
async function rollHit(/** @type {any} */ message, /** @type {Card} */ card, /** @type {any} */ actor, /** @type {Waiting} */ waiting) {
  const hit = hitTargets(message, card);
  const crit = critOf(message, card);
  const aid = await aidDice(card, waiting, hit);
  // a hero's spend is the system test's; a foe's, from one of its pools, is on the card
  const spent = message.type === "abilityTest" ? int(message.system?.spend) + int(card.lent) : int(card.spent);
  const { area, ...rolled } = await hitDamage(actor, { spent, crit, modifier: card.modifier ?? 0, fixed: card.fixed ?? 0, dice: card.dice, extra: card.extra });
  const { damage, fury } = await raged(actor, card, rolled);
  const cost = fury === undefined ? {} : { fury: fury + (await rageAid(actor, aid)) };
  await noteCard(message, { ...card, damage, ...cost, ...(Object.keys(aid).length ? { aid } : {}) });
  if (area) await strikeArea(actor, area, hit[0], tracksOf(card));
}

/**
 * Rolls a hit's damage onto the attack card it came from, once, on the
 * roller's client: a test the GM rolls later gets it when its roll lands.
 * @param {any} message
 * @param {string} userId
 */
async function damageOnHit(message, userId) {
  const card = cardOf(message);
  if (userId !== game.user?.id || card?.kind !== "attack" || !message.isOwner) return;
  if (card.damage) {
    await moreCritical(message, card);
    return;
  }
  if (card.maneuver || card.helped || !message.rolls?.length) return;
  const targets = hitTargets(message, card);
  const actor = foundry.documents.ChatMessage.getSpeakerActor(message.speaker);
  // the help waiting against these foes is used by this attack, hit or miss
  const waiting = card.help ? [] : (card.missed ?? card.targets.map((x) => (actorOf(x.uuid) ? aidFor(actor, actorOf(x.uuid)) : [])));
  const fresh = card.missed ? [] : waiting.flat();
  if (fresh.length) void spendAid(actor, fresh.map((a) => a.id));
  if (targets.length) await (card.help ? giveHelp(message, card, actor, targets[0]) : rollHit(message, card, actor, waiting));
  // a miss keeps what it used up, for a best thing in life to make a hit of it
  else if (fresh.length) await noteCard(message, { missed: waiting });
}

/** Those of these that have anything to say. */
const filled = (/** @type {Record<string, unknown>} */ values) => Object.fromEntries(Object.entries(values).filter(([, v]) => v));

/** What the attack's window chose, as its card carries it. */
function chosen(/** @type {Partial<Attack>} */ { moved, sphere, lent, penaltyWhy, extra, maneuver, puts, raised, help, any, bonus = 0, penalty = 0 }) {
  return { ...filled({ moved, sphere, lent, dice: any?.dice, penaltyWhy, extra }), bonus, penalty, ...filled(maneuver ? { maneuver, puts, raised } : { help }) };
}

/** The hero's weapon for an attack, which adds its damage modifier to a hit, its tags and its reach. */
function weaponFor(/** @type {any} */ ability, /** @type {import("./layout.mjs").Role} */ role, /** @type {string} */ key, /** @type {string|undefined} */ id) {
  const weapon = ability.parent?.items?.get(id ?? "") ?? weaponOf(ability.parent, key);
  const [own, held] = [routeFrom(role), routeFrom(weapon?.system)];
  const route = piercing(ability.parent, { drain: [...own.drain, ...held.drain], tags: [...new Set([...own.tags, ...held.tags])] });
  return { weapon, route };
}

/**
 * Stamps the roller's targets on a hero's combat test, the system's own card.
 * @param {any} message
 */
function stampTest(message) {
  if (message.type !== "abilityTest") return;
  const uuid = String(message.system?.abilityUuid ?? "");
  const ability = /** @type {any} */ (foundry.utils.fromUuidSync(uuid));
  const key = String(ability?.getFlag?.(MODULE_ID, "key") ?? "");
  const targets = targetsNow();
  const attack = /** @type {Partial<Attack>} */ (pending.get(uuid) ?? {});
  pending.delete(uuid);
  const role = roleOf(ability, MODULE_ID);
  const hurts = attack.any ? attack.tracks : role.hurts;
  if (!hurts?.length || !targets.length) return;
  const { weapon, route } = weaponFor(ability, role, key, attack.weapon);
  const rating = attack.rating ?? int(ability.system?.rating);
  // an ability the hero has no rank in hits more weakly
  const modifier = damageModifierOf(weapon, attack.ready ? 1 : rating, ability.parent, key) + int(attack.modifier);
  message.updateSource({ [CARD]: {
    kind: "attack", ability: key, name: String(ability.name), targets, rating,
    ...(weapon ? { weapon: weapon.id, ranges: [...weapon.system.ranges], modifier } : filled({ modifier })),
    tracks: attack.tracks ?? hitTracks(role),
    dodgeable: attack.any?.dodgeable ?? role.dodgeable,
    ...filled({ route }),
    ...chosen(attack),
  } });
}

/** A foe that stopped to talk stops talking once anyone attacks it. */
async function endTalks(/** @type {any} */ message) {
  const card = cardOf(message);
  if (card?.kind !== "attack" || !game.users?.activeGM?.isSelf) return;
  for (const actor of new Set(card.targets.map((x) => actorOf(x.uuid)))) if (nowOf(actor).talks) await swap(actor, effectsOn(actor).filter((e) => e.system.changes.some((/** @type {any} */ c) => c.key === `${NOW}.talks`)).map((e) => e.getFlag(MODULE_ID, "effect")));
}

export function registerCards() {
  Hooks.on("createChatMessage", (/** @type {any} */ message) => {
    void endTalks(message);
  });
  // a Threshold an Investigative point raised was raised for one attack: this one met it
  Hooks.on("createChatMessage", (/** @type {any} */ message) => {
    const card = cardOf(message);
    if (card?.kind !== "attack" || !game.users?.activeGM?.isSelf) return;
    for (const x of card.targets) for (const track of tracksOf(card)) void spendRaise(actorOf(x.uuid), THRESHOLD[track]);
  });
  Hooks.on("createChatMessage", (/** @type {any} */ message, /** @type {any} */ _options, /** @type {string} */ userId) => {
    if (userId === game.user?.id) void settled(message).then(() => damageOnHit(message, userId));
  });
  Hooks.on("updateChatMessage", (/** @type {any} */ message, /** @type {any} */ changes, /** @type {any} */ _options, /** @type {string} */ userId) => {
    if (changes.rolls && !settling(message.id)) void damageOnHit(message, userId);
  });
  registerCardActs();
  Hooks.on("preCreateChatMessage", (/** @type {any} */ message) => {
    stampTest(message);
    stampThresholds(message);
  });
  onCard(render);
  registerBest();
}
