/**
 * Targets and damage on the module's chat cards. A damage or attack roll
 * names the tokens its roller had targeted; under the result each target gets
 * a line: an attack says whether it reached the target's Threshold, damage
 * offers to apply itself to the track it hurts, less the target's Armor or
 * Grit (damage-math.mjs). Applying writes the same data the sheets write: a
 * hero's Health or Morale ability, a foe's resource. Who may apply: whoever
 * rolled the card (or a GM); a player who does not own the target has the
 * active GM's client make the write (relay.mjs), and the card records it once.
 *
 * A hero's Warfare, Sway or Sorcery test is the system's own card; it gets
 * the same target lines, stamped as the message is created.
 */
import { followTest } from "../rules/follow.mjs";
import { guarded, optionOn, settled, settling } from "../rules/options.mjs";
import { MODULE_ID } from "./pack.mjs";
import { SOAK, THRESHOLD, attackOutcome, damageTaken, drainSteps, hits } from "./damage-math.mjs";
import { buyDice, hitDamage, rollOf, rollTest } from "./rolls.mjs";
import { CIRCLES, lacksTrack } from "./layout.mjs";
import { defaultRole, roleOf } from "./abilities.mjs";
import { hitTracks, routeFrom, routed } from "./layout.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { gmHere, onRelay, relay } from "../relay.mjs";
import { halvedNow, statNow } from "../rules/round-boost.mjs";
import { charmOver, wornFor } from "../rules/worn.mjs";
import { giveBack, useUp } from "../rules/uses.mjs";
import { afterHit, beforeHit, raged, undoHit } from "../rules/powers.mjs";
import { steppedRules } from "../rules/power-math.mjs";
import { FLAG as WARDS, drawOn, wardOver, warded } from "../rules/wards.mjs";
import { otherSays, reachOf, soakAgainst, thresholdAgainst } from "../rules/field.mjs";
import { aidFor, alsoNear, giveAid, spendAid } from "../rules/teamwork.mjs";
import { hasTag } from "../rules/fight-math.mjs";
import { strikeArea } from "../rules/area.mjs";
import { weaponOf } from "./ability-item.mjs";

const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Card.${key}`, data) ?? key;
const esc = (/** @type {string} */ s) => foundry.utils.escapeHTML(String(s));
const num = (/** @type {unknown} */ v) => Math.trunc(Number(v) || 0);
const teamSays = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Team.${key}`, data) ?? key;
const wardSays = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Ward.${key}`, data) ?? key;

/** @typedef {{kind: "attack"|"damage", ability: string, raised?: number, name?: string, modifier?: number, fixed?: number, spent?: number, targets: {uuid: string, name: string}[], applied?: Record<string, number>, bonus?: number, penalty?: number, rating?: number, maneuver?: string, choices?: Record<string, {accept: boolean, n: number, tested?: boolean}>, dodged?: Record<string, boolean>, extra?: any, tracks?: ("health"|"morale")[], dodgeable?: boolean, damage?: import("./rolls.mjs").Damage, own?: Record<string, import("./rolls.mjs").Damage>, aid?: Record<string, {n: number, dice: number, by: string}>, help?: {id: string, name: string}|null, helped?: {dice: number, foe: string}, eased?: Record<string, number>, route?: import("./layout.mjs").Route, drained?: Record<string, {name: string, n: number}[]>, undo?: Record<string, {rest: number, pools: {id: string, n: number}[], ward?: string, paid?: import("../rules/powers.mjs").Paid}>, thresholds?: {health: number, morale: number}[], why?: {health: string, morale: string}[], ranges?: number[], penaltyWhy?: string, weapon?: string, sphere?: string, lent?: number, surge?: number, fury?: number, guard?: Record<string, number>, powers?: Record<string, import("../rules/powers.mjs").Did>}} Card surge: what a weapon added to the attack; fury: the Morale a berserk hit cost; lent: Sorcery points an item lent; guard: what a target's token takes off a Maneuver */

/** Dodges under way: the Athletics test's ability uuid, to the attack card and target it answers. */
const dodges = new Map();

/**
 * The Athletics ability a hero may dodge a Warfare attack with: rated at the
 * rules' Talent rank or higher.
 * @param {any} actor
 */
function dodger(actor) {
  const rank = rulesValues().talentRank;
  if (typeof rank !== "number" || actor?.type !== "pc") return null;
  const item = actor.items?.find((/** @type {any} */ i) => i.type === "generalAbility" && roleOf(i, MODULE_ID).talentUse === "dodge");
  return item && num(item.system.rating) >= rank ? item : null;
}

/**
 * The Difficulty of dodging an attack.
 * @param {any} actor
 * @param {number} total the attack's
 */
const dodgeAt = (actor, total) => total + (wornFor(actor, "meets").length ? 0 : 1);

/**
 * Marks a target as having dodged the attack.
 * @param {any} message the attack card
 * @param {number} at the target's place on the card
 */
async function markDodged(message, at) {
  const card = /** @type {Card} */ (message.getFlag(MODULE_ID, "card"));
  if (!card || card.kind !== "attack" || !card.targets[at]) return;
  await message.setFlag(MODULE_ID, "card", { ...card, dodged: { ...card.dodged, [at]: true } });
}

/** What the test dialog chose for the attack it is about to roll, by ability uuid. */
const pending = new Map();

/**
 * Hands the test dialog's bonus and the attacker's rating to the card the
 * system is about to post for that ability.
 * @param {string} uuid the ability
 * @param {{bonus: number, penalty: number, rating: number, maneuver: string, raised?: number, help?: {id: string, name: string}|null, extra?: any, weapon?: string, penaltyWhy?: string, tracks?: ("health"|"morale")[], modifier?: number, sphere?: string, lent?: number}} attack tracks, modifier and sphere: what an item's Sphere hurts, adds and is called; lent: the Sorcery points an item lent
 */
export function pendAttack(uuid, attack) {
  pending.set(uuid, attack);
}

/** @typedef {{typed: number, sent: number, bonus: number, raise: number, why: string[]}} Asked */

/** @type {Map<string, Asked>} the Difficulty each test was asked at, by ability, until its card is made */
const asked = new Map();

/**
 * Keeps how the Difficulty a test sends the system was made, for its card.
 * @param {string} uuid the ability
 * @param {Asked} difficulty
 */
export function pendDifficulty(uuid, difficulty) {
  asked.set(uuid, difficulty);
}

/**
 * A line under a test's card saying how the system's Difficulty was made:
 * the typed one, less the bonuses, plus the bands.
 * @param {any} message
 * @param {HTMLElement} html
 */
function sayDifficulty(message, html) {
  const d = /** @type {Asked|undefined} */ (message.getFlag(MODULE_ID, "difficulty"));
  const content = html.querySelector(".message-content");
  if (!d || !content || content.querySelector(".sots-card-difficulty")) return;
  const parts = [t("Typed", { n: d.typed }), d.bonus ? t("LessBonus", { n: d.bonus }) : "", d.raise ? t("More", { n: d.raise, why: d.why.join(", ") }) : "", d.sent !== d.typed - d.bonus + d.raise ? t("Floor") : ""].filter(Boolean);
  const line = document.createElement("div");
  line.className = "sots-extras sots-card-difficulty";
  line.textContent = t("Difficulty", { n: d.sent, parts: parts.join(", ") });
  content.append(line);
}

/**
 * The attack's result: the roll, plus the bonus the system's Difficulty took
 * off, less what the attacker's bands put on it.
 * @param {any} message
 * @param {Card} card
 */
export const attackTotal = (message, card) => num(message.rolls?.[0]?.total) + num(card.bonus) + num(card.surge) - num(card.penalty);

/**
 * What the attack did to one target on one track: hit, critical, extra foes.
 * @param {any} message
 * @param {Card} card
 * @param {any} actor the target
 * @param {"health"|"morale"} track
 */
export const outcome = (message, card, actor, track) => (lacksTrack(actor, track) ? { hit: false, crit: 0, extra: 0 } : attackOutcome(attackTotal(message, card), thresholdOf(card, actor, track), num(card.rating), steppedRules(rulesValues(), card.route?.tags ?? [])));

/**
 * A target's Threshold as the attack met it: kept on the card when it was
 * rolled, so a boost that ends or a Threshold edited later does not change
 * the hit. A card without one reads the target's now.
 * @param {Card} card
 * @param {any} actor the target
 * @param {"health"|"morale"} track
 */
function thresholdOf(card, actor, track) {
  const at = card.targets.findIndex((x) => actorOf(x.uuid) === actor);
  const kept = card.thresholds?.[at]?.[track];
  return typeof kept === "number" ? kept : statNow(actor, THRESHOLD[track], { ability: card.ability });
}

/**
 * Keeps each target's Thresholds on an attack card as it is made.
 * @param {any} message
 */
function stampThresholds(message) {
  const card = /** @type {Card|undefined} */ (message.getFlag(MODULE_ID, "card"));
  if (card?.kind !== "attack" || card.thresholds || !card.targets?.length) return;
  const attacker = foundry.documents.ChatMessage.getSpeakerActor(message.speaker);
  const shot = { ability: card.ability, reach: card.ranges?.length ? card.ranges : reachOf(card.ability) };
  const met = card.targets.map((x) => {
    const actor = actorOf(x.uuid);
    const on = (/** @type {"health"|"morale"} */ track) => (actor ? thresholdAgainst(actor, track, attacker, shot) : { total: 0, parts: [] });
    return { health: on("health"), morale: on("morale") };
  });
  const why = met.map((m) => ({ health: m.health.parts.join(", "), morale: m.morale.parts.join(", ") }));
  message.updateSource({ [`flags.${MODULE_ID}.card.thresholds`]: met.map((m) => ({ health: m.health.total, morale: m.morale.total })), ...(why.some((w) => w.health || w.morale) ? { [`flags.${MODULE_ID}.card.why`]: why } : {}) });
}

const appliedKey = (/** @type {number} */ at, /** @type {string} */ track) => `${at}-${track}`;

/** The tokens the current user has targeted, as the card keeps them. */
export function targetsNow() {
  return [...(game.user?.targets ?? [])].map((/** @type {any} */ token) => ({ uuid: String(token.document?.uuid ?? ""), name: String(token.name ?? "") })).filter((x) => x.uuid);
}

/**
 * The tracks a card's hits hurt, as the attack's item gave them; a card from
 * before cards kept them reads its printed ability's.
 * @param {Card} card
 * @returns {("health"|"morale")[]}
 */
export const tracksOf = (card) => {
  if (card.tracks) return card.tracks;
  const printed = defaultRole(card.ability).hurts;
  return printed.length ? printed : ["health"];
};

/**
 * Whether a card's hits can be dodged, as the attack's item said; a card from
 * before cards kept it reads its printed ability's.
 * @param {Card} card
 */
const dodgeableOf = (card) => card.dodgeable ?? defaultRole(card.ability).dodgeable;

/**
 * The Difficulty a combat test should roll against: the Threshold of the one
 * token targeted, for an ability that hurts one track. Null otherwise (no
 * target, several, or Sorcery, whose track the caster picks).
 * @param {("health"|"morale")[]} tracks the tracks the ability's attacks hurt
 * @param {any} attacker
 * @param {{ability: string, reach: number[]}} shot
 * @returns {{total: number, parts: string[]}|null}
 */
export function targetDifficulty(tracks, attacker, shot) {
  const targets = targetsNow();
  if (tracks.length !== 1 || targets.length !== 1) return null;
  const actor = actorOf(targets[0].uuid);
  return actor && !lacksTrack(actor, tracks[0]) ? thresholdAgainst(actor, tracks[0], attacker, shot) : null;
}

/** @param {string} uuid a token's uuid */
export function actorOf(uuid) {
  const token = /** @type {any} */ (foundry.utils.fromUuidSync(uuid));
  return token?.actor ?? null;
}

/**
 * A hero keeps Health and Morale on its track abilities; a foe in its resources.
 * @param {any} actor
 * @param {"health"|"morale"} track
 */
export function current(actor, track) {
  const item = actor.items?.find((/** @type {any} */ i) => i.system?.linkToResource && i.system?.resourceId === track);
  return item ? { item, value: num(item.system.pool), min: num(item.system.min) } : { item: null, value: num(actor.system.resources?.[track]?.value), min: Number(actor.system.resources?.[track]?.min ?? (actor.type === "pc" ? CIRCLES.trackMin : CIRCLES.foeMin)) };
}

/**
 * @param {any} message
 * @param {string} uuid the target token
 * @param {"health"|"morale"} track
 * @param {string} [ward] the ward it draws on, by its id
 */
async function apply(message, uuid, track, ward = "") {
  if (actorOf(uuid)?.isOwner && message.isOwner && (!ward || game.user?.isGM)) return write(message, uuid, track, ward);
  await relay("apply", { message: message.id, uuid, track, ward });
}

/**
 * What a hit takes off a target: the damage less its Armor or Grit, then halved
 * by a special that holds this round, or by the ward it draws on.
 * @param {Card} card
 * @param {any} actor
 * @param {"health"|"morale"} track
 * @param {number} total
 * @param {""|"ward"|"charm"} [by] what it draws on: a charm halves it, a ward divides it as the rules say
 */
function takenBy(card, actor, track, total, by = "") {
  const soak = soakAgainst(actor, track, card.route?.tags ?? [], card.ability);
  const half = halvedNow(actor) || guarded(actor);
  const through = damageTaken(total, soak);
  return { soak, half, n: half || by === "charm" ? Math.floor(through / 2) : by ? warded(through) : through };
}

/**
 * Makes the write: here when this user may, or on the GM's client for a player.
 * @param {any} message
 * @param {string} uuid the target token
 * @param {"health"|"morale"} track
 * @param {string} [ward] the ward it draws on, by its id; on the GM's client
 */
async function write(message, uuid, track, ward = "") {
  const card = /** @type {Card} */ (message.getFlag(MODULE_ID, "card"));
  const actor = actorOf(uuid);
  if (!card || !actor || !card.targets.some((x) => x.uuid === uuid)) return;
  if (card.kind === "attack" && (!card.damage || !hitTargets(message, card).some((x) => x.uuid === uuid))) {
    ui.notifications?.warn(t("NoHit", { name: actor.name }), { console: false });
    return;
  }
  if (!(tracksOf(card)).includes(track) || lacksTrack(actor, track)) return;
  const at = card.targets.findIndex((x) => x.uuid === uuid);
  if (card.applied?.[appliedKey(at, track)] !== undefined) return;
  // a ward that ran out since the card was drawn is not drawn on
  const charm = ward && charmOver(actor)?.id === ward ? ward : "";
  const drawn = !charm && ward && wardOver(actor)?.id === ward ? ward : "";
  if (ward && !drawn && !charm) return;
  const taken = takenBy(card, actor, track, cardTotal(message, card, at), charm ? "charm" : drawn ? "ward" : "").n;
  if (drawn) await drawOn(drawn, -1);
  if (charm) await useUp(actor.items.get(charm));
  // the pools the route drains first, then the track takes the rest
  const { steps, rest } = drainSteps(taken, card.route?.drain ?? [], poolsOf(actor));
  const drained = [];
  for (const step of steps) {
    const item = actor.items.get(step.id);
    await item.update({ "system.pool": num(item.system.pool) - step.n });
    drained.push({ name: String(item.name), n: step.n });
  }
  const before = current(actor, track).value;
  if (rest) await beforeHit(card, actor, track, rest);
  if (rest) await hurt(actor, track, rest);
  const paid = await afterHit(message, card, actor, track, before);
  // the card remembers what was applied where its author or a GM can write it;
  // keyed by the target's place on the card, since a uuid's dots would nest
  const key = appliedKey(at, track);
  // what the track lost, which a floor may have made less than the rest: the undo gives back only that
  const undo = { rest: before - current(actor, track).value, pools: steps, ...(drawn || charm ? { ward: drawn || charm } : {}), ...(paid ? { paid } : {}) };
  await message.setFlag(MODULE_ID, "card", { ...card, applied: { ...card.applied, [key]: taken }, undo: { ...card.undo, [key]: undo }, ...(drained.length ? { drained: { ...card.drained, [key]: drained } } : {}) });
}

/**
 * Takes an applied hit back, the GM's undo: the track and any drained pools
 * get their points again, and the target's Apply button returns.
 * @param {any} message
 * @param {number} at the target's place on the card
 * @param {"health"|"morale"} track
 */
async function undoApply(message, at, track) {
  const card = /** @type {Card|undefined} */ (message.getFlag(MODULE_ID, "card"));
  const key = appliedKey(at, track);
  const undo = card?.undo?.[key];
  const actor = card ? actorOf(card.targets[at]?.uuid ?? "") : null;
  if (!game.user?.isGM || !card || !undo || !actor) return;
  if (undo.rest) await hurt(actor, track, -undo.rest);
  for (const step of undo.pools) {
    const item = actor.items.get(step.id);
    if (item) await item.update({ "system.pool": num(item.system.pool) + step.n });
  }
  const charm = undo.ward ? actor.items.get(undo.ward) : null;
  if (charm) await giveBack(charm);
  else if (undo.ward) await drawOn(undo.ward, 1);
  await undoHit(undo.paid, actor);
  const gone = new (/** @type {any} */ (foundry).data.operators.ForcedDeletion)();
  const path = `flags.${MODULE_ID}.card`;
  await message.update({ [`${path}.applied.${key}`]: gone, [`${path}.undo.${key}`]: gone, [`${path}.drained.${key}`]: gone });
}

/**
 * The damage a card deals one target before Armor or Grit: an attack's rolled
 * hit, or the extra foe's own, with an ally's help; or a damage card's roll.
 * @param {any} message
 * @param {Card} card
 * @param {number} at the target's place on the card
 */
const cardTotal = (message, card, at) => (card.kind === "attack" ? num((card.own?.[at] ?? card.damage)?.total) + num(card.aid?.[at]?.n) : num(message.rolls?.[0]?.total));

/**
 * What a target of a maneuver takes if it refuses the effect.
 * @param {any} message
 * @param {Card} card
 * @param {number} at
 */
const refused = (message, card, at) => Math.max(0, attackTotal(message, card) + num(card.raised) - num(rulesValues().maneuverLoss) - num(card.eased?.[at]) * num(rulesValues().maneuverEase) - num(card.guard?.[at]));

/**
 * The foes this attack may still strike besides, with its own sender's client asking.
 * @param {any} message
 * @param {Card} card
 */
function moreFoes(message, card) {
  if (!message.isOwner || card.maneuver || card.help || !card.damage) return [];
  // a critical already dealt is not traded for another foe
  if (card.damage.crit && Object.keys(card.applied ?? {}).length) return [];
  const attacker = foundry.documents.ChatMessage.getSpeakerActor(message.speaker);
  const taken = Object.keys(card.own ?? {}).length;
  for (const track of tracksOf(card)) {
    for (const [at, target] of card.targets.entries()) {
      const actor = actorOf(target.uuid);
      if (card.own?.[at] || card.dodged?.[at] || !actor) continue;
      const { extra } = outcome(message, card, actor, track);
      if (extra > taken) return alsoNear(attacker, track, { ability: card.ability, reach: card.ranges?.length ? card.ranges : reachOf(card.ability) }, thresholdOf(card, actor, track), card.targets.map((x) => x.uuid));
    }
  }
  return [];
}

/**
 * Strikes one more foe with the same attack: base damage of its own, and the
 * first hit's critical dice given up.
 * @param {any} message
 * @param {string} uuid the foe's token
 */
async function strikeAlso(message, uuid) {
  const card = /** @type {Card} */ (message.getFlag(MODULE_ID, "card"));
  const foe = moreFoes(message, card).find((x) => x.uuid === uuid);
  if (!foe || !card.damage) return;
  const { formula, total } = await hitDamage(null, { spent: 0, crit: 0, modifier: card.modifier ?? 0, fixed: card.fixed ?? 0 });
  const attacker = foundry.documents.ChatMessage.getSpeakerActor(message.speaker);
  const { damage, fury } = await raged(attacker, card, { formula, total });
  const at = card.targets.length;
  const shot = { ability: card.ability, reach: card.ranges?.length ? card.ranges : reachOf(card.ability) };
  const met = Object.fromEntries(/** @type {const} */ (["health", "morale"]).map((track) => [track, thresholdAgainst(actorOf(uuid), track, attacker, shot)]));
  const targets = [...card.targets, { uuid, name: foe.name }];
  const line = (/** @type {any[]|undefined} */ kept, /** @type {any} */ none, /** @type {any} */ one) => targets.map((_, i) => (i === at ? one : kept?.[i] ?? none));
  const thresholds = line(card.thresholds, { health: 0, morale: 0 }, { health: met.health.total, morale: met.morale.total });
  const why = line(card.why, { health: "", morale: "" }, { health: met.health.parts.join(", "), morale: met.morale.parts.join(", ") });
  const plain = card.damage.crit ?? card.damage;
  const path = `flags.${MODULE_ID}.card`;
  await message.update({ [`${path}.targets`]: targets, [`${path}.thresholds`]: thresholds, [`${path}.why`]: why, [`${path}.own.${at}`]: damage, [`${path}.damage`]: new (/** @type {any} */ (foundry).data.operators.ForcedReplacement)({ formula: plain.formula, total: plain.total }), ...(fury === undefined ? {} : { [`${path}.fury`]: num(card.fury) + fury }) });
}

/**
 * The points a maneuver's target may spend to soften it.
 * @param {any} actor
 * @returns {any[]}
 */
const easers = (actor) => (num(rulesValues().maneuverEase) > 0 && actor?.type === "pc" ? actor.items.filter((/** @type {any} */ i) => i.type === "investigativeAbility" && num(i.system.pool) > 0) : []);

/**
 * Asks the target which point it spends against a maneuver, and takes it off.
 * @param {any} message
 * @param {string} uuid the target's token
 */
async function ease(message, uuid) {
  const actor = actorOf(uuid);
  const points = easers(actor);
  if (!actor?.isOwner || !points.length) return;
  const id = await foundry.applications.api.DialogV2.prompt(/** @type {any} */ ({
    window: { title: t("EaseTitle", { name: actor.name }) },
    classes: ["sots-extras", "sots-roll-dialog"],
    content: `<div class="form-group"><label>${esc(t("EasePoint"))}</label><select name="point">${points.map((i) => `<option value="${esc(i.id)}">${esc(i.name)} (${num(i.system.pool)})</option>`).join("")}</select></div>`,
    ok: { label: t("Ease", { n: num(rulesValues().maneuverEase) }), callback: (/** @type {any} */ _e, /** @type {any} */ button) => button.form.elements.point.value },
    rejectClose: false,
  }));
  const item = actor.items.get(String(id ?? ""));
  if (!item || num(item.system.pool) < 1) return;
  await item.system.spendAbility(1);
  if (message.isOwner) await softened(message, uuid);
  else await relay("ease", { message: message.id, uuid });
}

/**
 * Counts a point spent against a maneuver on its card.
 * @param {any} message
 * @param {string} uuid
 */
async function softened(message, uuid) {
  const card = /** @type {Card|undefined} */ (message.getFlag(MODULE_ID, "card"));
  const at = card?.targets.findIndex((x) => x.uuid === uuid) ?? -1;
  if (card?.maneuver && at >= 0 && !card.choices?.[at]) await message.setFlag(MODULE_ID, "card", { eased: { [at]: num(card.eased?.[at]) + 1 } });
}

/**
 * A target's rated pools a hit may drain: every ability with a pool but its tracks.
 * @param {any} actor
 */
const poolsOf = (actor) =>
  /** @type {any[]} */ (actor.items?.contents ?? [])
    .filter((i) => (i.type === "generalAbility" || i.type === "investigativeAbility") && !i.system?.linkToResource)
    .map((i) => ({ id: String(i.id), key: String(i.getFlag(MODULE_ID, "key") ?? ""), pool: num(i.system.pool), general: i.type === "generalAbility" }));

/**
 * Takes points off a target's track, no lower than its least.
 * @param {any} actor
 * @param {"health"|"morale"} track
 * @param {number} n
 */
export async function hurt(actor, track, n) {
  const { item, value, min } = current(actor, track);
  const next = Math.max(min, value - n);
  if (item) await item.update({ "system.pool": next });
  else await actor.update({ [`system.resources.${track}.value`]: next });
}

/**
 * A maneuver's defender chooses: accept its effect, or take damage of the
 * attack's result less the rules' value, on the track the attack hit.
 * @param {any} message
 * @param {string} uuid the defender's token
 * @param {"health"|"morale"} track
 * @param {boolean} accept
 * @param {boolean} [tested] whether a test decided it, so that it costs nothing more
 */
async function chooseManeuver(message, uuid, track, accept, tested = false) {
  const card = /** @type {Card} */ (message.getFlag(MODULE_ID, "card"));
  const actor = actorOf(uuid);
  const loss = rulesValues().maneuverLoss;
  const at = card?.targets.findIndex((x) => x.uuid === uuid) ?? -1;
  if (!card?.maneuver || !actor || at < 0 || card.choices?.[at] || (!tested && typeof loss !== "number")) return;
  if (!(tracksOf(card)).includes(track) || !outcome(message, card, actor, track).hit) return;
  const n = accept || tested ? 0 : refused(message, card, at);
  if (n) await hurt(actor, track, n);
  await message.setFlag(MODULE_ID, "card", { ...card, choices: { ...card.choices, [at]: { accept, n, ...(tested ? { tested } : {}) } } });
}

/**
 * The Difficulty a Maneuver is resisted at: what its roller added to it, less what the target's token takes off.
 * @param {any} message
 * @param {Card} card
 * @param {number} at the target's place on the card
 */
const resistedAt = (message, card, at) => attackTotal(message, card) + num(card.raised) - num(card.guard?.[at]);

/**
 * A test of someone's track: a hero's by the ability, a foe's by a die and the
 * points the GM spends off the track.
 * @param {any} actor
 * @param {"health"|"morale"} track
 * @param {number} difficulty
 * @param {(passed: boolean, test: string) => unknown} then with the test message's id, for a hero
 */
export async function trackTest(actor, track, difficulty, then) {
  const { item, value } = current(actor, track);
  if (item) return followTest(item, difficulty, ({ passed, message: test }) => then(passed, test.id));
  const most = Math.max(0, value);
  const got = await foundry.applications.api.DialogV2.prompt(/** @type {any} */ ({
    window: { title: t("EaseTitle", { name: actor.name }) },
    classes: ["sots-extras", "sots-roll-dialog"],
    content: `<p>${esc(t("Resist", { track: t(track), n: difficulty }))}</p><div class="form-group"><label>${esc(t("ResistPoints", { track: t(track), n: most }))}</label><input type="number" name="n" min="0" max="${most}" step="1" value="0"></div>`,
    ok: { label: t("ResistRoll"), callback: (/** @type {any} */ _e, /** @type {any} */ button) => button.form.elements.n.value },
    rejectClose: false,
  }));
  if (got === null || got === undefined) return;
  const n = Math.max(0, Math.min(most, num(got)));
  if (n) await hurt(actor, track, n);
  const roll = await new foundry.dice.Roll(n ? `1d6 + ${n}` : "1d6").evaluate();
  await roll.toMessage(/** @type {any} */ ({ speaker: foundry.documents.ChatMessage.getSpeaker({ actor }), flavor: t("Resist", { track: t(track), n: difficulty }) }));
  await then(num(roll.total) >= difficulty, "");
}

/**
 * A maneuver's target tests the track it goes for against the attack: a hero
 * by the ability, a foe by a die and the points the GM spends off the track.
 * @param {any} message
 * @param {string} uuid the target's token
 * @param {"health"|"morale"} track
 */
async function resistManeuver(message, uuid, track) {
  const card = /** @type {Card} */ (message.getFlag(MODULE_ID, "card"));
  const actor = actorOf(uuid);
  if (!card?.maneuver || !actor?.isOwner || !optionOn("maneuverTest")) return;
  const difficulty = resistedAt(message, card, card.targets.findIndex((x) => x.uuid === uuid));
  const decide = (/** @type {boolean} */ passed, /** @type {string} */ test) => {
    if (message.isOwner) return chooseManeuver(message, uuid, track, !passed, true);
    return relay("resisted", { message: message.id, uuid, track, test });
  };
  await trackTest(actor, track, difficulty, decide);
}

/**
 * A card spoken by a hero or foe on the module's sheets takes the sheets'
 * paper and ink: the classes here, the look in sheet.css. A system test card
 * has no flavor line, so it gets one naming what it is, as the module's own
 * damage and attack cards have.
 * @param {any} message
 * @param {HTMLElement} html
 */
function dress(message, html) {
  const actor = foundry.documents.ChatMessage.getSpeakerActor(message.speaker);
  const classes = /** @type {string[]} */ (actor?.sheet?.options?.classes ?? []);
  if (!classes.includes("sots-hero")) return;
  html.classList.add("sots-extras", "sots-chat", classes.includes("sots-foe") ? "is-foe" : "is-hero");
  const header = html.querySelector(".message-header");
  if (!header) return;
  // the roller's portrait beside their name, as the design lays a card out
  if (!header.querySelector(".sots-card-portrait") && actor?.img) {
    const portrait = document.createElement("img");
    portrait.className = "sots-card-portrait";
    portrait.src = actor.img;
    portrait.alt = "";
    header.prepend(portrait);
  }
  // a test's band names its ability
  if (message.type === "abilityTest" && !header.querySelector(".flavor-text")) {
    const band = document.createElement("span");
    band.className = "flavor-text";
    band.textContent = String(message.system?.abilityName || t("Test"));
    header.append(band);
  }
}

/**
 * @param {any} message
 * @param {HTMLElement} html
 */
function render(message, html) {
  dress(message, html);
  sayDifficulty(message, html);
  const card = /** @type {Card|undefined} */ (message.getFlag(MODULE_ID, "card"));
  // a test the GM has yet to roll has no total to read
  if (!card?.targets?.length || !message.rolls?.length) return;
  const total = card.kind === "attack" ? attackTotal(message, card) : num(message.rolls?.[0]?.total);
  const tracks = tracksOf(card);
  const box = document.createElement("div");
  if (card.kind === "attack" && card.maneuver) {
    const note = document.createElement("div");
    note.className = "sots-card-maneuver";
    note.textContent = t("Maneuver", { effect: card.maneuver });
    box.append(note);
  }
  if (card.kind === "attack" && card.sphere) {
    const note = document.createElement("div");
    note.className = "sots-card-bonus";
    note.textContent = t("Sphere", { name: card.sphere });
    box.append(note);
  }
  // the Difficulty's own line says the same when the test had one
  if (card.kind === "attack" && (num(card.bonus) || num(card.penalty)) && !message.getFlag(MODULE_ID, "difficulty")) {
    const note = document.createElement("div");
    note.className = "sots-card-bonus";
    note.textContent = [num(card.bonus) ? t("Bonus", { n: num(card.bonus) }) : "", num(card.penalty) ? t("Penalty", { n: num(card.penalty), why: card.penaltyWhy || t("PenaltyWhy") }) : ""].filter(Boolean).join(", ");
    box.append(note);
  }
  box.className = "sots-extras sots-card-targets";
  for (const [at, target] of card.targets.entries()) {
    const actor = actorOf(target.uuid);
    const row = document.createElement("div");
    row.className = "sots-card-target";
    let body = `<span class="sots-card-name">${esc(target.name)}</span>`;
    if (!actor) body += `<span>${esc(t("Gone"))}</span>`;
    else if (card.kind === "attack") {
      for (const track of tracks) {
        const threshold = thresholdOf(card, actor, track);
        if (card.dodged?.[at]) {
          body += `<span class="sots-card-done">${esc(t("Dodged"))}</span>`;
          break;
        }
        if (lacksTrack(actor, track)) {
          body += `<span class="is-miss">${esc(t("NoTrack", { track: t(track) }))}</span>`;
          continue;
        }
        const { hit, crit } = outcome(message, card, actor, track);
        body += `<span class="${hit ? "is-hit" : "is-miss"}">${esc(t(hit ? "Hit" : "Miss", { track: t(track), threshold }))}${crit && !card.maneuver && !card.own ? ` <b class="is-crit">${esc(t("Critical"))}</b>` : ""}</span>${card.why?.[at]?.[track] ? ` <span class="sots-card-sum">(${esc(card.why[at][track])})</span>` : ""}`;
        // a hero with the Athletics Talent may dodge a Warfare hit
        // (until the hit's damage is on them)
        if (hit && dodgeableOf(card) && card.applied?.[appliedKey(at, track)] === undefined && dodger(actor)) body += `<button type="button" data-sots-dodge="${at}" ${actor.isOwner ? "" : "disabled"}>${esc(t("Dodge", { n: dodgeAt(actor, total), ability: String(dodger(actor)?.name ?? "") }))}</button>`;
        // the damage rolled with the attack: one click puts it on this target
        if (hit && card.damage) body += applyButton(message, card, at, target, actor, track, cardTotal(message, card, at));
        // a maneuver that hit: its defender accepts the effect or takes the damage
        const loss = rulesValues().maneuverLoss;
        const tests = optionOn("maneuverTest");
        if (hit && card.maneuver && (tests || typeof loss === "number")) {
          const chose = card.choices?.[at];
          const n = refused(message, card, at);
          const eased = num(card.eased?.[at]);
          if (eased) body += ` <span class="sots-card-sum">(${esc(t("Eased", { n: eased }))})</span>`;
          const may = actor.isOwner || gmHere();
          body += chose
            ? `<span class="sots-card-done">${esc(chose.accept ? t("Accepted") : chose.tested ? t("Resisted") : t("Took", { n: chose.n, track: t(track) }))}</span>`
            : tests ? `<button type="button" data-sots-resist="${esc(target.uuid)}" data-track="${esc(track)}" ${actor.isOwner ? "" : "disabled"}>${esc(t("Resist", { track: t(track), n: resistedAt(message, card, at) }))}</button>`
            : `<button type="button" data-sots-maneuver="accept" data-track="${esc(track)}" data-uuid="${esc(target.uuid)}" ${may ? "" : "disabled"}>${esc(t("Accept"))}</button><button type="button" data-sots-maneuver="take" data-track="${esc(track)}" data-uuid="${esc(target.uuid)}" ${may ? "" : "disabled"}>${esc(t("Take", { n, track: t(track) }))}</button>${n && actor.isOwner && easers(actor).length ? `<button type="button" data-sots-ease="${esc(target.uuid)}">${esc(t("Ease", { n: num(rulesValues().maneuverEase) }))}</button>` : ""}`;
        }
      }
    } else {
      for (const track of tracks) body += lacksTrack(actor, track) ? `<span class="is-miss">${esc(t("NoTrack", { track: t(track) }))}</span>` : applyButton(message, card, at, target, actor, track, total);
    }
    const [own, aid] = [card.own?.[at], card.aid?.[at]];
    const said = [own ? t("DamageLine", { formula: own.formula }) : "", aid ? teamSays("Added", { n: aid.n, by: aid.by }) : ""].filter(Boolean);
    if (said.length) body += ` <span class="sots-card-sum">${own ? `<b>${num(own.total)}</b> ` : ""}${esc(said.join(", "))}</span>`;
    row.innerHTML = body;
    box.append(row);
  }
  // the rest of a strong attack: the foes it may also strike, or only how many where no fight says who
  const spare = card.kind === "attack" && !card.maneuver && !card.help ? Math.max(0, ...card.targets.map((x, at) => (actorOf(x.uuid) && !card.own?.[at] && !card.dodged?.[at] ? Math.max(...tracks.map((track) => outcome(message, card, actorOf(x.uuid), track).extra)) : 0))) - Object.keys(card.own ?? {}).length : 0;
  if (spare > 0) {
    const note = document.createElement("div");
    note.className = "sots-card-extra sots-card-tags";
    const near = moreFoes(message, card);
    note.innerHTML = `${esc(t("Extra", { n: spare }))}${near.length && card.damage?.crit ? ` (${esc(teamSays("NotCritical"))})` : ""} ${near.map((x) => `<button type="button" data-sots-also="${esc(x.uuid)}">${esc(teamSays("Also", { name: x.name }))}</button>`).join(" ")}`;
    box.append(note);
  }
  // a teamwork attack says what it gave, and to whom
  if (card.help) {
    const note = document.createElement("div");
    note.className = "sots-card-aid";
    note.textContent = card.helped ? teamSays("Gave", { n: card.helped.dice, name: card.help.name, foe: card.helped.foe }) : "";
    if (card.helped) box.append(note);
  }
  // what the weapon does besides, and the shot that has to be loaded again
  const tags = card.kind === "attack" ? card.route?.tags ?? [] : [];
  if (tags.length) {
    const note = document.createElement("div");
    note.className = "sots-card-tags";
    note.textContent = tags.join("; ");
    const weapon = card.weapon ? foundry.documents.ChatMessage.getSpeakerActor(message.speaker)?.items?.get(card.weapon) : null;
    if (weapon?.isOwner && hasTag(tags, "reload")) note.insertAdjacentHTML("beforeend", ` <button type="button" data-sots-reload="${esc(weapon.uuid)}">${esc(t("Reload", { name: weapon.name }))}</button>`);
    box.append(note);
  }
  // the damage the hit rolled, on the same card
  if (card.kind === "attack" && card.damage) {
    const line = document.createElement("div");
    line.className = "sots-card-damage";
    line.innerHTML = `<b>${esc(String(num(card.damage.total)))}</b> <span>${esc(t("DamageLine", { formula: card.damage.formula }))}</span>`;
    box.prepend(line);
  }
  (html.querySelector(".message-content") ?? html).append(box);
}

/**
 * A target's Apply button, or what was applied.
 * @param {any} message
 * @param {Card} card
 * @param {number} at
 * @param {{uuid: string}} target
 * @param {any} actor
 * @param {"health"|"morale"} track
 * @param {number} total the damage before Armor or Grit
 */
function applyButton(message, card, at, target, actor, track, total) {
  const done = card.applied?.[appliedKey(at, track)];
  const drained = (card.drained?.[appliedKey(at, track)] ?? []).map((d) => t("Drained", { n: d.n, name: d.name })).join(", ");
  // the GM may take an applied hit back
  const undo = game.user?.isGM && card.undo?.[appliedKey(at, track)] ? ` <button type="button" class="sots-card-undo" data-sots-undo="${esc(track)}" data-at="${at}">${esc(t("Undo"))}</button>` : "";
  if (done !== undefined) return `<span class="sots-card-done">${esc(t("Applied", { n: done, track: t(track) }))}${card.undo?.[appliedKey(at, track)]?.ward ? ` (${esc(actor.items?.get(card.undo[appliedKey(at, track)].ward ?? "")?.name ?? wardSays("Drawn"))})` : ""}${drained ? ` (${esc(drained)})` : ""}</span>${undo}`;
  const may = (message.isOwner && gmHere()) || actor.isOwner;
  // the sum it makes: the damage, less the target's Armor or Grit
  const { soak, half, n } = takenBy(card, actor, track, total);
  // a foe's other Armor or Grit says when it holds, also where it is none
  const other = otherSays(actor, SOAK[track], { ability: card.ability, tags: card.route?.tags ?? [] });
  const why = (other ? ` <span class="sots-card-sum">${esc(t("Other", { name: t(`Soak.${track}`), n: statNow(actor, SOAK[track], { ability: card.ability, tags: card.route?.tags ?? [] }), when: other }))}</span>` : "") + (soak > 0 ? ` <span class="sots-card-sum">${esc(t("Less", { total, soak, name: t(`Soak.${track}`) }))}</span>` : "") + (half ? ` <span class="sots-card-sum">${esc(wardSays("Half"))}</span>` : "");
  // the hurt one may draw on a ward for it, once they see what it does
  const ward = half || !n ? null : wardOver(actor);
  const drawn = ward ? ` <button type="button" data-sots-apply="${esc(track)}" data-ward="${esc(ward.id)}" data-uuid="${esc(target.uuid)}" ${may && gmHere() ? "" : "disabled"}>${esc(wardSays("Use", { n: takenBy(card, actor, track, total, "ward").n, track: t(track) }))}</button>` : "";
  const charm = half || !n ? null : charmOver(actor);
  const spent = charm ? ` <button type="button" data-sots-apply="${esc(track)}" data-ward="${esc(charm.id)}" data-uuid="${esc(target.uuid)}" ${may && gmHere() ? "" : "disabled"}>${esc(wardSays("Charm", { item: charm.name, n: takenBy(card, actor, track, total, "charm").n, track: t(track) }))}</button>` : "";
  return `<button type="button" data-sots-apply="${esc(track)}" data-uuid="${esc(target.uuid)}" ${may ? "" : "disabled"}>${esc(t("Apply", { n, track: t(track) }))}</button>${drawn}${spent}${why}`;
}

/**
 * Rolls a hit's damage onto the attack card it came from, once, on the
 * roller's client: a test the GM rolls later gets it when its roll lands.
 * @param {any} message
 * @param {string} userId
 */
async function damageOnHit(message, userId) {
  const card = /** @type {Card|undefined} */ (message.getFlag(MODULE_ID, "card"));
  if (userId !== game.user?.id || card?.kind !== "attack" || card.damage || card.maneuver || !message.rolls?.length || !message.isOwner) return;
  if (card.helped) return;
  const targets = hitTargets(message, card);
  const actor = foundry.documents.ChatMessage.getSpeakerActor(message.speaker);
  // the help waiting against these foes is used by this attack, hit or miss
  const waiting = card.help ? [] : card.targets.map((x) => (actorOf(x.uuid) ? aidFor(actor, actorOf(x.uuid)) : []));
  if (waiting.flat().length) void spendAid(actor, waiting.flat().map((a) => a.id));
  if (!targets.length) return;
  const tracks = tracksOf(card);
  // a critical's dice when every target hit was hit that hard
  const crit = Math.min(...targets.map((x) => Math.max(...tracks.map((track) => outcome(message, card, actorOf(x.uuid), track).crit))));
  if (card.help) {
    const { dice, area } = await buyDice(actor, card.extra);
    const given = num(rulesValues().teamDice) + crit + dice;
    await giveAid(actor, card.help.id, actorOf(targets[0].uuid), given);
    await message.setFlag(MODULE_ID, "card", { helped: { dice: given, foe: targets[0].name } });
    if (area) await strikeArea(actor, area, targets[0], tracks);
    return;
  }
  /** @type {Record<string, {n: number, dice: number, by: string}>} */
  const aid = {};
  for (const [at, list] of waiting.entries()) {
    const dice = list.reduce((n, a) => n + num(a.dice), 0);
    if (dice && targets.includes(card.targets[at])) aid[at] = { n: await rollOf(`${dice}d6`), dice, by: list.map((a) => a.by).join(", ") };
  }
  // a hero's spend is the system test's; a foe's, from one of its pools, is on the card
  const spent = message.type === "abilityTest" ? num(message.system?.spend) + num(card.lent) : num(card.spent);
  const { area, ...rolled } = await hitDamage(actor, { spent, crit, modifier: card.modifier ?? 0, fixed: card.fixed ?? 0, extra: card.extra });
  const { damage, fury } = await raged(actor, card, rolled);
  // an ally's dice are 6s too
  let cost = fury;
  if (cost !== undefined) for (const a of Object.values(aid)) {
    const more = 6 * a.dice - a.n;
    if (more > 0) await hurt(actor, "morale", more);
    cost += more;
    a.n = 6 * a.dice;
  }
  await message.setFlag(MODULE_ID, "card", { ...card, damage, ...(cost === undefined ? {} : { fury: cost }), ...(Object.keys(aid).length ? { aid } : {}) });
  if (area) await strikeArea(actor, area, targets[0], tracks);
}

/**
 * One listener for every card, wherever it is shown (the log, a popout, a
 * notification).
 * @param {MouseEvent} event
 */
function onClick(event) {
  const reload = /** @type {HTMLElement} */ (event.target)?.closest?.("[data-sots-reload]");
  if (reload instanceof HTMLButtonElement) {
    const weapon = /** @type {any} */ (foundry.utils.fromUuidSync(String(reload.dataset.sotsReload)));
    if (weapon?.isOwner) void weapon.unsetFlag(MODULE_ID, "unloaded").then(() => ui.notifications?.info(t("Reloaded", { name: weapon.name }), { console: false }));
    return;
  }
  const also = /** @type {HTMLElement} */ (event.target)?.closest?.("[data-sots-also], [data-sots-ease]");
  if (also instanceof HTMLButtonElement && !also.disabled) {
    const message = /** @type {any} */ (game.messages?.get(String(also.closest("[data-message-id]")?.getAttribute("data-message-id"))));
    if (!message) return;
    if (also.dataset.sotsEase) return void ease(message, also.dataset.sotsEase);
    also.disabled = true;
    return void strikeAlso(message, String(also.dataset.sotsAlso));
  }
  const dodge = /** @type {HTMLElement} */ (event.target)?.closest?.("[data-sots-dodge]");
  if (dodge instanceof HTMLButtonElement && !dodge.disabled) {
    const id = dodge.closest("[data-message-id]")?.getAttribute("data-message-id");
    const message = /** @type {any} */ (id ? game.messages?.get(id) : null);
    const card = /** @type {Card|undefined} */ (message?.getFlag(MODULE_ID, "card"));
    const at = Number(dodge.dataset.sotsDodge);
    const item = card ? dodger(actorOf(card.targets[at]?.uuid ?? "")) : null;
    if (!item?.isOwner) return;
    // the Athletics result must beat the attack: a Difficulty one higher, unless a shield makes meeting it enough
    dodges.set(item.uuid, { message: message.id, at });
    void rollTest(item, { difficulty: dodgeAt(item.parent, attackTotal(message, /** @type {Card} */ (card))) });
    return;
  }
  const resist = /** @type {HTMLElement} */ (event.target)?.closest?.("[data-sots-resist]");
  if (resist instanceof HTMLButtonElement && !resist.disabled) {
    const message = /** @type {any} */ (game.messages?.get(String(resist.closest("[data-message-id]")?.getAttribute("data-message-id"))));
    if (message) void resistManeuver(message, String(resist.dataset.sotsResist), resist.dataset.track === "morale" ? "morale" : "health");
    return;
  }
  const maneuver = /** @type {HTMLElement} */ (event.target)?.closest?.("[data-sots-maneuver]");
  if (maneuver instanceof HTMLButtonElement && !maneuver.disabled) {
    const id = maneuver.closest("[data-message-id]")?.getAttribute("data-message-id");
    const message = /** @type {any} */ (id ? game.messages?.get(id) : null);
    if (!message) return;
    maneuver.disabled = true;
    const data = { message: message.id, uuid: String(maneuver.dataset.uuid), track: maneuver.dataset.track === "morale" ? "morale" : "health", accept: maneuver.dataset.sotsManeuver === "accept" };
    if (actorOf(data.uuid)?.isOwner && message.isOwner) void chooseManeuver(message, data.uuid, /** @type {any} */ (data.track), data.accept);
    else void relay("maneuver", data);
    return;
  }
  const undo = /** @type {HTMLElement} */ (event.target)?.closest?.("[data-sots-undo]");
  if (undo instanceof HTMLButtonElement && !undo.disabled) {
    const id = undo.closest("[data-message-id]")?.getAttribute("data-message-id");
    const message = id ? game.messages?.get(id) : null;
    if (!message) return;
    undo.disabled = true;
    void undoApply(message, Number(undo.dataset.at), undo.dataset.sotsUndo === "morale" ? "morale" : "health");
    return;
  }
  const button = /** @type {HTMLElement} */ (event.target)?.closest?.("[data-sots-apply]");
  if (!(button instanceof HTMLButtonElement) || button.disabled) return;
  const id = button.closest("[data-message-id]")?.getAttribute("data-message-id");
  const message = id ? game.messages?.get(id) : null;
  if (!message) return;
  button.disabled = true;
  void apply(message, String(button.dataset.uuid), /** @type {any} */ (button.dataset.sotsApply), button.dataset.ward);
}

/**
 * The targets an attack card hit, on any track its ability hurts: the ones its
 * damage roll names.
 * @param {any} message
 * @param {Card} card
 */
export function hitTargets(message, card) {
  const total = attackTotal(message, card);
  const tracks = tracksOf(card);
  return card.targets.filter((target, at) => {
    if (card.dodged?.[at]) return false;
    const actor = actorOf(target.uuid);
    return actor && tracks.some((track) => !lacksTrack(actor, track) && hits(total, thresholdOf(card, actor, track)));
  });
}

/**
 * Stamps the roller's targets on a hero's combat test, the system's own card.
 * @param {any} message
 */
function stampTest(message) {
  if (message.type !== "abilityTest") return;
  const ability = /** @type {any} */ (foundry.utils.fromUuidSync(String(message.system?.abilityUuid ?? "")));
  const key = String(ability?.getFlag?.(MODULE_ID, "key") ?? "");
  const targets = targetsNow();
  const attack = pending.get(String(message.system?.abilityUuid ?? ""));
  pending.delete(String(message.system?.abilityUuid ?? ""));
  const difficulty = asked.get(String(message.system?.abilityUuid ?? ""));
  asked.delete(String(message.system?.abilityUuid ?? ""));
  if (difficulty && (difficulty.bonus || difficulty.raise)) message.updateSource({ [`flags.${MODULE_ID}.difficulty`]: difficulty });
  const role = roleOf(ability, MODULE_ID);
  if (!role.hurts.length || !targets.length) return;
  // the hero's weapon for this ability adds its damage modifier to a hit, its tags and its reach
  const weapon = ability.parent?.items?.get(attack?.weapon ?? "") ?? weaponOf(ability.parent, key);
  const [own, held] = [routeFrom(role), routeFrom(weapon?.system)];
  const route = routed({ drain: [...own.drain, ...held.drain], tags: [...new Set([...own.tags, ...held.tags])] });
  const rating = attack?.rating ?? num(ability.system?.rating);
  // an ability the hero has no rank in hits more weakly
  const modifier = num(weapon?.system.damage.modifier) + num(attack?.modifier) - (rating ? 0 : num(rulesValues().unratedDamage));
  message.updateSource({ [`flags.${MODULE_ID}.card`]: { kind: "attack", ability: key, name: String(ability.name), targets, ...(weapon ? { weapon: weapon.id, ranges: [...weapon.system.ranges] } : {}), ...(weapon || modifier ? { modifier } : {}), tracks: attack?.tracks ?? hitTracks(role), ...(attack?.sphere ? { sphere: attack.sphere } : {}), ...(attack?.lent ? { lent: attack.lent } : {}), dodgeable: role.dodgeable, ...route, bonus: attack?.bonus ?? 0, penalty: attack?.penalty ?? 0, rating, ...(attack?.penaltyWhy ? { penaltyWhy: attack.penaltyWhy } : {}), ...(attack?.extra ? { extra: attack.extra } : {}), ...(attack?.maneuver ? { maneuver: attack.maneuver, ...(attack.raised ? { raised: attack.raised } : {}) } : attack?.help ? { help: attack.help } : {}) } });
}

export function registerCards() {
  Hooks.on("createChatMessage", (/** @type {any} */ message, /** @type {any} */ _options, /** @type {string} */ userId) => void (userId === game.user?.id && settled(message).then(() => damageOnHit(message, userId))));
  Hooks.on("updateChatMessage", (/** @type {any} */ message, /** @type {any} */ change, /** @type {any} */ _options, /** @type {string} */ userId) => {
    if (change.rolls && !settling(message.id)) void damageOnHit(message, userId);
  });
  // a dodge that succeeded marks the attack card; through the GM when the card is not the dodger's
  Hooks.on("createChatMessage", (/** @type {any} */ test, /** @type {any} */ _options, /** @type {string} */ userId) => void (async () => {
    const uuid = String(test.system?.abilityUuid ?? "");
    const dodge = dodges.get(uuid);
    if (userId !== game.user?.id || test.type !== "abilityTest" || !dodge || !test.rolls?.length) return;
    dodges.delete(uuid);
    await settled(test);
    const base = test.system?.difficulty?.base;
    if (typeof base !== "number" || num(test.rolls[0].total) < base) return;
    const message = game.messages?.get(dodge.message);
    if (message?.isOwner) void markDodged(message, dodge.at);
    else void relay("dodge", { message: dodge.message, at: dodge.at, test: test.id });
  })());
  onRelay("dodge", (/** @type {any} */ data, /** @type {string} */ userId) => {
    const message = /** @type {any} */ (game.messages?.get(String(data?.message)));
    const test = /** @type {any} */ (game.messages?.get(String(data?.test)));
    const card = /** @type {Card|undefined} */ (message?.getFlag(MODULE_ID, "card"));
    const actor = card ? actorOf(card.targets[Number(data.at)]?.uuid ?? "") : null;
    const user = game.users?.get(userId);
    // the GM checks the test was the defender's own, and that it beat the attack
    if (!message || !test || !actor || !user || test.author?.id !== userId || !actor.testUserPermission(user, "OWNER")) return;
    if (num(test.rolls?.[0]?.total) < dodgeAt(actor, attackTotal(message, /** @type {Card} */ (card)))) return;
    return markDodged(message, Number(data.at));
  });
  // a defender's choice on a card they cannot write: the GM checks the defender is theirs
  onRelay("maneuver", (/** @type {any} */ data, /** @type {string} */ userId) => {
    const message = game.messages?.get(String(data?.message));
    const user = game.users?.get(userId);
    const actor = actorOf(String(data?.uuid));
    if (!message || !user || !actor || !(user.isGM || actor.testUserPermission(user, "OWNER"))) return;
    return chooseManeuver(message, String(data.uuid), data.track === "morale" ? "morale" : "health", Boolean(data.accept));
  });
  // what a defender's own test came to
  onRelay("resisted", (/** @type {any} */ data, /** @type {string} */ userId) => {
    const message = game.messages?.get(String(data?.message));
    const test = /** @type {any} */ (game.messages?.get(String(data?.test)));
    const user = game.users?.get(userId);
    const actor = actorOf(String(data?.uuid));
    const base = test?.system?.difficulty?.base;
    if (!message || !user || !optionOn("maneuverTest") || !actor?.testUserPermission(user, "OWNER") || test?.author?.id !== userId || typeof base !== "number") return;
    if (/** @type {any} */ (foundry.utils.fromUuidSync(String(test.system.abilityUuid)))?.parent !== actor) return;
    return chooseManeuver(message, String(data.uuid), data.track === "morale" ? "morale" : "health", num(test.rolls?.[0]?.total) < base, true);
  });
  onRelay("ease", (/** @type {any} */ data, /** @type {string} */ userId) => {
    const message = game.messages?.get(String(data?.message));
    const user = game.users?.get(userId);
    if (message && user && actorOf(String(data?.uuid))?.testUserPermission(user, "OWNER")) return softened(message, String(data.uuid));
  });
  // a player's damage on a target they do not own: the GM checks the card is theirs
  onRelay("apply", (/** @type {any} */ data, /** @type {string} */ userId) => {
    const message = game.messages?.get(String(data?.message));
    const user = game.users?.get(userId);
    const target = actorOf(String(data?.uuid));
    // the card's roller, or the target's owner
    if (!message || !user || !(user.isGM || message.author?.id === userId || target?.testUserPermission(user, "OWNER"))) return;
    return write(message, String(data.uuid), data.track === "morale" ? "morale" : "health", String(data.ward ?? ""));
  });
  // a ward woven or drawn on since: the hits still to apply offer it, or no longer do
  Hooks.on(/** @type {any} */ ("updateCombat"), (/** @type {any} */ _combat, /** @type {any} */ changes) => {
    if (!changes.flags?.[MODULE_ID]?.[WARDS]) return;
    for (const message of /** @type {any[]} */ (game.messages?.contents ?? []).slice(-20)) if (message.getFlag(MODULE_ID, "card")) void /** @type {any} */ (ui).chat?.updateMessage(message);
  });
  Hooks.on("preCreateChatMessage", (/** @type {any} */ message) => {
    stampTest(message);
    stampThresholds(message);
  });
  Hooks.on("renderChatMessageHTML", (/** @type {any} */ message, /** @type {HTMLElement} */ html) => render(message, html));
  Hooks.once("ready", () => document.body.addEventListener("click", onClick));
}
