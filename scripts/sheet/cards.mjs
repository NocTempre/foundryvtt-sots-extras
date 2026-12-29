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
import { answersFor, follow, followTest, onFollowed } from "../rules/follow.mjs";
import { guarded, optionOn, settled, settling } from "../rules/options.mjs";
import { MODULE_ID } from "./pack.mjs";
import { SOAK, THRESHOLD, attackOutcome, damageTaken, drainSteps, hits, saidFormula } from "./damage-math.mjs";
import { boardHead, pointsRow } from "./board-parts.mjs";
import { ask, buyDice, hitDamage, rollOf } from "./rolls.mjs";
import { enemyFields, payEnemy, readEnemy } from "./enemy-point.mjs";
import { CIRCLES, hitTracks, lacksTrack, routeFrom } from "./layout.mjs";
import { defaultRole, roleOf } from "./abilities.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { gmHere, onRelay, relay } from "../relay.mjs";
import { damageNow, halvedNow, piercing, spendRaise, statNow, turnsNow, untouchedNow } from "../rules/round-boost.mjs";
import { diceFor, formulaOf } from "../rules/twice.mjs";
import { unratedLoss } from "../rules/unrated.mjs";
import { charmOver, wornFor } from "../rules/worn.mjs";
import { change, mayUndo, spendPoints } from "../rules/undo.mjs";
import { giveBack, useUp } from "../rules/uses.mjs";
import { afterHit, beforeHit, raged, takeBack, undoHit } from "../rules/powers.mjs";
import { steppedRules } from "../rules/power-math.mjs";
import { drawOn, flashbackButton, warded, wardsOver } from "../rules/wards.mjs";
import { FOE_SEEN, seesFoe } from "../rules/sees.mjs";
import { breakFree, freeButtons, putManeuver, putsSays, wasHurt } from "./maneuver-effects.mjs";
import { effectsOn, nowOf, swap } from "../rules/effects.mjs";
import { NOW } from "../rules/effect-math.mjs";
import { frailtyOf } from "../rules/frailty.mjs";
import { isFoe } from "../rules/sides.mjs";
import { otherSays, reachOf, soakAgainst, thresholdAgainst, thrownTo } from "../rules/field.mjs";
import { aidFor, alsoNear, giveAid, spendAid } from "../rules/teamwork.mjs";
import { drawBest, registerBest } from "./best-thing.mjs";
import { hasTag } from "../rules/fight-math.mjs";
import { reload } from "../rules/loading.mjs";
import { strikeArea } from "../rules/area.mjs";
import { weaponOf } from "./ability-item.mjs";
import { paletteColor, paletteIcon } from "../rules/table-store.mjs";
import { onCard, onPress } from "../chat.mjs";
import { esc, listOf, words } from "../text.mjs";
import { int, FACES } from "../numbers.mjs";
import { inTurn, removal } from "./writes.mjs";

const t = words("Card");
const teamSays = words("Team");
const wardSays = words("Ward");

/** @typedef {{kind: "attack"|"damage", net?: boolean, ability: string, raised?: number, grudge?: Record<number, number>, name?: string, modifier?: number, fixed?: number, dice?: string, spent?: number, targets: {uuid: string, name: string}[], missed?: {id: string, dice: number, by: string}[][], applied?: Record<string, number>, bonus?: number, penalty?: number, rating?: number, maneuver?: string, puts?: import("../rules/effects.mjs").Ready, choices?: Record<string, {accept: boolean, n: number, tested?: boolean}>, dodged?: Record<string, boolean>, extra?: any, tracks?: ("health"|"morale")[], dodgeable?: boolean, damage?: import("./damage-roll.mjs").Damage, own?: Record<string, import("./damage-roll.mjs").Damage>, aid?: Record<string, {n: number, dice: number, by: string}>, help?: {id: string, name: string}|null, helped?: {dice: number, foe: string}, eased?: Record<string, number>, route?: import("./layout.mjs").Route, drained?: Record<string, {name: string, n: number}[]>, undo?: Record<string, {who?: string, rest: number, pools: {id: string, n: number}[], ward?: string, paid?: import("../rules/powers.mjs").Paid}>, moved?: Partial<Record<"health"|"morale", number>>, thresholds?: {health: number, morale: number}[], why?: {health: string, morale: string}[], ranges?: number[], penaltyWhy?: string, weapon?: string, sphere?: string, lent?: number, surge?: number, fury?: number, kept?: import("../rules/powers.mjs").Kept, guard?: Record<string, number>, powers?: Record<string, import("../rules/powers.mjs").Did>, stood?: Record<string, {name: string}|null>, back?: Record<string, number>, turned?: Record<string, {n: number, rest: number}>}} Card back: what a target's Armor or Grit turned back of an applied hit; turned: what of that is on the attacker, and what their track lost; stood: whom a target took the place of; surge: what a weapon added to the attack; fury: the Morale a berserk hit cost; lent: Sorcery points an item lent; guard: what a target's token takes off a Maneuver */

/** What a maneuver's defender chose, in words. */
const choseSays = (/** @type {{accept: boolean, n: number, tested?: boolean}} */ { accept, n, tested }, /** @type {string} */ track) => {
  if (accept) return t("Accepted");
  return tested ? t("Resisted") : t("Took", { n, track: t(track) });
};

/** What an ally's help adds to what a target takes, as the card holds it. */
const aidOf = (/** @type {Card} */ card, /** @type {number|string} */ at) => (card.aid && String(at) in card.aid ? card.aid[String(at)].n : 0);

/** A damage formula in words. */
const said = (/** @type {string} */ formula) => saidFormula(formula, (n) => t("AtLeast", { n }));

/**
 * The Athletics ability a hero may dodge a Warfare attack with: rated at the
 * rules' Talent rank or higher.
 * @param {any} actor
 */
function dodger(actor) {
  const rank = rulesValues().talentRank;
  if (typeof rank !== "number" || actor?.type !== "pc") return null;
  const item = actor.items?.find((/** @type {any} */ i) => i.type === "generalAbility" && roleOf(i, MODULE_ID).talentUse === "dodge");
  return item && int(item.system.rating) >= rank ? item : null;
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
  const card = /** @type {Card|undefined} */ (message.getFlag(MODULE_ID, "card"));
  if (card?.kind !== "attack" || !card.targets[at]) return;
  await message.setFlag(MODULE_ID, "card", { ...card, dodged: { ...card.dodged, [at]: true } });
}

/** @typedef {{bonus: number, penalty: number, rating: number, maneuver: string, puts?: Card["puts"], raised?: number, help?: {id: string, name: string}|null, extra?: any, weapon?: string, penaltyWhy?: string, tracks?: ("health"|"morale")[], modifier?: number, sphere?: string, lent?: number, any?: {dice?: string, dodgeable: boolean}, ready?: boolean, moved?: Partial<Record<"health"|"morale", number>>}} Attack tracks, modifier and sphere: what an item's Sphere hurts, adds and is called; lent: the Sorcery points an item lent; ready: the drawbacks of no ranks are set aside */

/** @type {Map<string, Attack>} what the test dialog chose for the attack it is about to roll, by ability uuid */
const pending = new Map();

/**
 * Hands the test dialog's bonus and the attacker's rating to the card the
 * system is about to post for that ability.
 * @param {string} uuid the ability
 * @param {Attack} attack
 */
export function pendAttack(uuid, attack) {
  pending.set(uuid, attack);
}

/**
 * The attack's result: the roll, plus the bonus the system's Difficulty took
 * off, less what the attacker's bands put on it.
 * @param {any} message
 * @param {Card} card
 */
export const attackTotal = (message, card) => int(message.rolls?.[0]?.total) + int(card.bonus) + int(card.surge) - int(card.penalty);

/**
 * What the attack did to one target on one track: hit, critical, extra foes.
 * @param {any} message
 * @param {Card} card
 * @param {any} actor the target
 * @param {"health"|"morale"} track
 */
export const outcome = (message, card, actor, track) => (lacksTrack(actor, track) ? { hit: false, crit: 0, extra: 0 } : attackOutcome(attackTotal(message, card), thresholdOf(card, actor, track), int(card.rating), steppedRules(rulesValues(), card.route?.tags ?? [])));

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

/** What an attack card says of its reach, for the distance to be judged by. */
const shotOf = (/** @type {Card} */ card) => ({ ability: card.ability, reach: card.ranges?.length ? card.ranges : reachOf(card.ability), most: thrownTo(card.route?.tags) });

/**
 * Keeps each target's Thresholds on an attack card as it is made.
 * @param {any} message
 */
function stampThresholds(message) {
  const card = /** @type {Card|undefined} */ (message.getFlag(MODULE_ID, "card"));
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
 * @param {{ability: string, reach: number[], most?: number}} shot
 * @param {{uuid: string, name: string}[]} [targets] who is attacked, where that is not everyone targeted
 * @returns {ReturnType<typeof thresholdAgainst>|null}
 */
export function targetDifficulty(tracks, attacker, shot, targets = targetsNow()) {
  if (tracks.length !== 1 || targets.length !== 1) return null;
  const actor = actorOf(targets[0].uuid);
  return actor && !lacksTrack(actor, tracks[0]) ? thresholdAgainst(actor, tracks[0], attacker, shot) : null;
}

/** @param {string} uuid a token's uuid, or an actor's own where it has no token on the scene */
export function actorOf(uuid) {
  const who = /** @type {any} */ (foundry.utils.fromUuidSync(uuid));
  return who?.documentName === "Actor" ? who : (who?.actor ?? null);
}

/**
 * A hero keeps Health and Morale on its track abilities; a foe in its resources.
 * @param {any} actor
 * @param {"health"|"morale"} track
 */
export function current(actor, track) {
  const item = actor.items?.find((/** @type {any} */ i) => i.system?.linkToResource && i.system?.resourceId === track);
  return item ? { item, value: int(item.system.pool), min: int(item.system.min) } : { item: null, value: int(actor.system.resources?.[track]?.value), min: Number(actor.system.resources?.[track]?.min ?? (actor.type === "pc" ? CIRCLES.trackMin : CIRCLES.foeMin)) };
}

/**
 * @param {any} message
 * @param {string} uuid the target token
 * @param {"health"|"morale"} track
 * @param {string} [ward] the ward it draws on, by its id
 */
async function apply(message, uuid, track, ward = "") {
  if (actorOf(uuid)?.isOwner && message.isOwner && (!ward || game.user?.isGM)) {
    await write(message, uuid, track, ward);
    return;
  }
  await relay("apply", { message: message.id, uuid, track, ward });
}

/** What is left of a hit something takes only half of; all of it while the rules hold no number to divide by. */
const halved = (/** @type {number} */ n) => Math.floor(n / Math.max(1, int(rulesValues().halfDivisor)));

/** @typedef {"health"|"morale"} Track */
/** @typedef {{message: any, card: Card, at: number, actor: any, track: Track}} Spot one target of a card, on one track; at: its place on the card */

/** Reads a track from a button or a request. */
const trackFrom = (/** @type {unknown} */ named) => /** @type {Track} */ (named === "morale" ? "morale" : "health");

/** What makes a loss worse for someone now: a poison every loss of Health, or any loss but its own; a place every loss of one track. */
export function worseNow(/** @type {any} */ actor, /** @type {Track} */ track, own = false) {
  const now = nowOf(actor);
  return (track === "health" ? int(now.more) : 0) + int(now.moreOn?.[track]) + (own ? 0 : int(now.moreAny));
}

/** The same for a card's loss: one that came with an effect says itself how much worse it was before that effect was on. */
const worseBy = (/** @type {any} */ message, /** @type {any} */ actor, /** @type {Track} */ track) => message.getFlag(MODULE_ID, "worse") ?? worseNow(actor, track, message.getFlag(MODULE_ID, "harm")?.own);

/** The Armor or Grit a hit meets; none where the roller set what the hit does, Armor and Grit already off it. */
function soakMet(/** @type {Omit<Spot, "at">} */ { card, actor, track }) {
  const at = card.targets.findIndex((x) => actorOf(x.uuid) === actor);
  const net = card.kind === "attack" ? (card.own?.[at] ?? card.damage)?.net : card.net;
  return net ? 0 : soakAgainst(actor, track, card.route?.tags ?? [], card.ability);
}

/**
 * What a hit takes off a target: the damage less its Armor or Grit, as much of
 * it as the attacker's Spot Frailty leaves, then halved by a special that
 * holds this round, or by the ward it draws on.
 * @param {Omit<Spot, "at">} spot
 * @param {number} total
 * @param {""|"ward"|"charm"} [by] what it draws on: a charm halves it, a ward divides it as the rules say
 */
function takenBy(spot, total, by = "") {
  const { message, actor, track } = spot;
  const worn = soakMet(spot);
  const frailty = worn ? frailtyOf(foundry.documents.ChatMessage.getSpeakerActor(message.speaker), actor, track) : { n: 0, name: "" };
  const ignored = { ...frailty, n: Math.min(worn, frailty.n) };
  const soak = worn - ignored.n;
  const half = halvedNow(actor, track) || guarded(actor);
  const through = damageTaken(total, soak);
  if (track === "health" && untouchedNow(actor)) return { soak: 0, ignored: { n: 0, name: "" }, half: false, untouched: true, more: 0, n: 0 };
  const lessened = () => {
    if (half || by === "charm") return halved(through);
    return by ? warded(through) : through;
  };
  const kept = lessened();
  const more = kept > 0 ? worseBy(message, actor, track) : 0;
  return { soak, ignored, half, untouched: false, more, n: kept + more };
}

/**
 * What a target's Armor or Grit turns back on whoever attacked it: as much as it took off the hit.
 * @param {Card} card
 * @param {any} actor the target
 * @param {"health"|"morale"} track
 * @param {number} soak
 * @param {number} total the damage before it
 */
const turnedBack = (card, actor, track, soak, total) => (card.kind === "attack" && turnsNow(actor, track) ? Math.max(0, Math.min(soak, total)) : 0);

/**
 * Puts what was turned back on the attacker.
 * @param {any} message
 * @param {number} at the target's place on the card
 * @param {"health"|"morale"} track
 */
async function turnBack(message, at, track) {
  const card = /** @type {Card|undefined} */ (message.getFlag(MODULE_ID, "card"));
  const actor = actorOf(card?.targets[at]?.uuid ?? "");
  const attacker = foundry.documents.ChatMessage.getSpeakerActor(message.speaker);
  const key = appliedKey(at, track);
  if (!card || !actor || !attacker || card.turned?.[key] || !hitTargets(message, card).includes(card.targets[at])) return;
  const total = cardTotal(message, card, at);
  const n = card.back?.[key] ?? turnedBack(card, actor, track, takenBy({ message, card, actor, track }, total).soak, total);
  if (!n || lacksTrack(attacker, track)) return;
  const before = current(attacker, track).value;
  await hurt(attacker, track, n);
  await wasHurt(attacker);
  await message.update({ [`flags.${MODULE_ID}.card.turned.${key}`]: { n, rest: before - current(attacker, track).value } });
}

/**
 * Takes back what was turned back, the GM's undo.
 * @param {any} message
 * @param {number} at
 * @param {"health"|"morale"} track
 */
async function undoTurned(message, at, track) {
  const key = appliedKey(at, track);
  const turned = /** @type {Card|undefined} */ (message.getFlag(MODULE_ID, "card"))?.turned?.[key];
  const attacker = foundry.documents.ChatMessage.getSpeakerActor(message.speaker);
  if (!mayUndo(game.user) || !turned || !attacker) return;
  if (turned.rest) await hurt(attacker, track, -turned.rest);
  await message.update({ [`flags.${MODULE_ID}.card.turned.${key}`]: removal() });
}

/**
 * The line of a hit that is turned back, with its button, or what was applied; "" for one that is not.
 * @param {Spot} spot
 * @param {number} total the damage before Armor or Grit
 */
function turnedLine(spot, total) {
  const { message, card, at, actor, track } = spot;
  const key = appliedKey(at, track);
  const done = card.turned?.[key];
  const attacker = foundry.documents.ChatMessage.getSpeakerActor(message.speaker);
  // an applied hit keeps what it was then
  const n = done?.n ?? (card.applied?.[key] !== undefined ? int(card.back?.[key]) : turnedBack(card, actor, track, takenBy(spot, total).soak, total));
  if (!attacker || !n || lacksTrack(attacker, track)) return "";
  const name = String(message.speaker?.alias || attacker.name);
  const may = attacker.isOwner && (message.isOwner || gmHere());
  const undo = mayUndo(game.user) && done ? ` <button type="button" class="sots-card-undo" data-sots-turned="undo" data-track="${esc(track)}" data-at="${at}">${esc(t("Undo"))}</button>` : "";
  const act = done
    ? `<span class="sots-card-done">${esc(t("Applied", { n, track: t(track) }))}</span>${undo}`
    : `<button type="button" data-sots-turned="apply" data-track="${esc(track)}" data-at="${at}" ${may ? "" : "disabled"}>${esc(t("TurnedApply", { name }))}</button>`;
  return `<div class="sots-card-turned"><span>${esc(t("Turned", { name }))}</span> <b data-hurts="${esc(track)}">${n} ${esc(t(track))}</b> ${act}</div>`;
}

/** The target a hit is to be put on, on a track it hurts and has not been put on; null where it can't be. */
function spotFor(/** @type {any} */ message, /** @type {string} */ uuid, /** @type {Track} */ track) {
  const card = /** @type {Card|undefined} */ (message.getFlag(MODULE_ID, "card"));
  const actor = actorOf(uuid);
  const at = card?.targets.findIndex((x) => x.uuid === uuid) ?? -1;
  if (!card || !actor || at < 0) return null;
  if (card.kind === "attack" && (!card.damage || hitTargets(message, card).every((x) => x.uuid !== uuid))) {
    ui.notifications?.warn(t("NoHit", { name: actor.name }), { console: false });
    return null;
  }
  if (!tracksOf(card).includes(track) || lacksTrack(actor, track) || card.applied?.[appliedKey(at, track)] !== undefined) return null;
  return { message, card, at, actor, track };
}

/** What a target draws on against a hit; "" for a ward that ran out since the card was drawn. */
function drawsOn(/** @type {any} */ actor, /** @type {string} */ ward) {
  if (ward && charmOver(actor)?.id === ward) return "charm";
  return ward && wardsOver(actor).some((w) => w.id === ward) ? "ward" : "";
}

/** Takes what the route drains first out of a target's pools. */
async function drain(/** @type {any} */ actor, /** @type {{id: string, n: number}[]} */ steps) {
  const drained = [];
  for (const step of steps) {
    const item = actor.items.get(step.id);
    await item.update({ "system.pool": int(item.system.pool) - step.n });
    drained.push({ name: String(item.name), n: step.n });
  }
  return drained;
}

/**
 * Makes the write: here when this user may, or on the GM's client for a player; one at a time for a card, so the same hit asked for twice lands once.
 * @param {any} message
 * @param {string} uuid the target token
 * @param {"health"|"morale"} track
 * @param {string} [ward] the ward it draws on, by its id; on the GM's client
 */
const write = (message, uuid, track, ward = "") => inTurn(message, async () => {
  const spot = spotFor(message, uuid, track);
  if (!spot) return;
  const { card, at, actor } = spot;
  const by = drawsOn(actor, ward);
  if (ward && !by) return;
  const total = cardTotal(message, card, at);
  const { n: taken, soak } = takenBy(spot, total, by);
  const back = turnedBack(card, actor, track, soak, total);
  // its last use may have gone to another hit just now
  if (by === "ward" && !(await drawOn(ward, -1))) return;
  if (by === "charm") await useUp(actor.items.get(ward));
  // the pools the route drains first, then the track takes the rest
  const { steps, rest } = drainSteps(taken, card.route?.drain ?? [], poolsOf(actor));
  const drained = await drain(actor, steps);
  const before = current(actor, track).value;
  if (rest) await beforeHit(card, actor, track, rest);
  if (rest) await hurt(actor, track, rest);
  if (rest) await wasHurt(actor);
  const paid = await afterHit(message, card, actor, track, before);
  // the card remembers what was applied where its author or a GM can write it;
  // keyed by the target's place on the card, since a uuid's dots would nest
  const key = appliedKey(at, track);
  // what the track lost, which a floor may have made less than the rest: the undo gives back only that
  const undo = { who: uuid, rest: before - current(actor, track).value, pools: steps, ...(by ? { ward } : {}), ...(paid ? { paid } : {}) };
  await message.setFlag(MODULE_ID, "card", { ...card, applied: { ...card.applied, [key]: taken }, undo: { ...card.undo, [key]: undo }, ...(drained.length ? { drained: { ...card.drained, [key]: drained } } : {}), ...(back ? { back: { ...card.back, [key]: back } } : {}) });
});

/**
 * Whether someone else may still take a Health hit or a Maneuver for one of a card's targets: nothing of it has landed.
 * @param {any} message
 * @param {number} at the target's place on the card
 */
export function mayStandIn(message, at) {
  const card = /** @type {Card|undefined} */ (message?.getFlag(MODULE_ID, "card"));
  return card?.kind === "attack" && tracksOf(card).includes("health") && hitTargets(message, card).includes(card.targets[at]) && !card.choices?.[at] && Object.keys(card.applied ?? {}).every((key) => !key.startsWith(`${at}-`));
}

/**
 * Has someone take the place of a target an attack hit. The damage is on the
 * card from the moment it hits; until it is applied, whose it is can change.
 * @param {any} message the attack's card, one this user may write
 * @param {number} at the target's place on the card
 * @param {{uuid: string, name: string}} by who steps in
 * @param {boolean} [anew] whether the attack is weighed again against who steps in, and may miss; else it hits them as it hit
 * @returns {Promise<import("../rules/undo.mjs").Change[]>} for the Undo of the line that says so; none when it could not be done
 */
export async function standIn(message, at, by, anew = false) {
  const card = /** @type {Card} */ (message.getFlag(MODULE_ID, "card"));
  const actor = actorOf(by.uuid);
  if (!actor || !mayStandIn(message, at) || card.targets.some((x) => actorOf(x.uuid) === actor)) return [];
  const path = `flags.${MODULE_ID}.card`;
  const swapped = (/** @type {any[]|undefined} */ list, /** @type {any} */ one) => card.targets.map((_, i) => (i === at ? one : list?.[i] ?? null));
  /** @type {Record<string, unknown>} */
  const update = { [`${path}.targets`]: swapped(card.targets, { uuid: by.uuid, name: by.name }), [`${path}.stood.${at}`]: { name: card.targets[at].name } };
  if (anew) {
    const shot = shotOf(card);
    const attacker = foundry.documents.ChatMessage.getSpeakerActor(message.speaker);
    const met = Object.fromEntries(/** @type {const} */ (["health", "morale"]).map((track) => [track, thresholdAgainst(actor, track, attacker, shot)]));
    update[`${path}.thresholds`] = swapped(card.thresholds, { health: met.health.total, morale: met.morale.total });
    update[`${path}.why`] = swapped(card.why ?? card.targets.map(() => ({ health: "", morale: "" })), { health: met.health.parts.join(", "), morale: met.morale.parts.join(", ") });
    // one harder to hit may take the critical's dice off it
    if (card.damage?.crit && !attackOutcome(attackTotal(message, card), met.health.total, int(card.rating), steppedRules(rulesValues(), card.route?.tags ?? [])).crit) update[`${path}.damage`] = withoutCrit(card);
  }
  return change(message, update);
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
  const actor = card ? actorOf(undo?.who ?? card.targets.at(at)?.uuid ?? "") : null;
  if (!mayUndo(game.user) || !card || !undo || !actor) return;
  if (undo.rest) await hurt(actor, track, -undo.rest);
  for (const step of undo.pools) {
    const item = actor.items.get(step.id);
    if (item) await item.update({ "system.pool": int(item.system.pool) + step.n });
  }
  const charm = undo.ward ? actor.items.get(undo.ward) : null;
  if (charm) await giveBack(charm);
  else if (undo.ward) await drawOn(undo.ward, 1);
  await undoHit(undo.paid, actor);
  const gone = removal();
  const path = `flags.${MODULE_ID}.card`;
  await message.update({ [`${path}.applied.${key}`]: gone, [`${path}.undo.${key}`]: gone, [`${path}.drained.${key}`]: gone, [`${path}.back.${key}`]: gone });
}

/**
 * The damage a card deals one target before Armor or Grit: an attack's rolled
 * hit, or the extra foe's own, with an ally's help; or a damage card's roll.
 * @param {any} message
 * @param {Card} card
 * @param {number} at the target's place on the card
 */
export const cardTotal = (message, card, at) => (card.kind === "attack" ? int((card.own?.[at] ?? card.damage)?.total) + int(aidOf(card, at)) : int(message.rolls?.[0]?.total));

/**
 * What a target of a maneuver takes if it refuses the effect, before its Armor or Grit.
 * @param {any} message
 * @param {Card} card
 * @param {number} at
 */
const refused = (message, card, at) => Math.max(0, attackTotal(message, card) + int(card.raised) - int(rulesValues().maneuverLoss) - int(card.eased?.[at]) * int(rulesValues().maneuverEase) - int(card.grudge?.[at]) - int(card.guard?.[at]));

/**
 * What its Armor or Grit takes off that: most effects let it, and the card has a tick to leave it out (core p. 72).
 * @param {Card} card
 * @param {any} actor
 * @param {"health"|"morale"} track
 */
const refusedSoak = (card, actor, track) => soakAgainst(actor, track, card.route?.tags ?? [], card.ability);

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
      if (extra > taken) return alsoNear(attacker, track, shotOf(card), { actor, threshold: thresholdOf(card, actor, track) }, card.targets.map((x) => x.uuid));
    }
  }
  return [];
}

/**
 * The attack's damage without its critical's dice.
 * @param {Card} card
 * @returns {import("./damage-roll.mjs").Damage}
 */
const plainOf = (card) => {
  const { formula, total } = /** @type {import("./damage-roll.mjs").Damage} */ (card.damage?.crit ?? card.damage);
  return { formula, total };
};

/** That damage as the card keeps it, in place of what it held. */
const withoutCrit = (/** @type {Card} */ card) => new (/** @type {any} */ (foundry).data.operators.ForcedReplacement)(plainOf(card));

/**
 * Gives the critical's dice up for the foes the attack may also strike, then applies the hit without them.
 * @param {any} message
 * @param {string} uuid
 * @param {"health"|"morale"} track
 */
async function applyPlain(message, uuid, track) {
  const card = /** @type {Card|undefined} */ (message.getFlag(MODULE_ID, "card"));
  if (!card?.damage?.crit || !message.isOwner) return;
  await message.update({ [`flags.${MODULE_ID}.card.damage`]: withoutCrit(card) });
  await apply(message, uuid, track);
}

/**
 * Strikes one more foe with the same attack: base damage of its own, and the
 * first hit's critical dice given up.
 * @param {any} message
 * @param {string} uuid the foe's token
 * @param {number} [flat] damage given in place of a roll
 */
async function strikeAlso(message, uuid, flat = 0) {
  const card = /** @type {Card} */ (message.getFlag(MODULE_ID, "card"));
  const foe = moreFoes(message, card).find((x) => x.uuid === uuid);
  if (!foe || !card.damage) return;
  // struck before and taken back: the dice stay as they fell
  const fell = card.kept?.foes?.find((x) => x.uuid === uuid);
  const { formula, total } = flat > 0 ? { formula: String(flat), total: flat } : fell ?? await hitDamage(null, { spent: 0, crit: 0, modifier: card.modifier ?? 0, fixed: card.fixed ?? 0, dice: card.dice });
  const attacker = foundry.documents.ChatMessage.getSpeakerActor(message.speaker);
  const { damage, fury, changes = [] } = await raged(attacker, card, { formula, total });
  const at = card.targets.length;
  const shot = shotOf(card);
  const met = Object.fromEntries(/** @type {const} */ (["health", "morale"]).map((track) => [track, thresholdAgainst(actorOf(uuid), track, attacker, shot)]));
  const targets = [...card.targets, { uuid, name: foe.name }];
  const line = (/** @type {any[]|undefined} */ kept, /** @type {any} */ none, /** @type {any} */ one) => targets.map((_, i) => (i === at ? one : kept?.[i] ?? none));
  const thresholds = line(card.thresholds, { health: 0, morale: 0 }, { health: met.health.total, morale: met.morale.total });
  const why = line(card.why, { health: "", morale: "" }, { health: met.health.parts.join(", "), morale: met.morale.parts.join(", ") });
  const path = `flags.${MODULE_ID}.card`;
  await message.update({ [`${path}.targets`]: targets, [`${path}.thresholds`]: thresholds, [`${path}.why`]: why, [`${path}.own.${at}`]: damage, [`${path}.damage`]: withoutCrit(card), ...(fury === undefined ? {} : { [`${path}.fury`]: int(card.fury) + fury }), [`${path}.powers.strike-${at}`]: { say: "strike", name: foe.name, undo: { ...takeBack(card, plainOf(card)), changes, foe: flat > 0 ? null : { uuid, formula, total } } } });
}

/**
 * The points a maneuver's target may spend to soften it.
 * @param {any} actor
 * @returns {any[]}
 */
const easers = (actor) => (int(rulesValues().maneuverEase) > 0 && actor?.type === "pc" ? actor.items.filter((/** @type {any} */ i) => i.type === "investigativeAbility" && int(i.system.pool) > 0) : []);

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
    classes: ["sots-extras", "sots-roll-dialog", "sots-board"],
    content: `${boardHead({ name: t("EaseTitle", { name: actor.name }) })}<div class="form-group"><label>${esc(t("EasePoint"))}</label><select name="point">${points.map((i) => `<option value="${esc(i.id)}">${esc(i.name)} (${int(i.system.pool)})</option>`).join("")}</select></div>`,
    ok: { label: t("Ease", { n: int(rulesValues().maneuverEase) }), callback: (/** @type {any} */ _e, /** @type {any} */ button) => button.form.elements.point.value },
    rejectClose: false,
  }));
  const item = actor.items.get(String(id ?? ""));
  if (!item || int(item.system.pool) < 1) return;
  const at = message.getFlag(MODULE_ID, "card")?.targets.findIndex((/** @type {any} */ x) => x.uuid === uuid) ?? -1;
  await spendPoints(item, 1, { changes: [{ uuid: message.uuid, path: `flags.${MODULE_ID}.card.eased.${at}`, was: 0, now: 1 }] });
  if (message.isOwner) await softened(message, uuid);
  else await relay("ease", { message: message.id, uuid });
}

/** The hero who made a maneuver, while the GM may spend a point of an Enemy's of theirs against it (core p. 210). */
const grudged = (/** @type {any} */ message) => {
  const hero = foundry.documents.ChatMessage.getSpeakerActor(message.speaker);
  return enemyFields(hero, ["ease"]) ? hero : null;
};

/**
 * An Enemy's point makes a hero's maneuver easier to survive.
 * @param {any} message
 * @param {string} uuid the target's token
 */
async function begrudge(message, uuid) {
  const hero = grudged(message);
  if (!hero) return;
  const got = readEnemy((await ask(t("Grudge"), `${boardHead({ name: t("Grudge"), who: hero.name })}${enemyFields(hero, ["ease"])}`, t("Grudge"))) ?? {});
  const card = /** @type {Card|undefined} */ (message.getFlag(MODULE_ID, "card"));
  const at = card?.targets.findIndex((x) => x.uuid === uuid) ?? -1;
  if (!got || !card?.maneuver || at < 0 || card.choices?.[at]) return;
  await payEnemy(hero, got.id);
  await message.setFlag(MODULE_ID, "card", { grudge: { [at]: int(card.grudge?.[at]) + got.n } });
}

/**
 * Counts a point spent against a maneuver on its card.
 * @param {any} message
 * @param {string} uuid
 */
async function softened(message, uuid) {
  const card = /** @type {Card|undefined} */ (message.getFlag(MODULE_ID, "card"));
  const at = card?.targets.findIndex((x) => x.uuid === uuid) ?? -1;
  if (card?.maneuver && at >= 0 && !card.choices?.[at]) await message.setFlag(MODULE_ID, "card", { eased: { [at]: int(card.eased?.[at]) + 1 } });
}

/**
 * A target's rated pools a hit may drain: every ability with a pool but its tracks.
 * @param {any} actor
 */
const poolsOf = (actor) =>
  /** @type {any[]} */ (actor.items?.contents ?? [])
    .filter((i) => (i.type === "generalAbility" || i.type === "investigativeAbility") && !i.system?.linkToResource)
    .map((i) => ({ id: String(i.id), key: String(i.getFlag(MODULE_ID, "key") ?? ""), pool: int(i.system.pool), general: i.type === "generalAbility" }));

/**
 * Takes points off a target's track, no lower than its least.
 * @param {any} actor
 * @param {"health"|"morale"} track
 * @param {number} n
 * @returns {Promise<import("../rules/undo.mjs").Change[]>} for an Undo
 */
export function hurt(actor, track, n) {
  const { item, value, min } = current(actor, track);
  const next = Math.max(min, value - n);
  return item ? change(item, { "system.pool": next }) : change(actor, { [`system.resources.${track}.value`]: next });
}

/**
 * A maneuver's defender chooses: accept its effect, or take damage of the
 * attack's result less the rules' value, on the track the attack hit.
 * @param {any} message
 * @param {string} uuid the defender's token
 * @param {"health"|"morale"} track
 * @param {boolean} accept
 * @param {{typed?: number, tested?: boolean}} [how] typed: what refusing costs when it was typed over, as for Armor or Grit; tested: whether a test decided it, so that it costs nothing more
 */
async function chooseManeuver(message, uuid, track, accept, { typed, tested = false } = {}) {
  const card = /** @type {Card|undefined} */ (message.getFlag(MODULE_ID, "card"));
  const actor = actorOf(uuid);
  const at = card?.targets.findIndex((x) => x.uuid === uuid) ?? -1;
  if (!card?.maneuver || !actor || at < 0 || card.choices?.[at] || (!tested && typeof rulesValues().maneuverLoss !== "number")) return;
  if (!tracksOf(card).includes(track) || !outcome(message, card, actor, track).hit) return;
  const takesNow = () => {
    if (accept || tested) return 0;
    return typeof typed === "number" && Number.isFinite(typed) ? Math.max(0, Math.trunc(typed)) : damageTaken(refused(message, card, at), refusedSoak(card, actor, track));
  };
  const n = takesNow();
  if (n) await hurt(actor, track, n);
  if (accept && card.puts) await putManeuver(actor, card.puts, foundry.documents.ChatMessage.getSpeakerActor(message.speaker), resistedAt(message, card, at));
  await message.setFlag(MODULE_ID, "card", { ...card, choices: { ...card.choices, [at]: { accept, n, ...(tested ? { tested } : {}) } } });
}

/**
 * The Difficulty a Maneuver is resisted at: what its roller added to it, less what the target's token takes off.
 * @param {any} message
 * @param {Card} card
 * @param {number} at the target's place on the card
 */
const resistedAt = (message, card, at) => attackTotal(message, card) + int(card.raised) - int(card.grudge?.[at]) - int(card.guard?.[at]);

/**
 * A test of someone's track: a hero's by the ability, a foe's by a die and the
 * points the GM spends off the track.
 * @param {any} actor
 * @param {"health"|"morale"} track
 * @param {number} difficulty
 * @param {import("../rules/follow.mjs").Follows} what what the result decides
 * @param {import("./test-facts.mjs").TestOptions} [options] what a hero's test is, such as one that resists
 */
export async function trackTest(actor, track, difficulty, what, options = {}) {
  const { item, value } = current(actor, track);
  if (item) {
    await followTest(item, difficulty, what, options);
    return;
  }
  const most = Math.max(0, value);
  const got = await foundry.applications.api.DialogV2.prompt(/** @type {any} */ ({
    window: { title: t("EaseTitle", { name: actor.name }) },
    classes: ["sots-extras", "sots-roll-dialog", "sots-board"],
    content: `${boardHead({ name: t(track), who: actor.name, track, attack: true, icon: paletteIcon(track) })}<p>${esc(t("Resist", { track: t(track), n: difficulty }))}</p>${pointsRow({ name: "n", label: t("ResistPoints", { track: t(track), n: most }), value: 0, min: 0, max: most, color: paletteColor(track) })}`,
    ok: { label: t("ResistRoll"), callback: (/** @type {any} */ _e, /** @type {any} */ button) => button.form.elements.n.value },
    rejectClose: false,
  }));
  if (got === null || got === undefined) return;
  const n = Math.max(0, Math.min(most, int(got)));
  if (n) await hurt(actor, track, n);
  const roll = await new foundry.dice.Roll(`${formulaOf(diceFor(actor, ""))}${n ? ` + ${n}` : ""}`).evaluate();
  await roll.toMessage(/** @type {any} */ ({ speaker: foundry.documents.ChatMessage.getSpeaker({ actor }), flavor: t("Resist", { track: t(track), n: difficulty }) }));
  const by = int(roll.total) - difficulty;
  await follow(what, { passed: by >= 0, by, message: null });
}

/**
 * A maneuver's target tests the track it goes for against the attack: a hero
 * by the ability, a foe by a die and the points the GM spends off the track.
 * @param {any} message
 * @param {string} uuid the target's token
 * @param {"health"|"morale"} track
 */
async function resistManeuver(message, uuid, track) {
  const card = /** @type {Card|undefined} */ (message.getFlag(MODULE_ID, "card"));
  const actor = actorOf(uuid);
  if (!card?.maneuver || !actor?.isOwner || !optionOn("maneuverTest")) return;
  const difficulty = resistedAt(message, card, card.targets.findIndex((x) => x.uuid === uuid));
  await trackTest(actor, track, difficulty, { kind: "maneuver", card: message.id, uuid, track });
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
  const classes = /** @type {string[]} */ (actor?.sheet?.options.classes ?? []);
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

/** A line of a card, as an element of its own. */
function note(/** @type {string} */ className, /** @type {string} */ text) {
  const div = document.createElement("div");
  div.className = className;
  div.textContent = text;
  return div;
}

/** The lines above the targets: the maneuver, the Sphere, and what was added, where nothing else on the card says so. */
function headNotes(/** @type {any} */ message, /** @type {Card} */ card) {
  if (card.kind !== "attack") return [];
  const [bonus, penalty] = [int(card.bonus), int(card.penalty)];
  const says = [bonus ? t("Bonus", { n: bonus }) : "", penalty ? t("Penalty", { n: penalty, why: card.penaltyWhy || t("PenaltyWhy") }) : ""].filter(Boolean).join(", ");
  return [
    ...(card.maneuver ? [note("sots-card-maneuver", t("Maneuver", { effect: card.maneuver }))] : []),
    ...(card.sphere ? [note("sots-card-bonus", t("Sphere", { name: card.sphere }))] : []),
    // how it was made says the same where the card has it
    ...(says && !message.getFlag(MODULE_ID, "how") ? [note("sots-card-bonus", says)] : []),
  ];
}

/** Words in brackets beside a target. */
const aside = (/** @type {string} */ text) => ` <span class="sots-card-sum">(${esc(text)})</span>`;

const lacksSays = (/** @type {Track} */ track) => `<span class="is-miss">${esc(t("NoTrack", { track: t(track) }))}</span>`;

/** The buttons a maneuver's defender has: to accept it, or to take the damage, with their Armor or Grit off it. */
function choiceHtml(/** @type {Spot} */ { message, card, at, actor, track }) {
  const full = refused(message, card, at);
  // the numbers after Armor or Grit would tell a player who may not see it
  const soak = seesFoe(actor, track === "health" ? "armor" : "grit") ? refusedSoak(card, actor, track) : 0;
  const n = damageTaken(full, soak);
  const [uuid, off] = [esc(card.targets[at].uuid), actor.isOwner || gmHere() ? "" : "disabled"];
  const soaks = soak > 0 && full ? `<label class="sots-card-sum"><input type="checkbox" checked data-sots-soaked="${n}" data-full="${full}" data-track="${esc(track)}" ${off}> ${esc(t("Soaks", { n: soak, name: t(`Soak.${track}`) }))}</label>` : "";
  const eases = full && actor.isOwner && easers(actor).length ? `<button type="button" data-sots-ease="${uuid}">${esc(t("Ease", { n: int(rulesValues().maneuverEase) }))}</button>` : "";
  return `<button type="button" data-sots-maneuver="accept" data-track="${esc(track)}" data-uuid="${uuid}" ${off}>${esc(t("Accept"))}</button><input type="number" min="0" step="1" data-sots-takes value="${n}" data-tooltip="${esc(t("TakeHint"))}" aria-label="${esc(t("TakeHint"))}" ${off}><button type="button" data-sots-maneuver="take" data-track="${esc(track)}" data-uuid="${uuid}" ${off}>${esc(t("Take", { n, track: t(track) }))}</button>${soaks}${eases}`;
}

/** A maneuver that hit: its defender accepts the effect, or takes the damage or tests against it. */
function maneuverHtml(/** @type {Spot} */ spot) {
  const { message, card, at, actor, track } = spot;
  const { uuid } = card.targets[at];
  const chose = card.choices?.[at];
  const eased = int(card.eased?.[at]);
  const answer = () => {
    if (chose) return `<span class="sots-card-done">${esc(choseSays(chose, track))}</span>${chose.accept && card.puts ? freeButtons(actor, uuid) : ""}`;
    return optionOn("maneuverTest") ? `<button type="button" data-sots-resist="${esc(uuid)}" data-board data-track="${esc(track)}" ${actor.isOwner ? "" : "disabled"}>${esc(t("Resist", { track: t(track), n: resistedAt(message, card, at) }))}</button>` : choiceHtml(spot);
  };
  return [
    eased ? aside(t("Eased", { n: eased })) : "",
    card.puts && !chose ? aside(putsSays(card.puts)) : "",
    answer(),
    card.grudge?.[at] ? aside(t("Grudged", { n: int(card.grudge[at]) })) : "",
    !chose && actor.type === "npc" && grudged(message) ? `<button type="button" data-sots-grudge="${esc(uuid)}">${esc(t("Grudge"))}</button>` : "",
  ].join("");
}

/** A hero with the Athletics Talent may dodge a Warfare hit, until the hit's damage is on them. */
function dodgeHtml(/** @type {Spot} */ { message, card, at, actor, track }) {
  const by = dodgeableOf(card) && card.applied?.[appliedKey(at, track)] === undefined ? dodger(actor) : null;
  return by ? `<button type="button" data-sots-dodge="${at}" data-board ${actor.isOwner ? "" : "disabled"}>${esc(t("Dodge", { n: dodgeAt(actor, attackTotal(message, card)), ability: String(by.name ?? "") }))}</button>` : "";
}

/** How far an attack that missed fell short of the nearest target; 0 where this user may not see a Threshold it met. */
export function missedBy(/** @type {any} */ message, /** @type {Card} */ card) {
  const met = card.targets.map((x) => actorOf(x.uuid)).filter(Boolean).flatMap((actor) => tracksOf(card).filter((track) => !lacksTrack(actor, track)).map((track) => ({ sees: seesFoe(actor, "threshold"), n: thresholdOf(card, actor, track) - attackTotal(message, card) })));
  return met.length && met.every((x) => x.sees) ? Math.max(0, Math.min(...met.map((x) => x.n))) : 0;
}

/** What an attack came to against one target on one track, with what can be done about it. */
function attackHtml(/** @type {Spot} */ spot) {
  const { message, card, at, actor, track } = spot;
  if (lacksTrack(actor, track)) return lacksSays(track);
  const { hit, crit } = outcome(message, card, actor, track);
  const sees = seesFoe(actor, "threshold");
  const critical = crit && !card.maneuver && !card.own ? ` <b class="is-crit">${esc(t("Critical"))}</b>` : "";
  const why = sees && card.why?.[at]?.[track] ? aside(card.why[at][track]) : "";
  const says = `<span class="${hit ? "is-hit" : "is-miss"}">${esc(t(`${hit ? "Hit" : "Miss"}${sees ? "" : "Only"}`, { track: t(track), threshold: thresholdOf(card, actor, track) }))}${critical}</span>${why}`;
  if (!hit) return says;
  // the damage rolled with the attack: one click puts it on this target
  const damage = card.damage ? applyButton(spot, cardTotal(message, card, at)) + turnedLine(spot, cardTotal(message, card, at)) : "";
  const maneuver = card.maneuver && (optionOn("maneuverTest") || typeof rulesValues().maneuverLoss === "number") ? maneuverHtml(spot) : "";
  return `${says}${dodgeHtml(spot)}${damage}${maneuver}`;
}

/** What a card says of one target, on each track it hurts. */
function tracksHtml(/** @type {any} */ message, /** @type {Card} */ card, /** @type {number} */ at, /** @type {any} */ actor) {
  if (!actor) return `<span>${esc(t("Gone"))}</span>`;
  const spots = tracksOf(card).map((track) => ({ message, card, at, actor, track }));
  if (card.kind === "attack") return card.dodged?.[at] ? `<span class="sots-card-done">${esc(t("Dodged"))}</span>` : spots.map(attackHtml).join("");
  const total = int(message.rolls?.[0]?.total);
  return spots.map((spot) => (lacksTrack(actor, spot.track) ? lacksSays(spot.track) : applyButton(spot, total))).join("");
}

/** The line of one target. */
function targetRow(/** @type {any} */ message, /** @type {Card} */ card, /** @type {number} */ at) {
  const { uuid, name } = card.targets[at];
  const actor = actorOf(uuid);
  const [own, aid] = [card.own?.[at], card.aid?.[at]];
  const sums = [own ? t("DamageLine", { formula: said(own.formula) }) : "", aid ? teamSays("Added", { n: aid.n, by: aid.by }) : ""].filter(Boolean);
  const row = note("sots-card-target", "");
  row.innerHTML = [
    `<span class="sots-card-name">${esc(name)}</span>${card.stood?.[at] ? aside(t("StoodIn", { name: card.stood[at].name })) : ""}`,
    tracksHtml(message, card, at, actor),
    sums.length ? ` <span class="sots-card-sum">${own ? `<b>${int(own.total)}</b> ` : ""}${esc(sums.join(", "))}</span>` : "",
    actor && message.getFlag(MODULE_ID, "harm") ? freeButtons(actor, uuid) : "",
  ].join("");
  return row;
}

/** How many foes more an attack may strike. */
function spareOf(/** @type {any} */ message, /** @type {Card} */ card) {
  if (card.kind !== "attack" || card.maneuver || card.help) return 0;
  const tracks = tracksOf(card);
  const extra = card.targets.map((x, at) => (actorOf(x.uuid) && !card.own?.[at] && !card.dodged?.[at] ? Math.max(...tracks.map((track) => outcome(message, card, actorOf(x.uuid), track).extra)) : 0));
  return Math.max(0, ...extra) - Object.keys(card.own ?? {}).length;
}

/** The rest of a strong attack: the foes it may also strike, or only how many where no fight says who. */
function spareNote(/** @type {any} */ message, /** @type {Card} */ card, /** @type {number} */ spare) {
  const near = moreFoes(message, card);
  const flat = int(rulesValues().cleaveFlat);
  const unsure = near.filter((x) => x.maybe);
  const dealt = card.damage?.crit && Object.keys(card.applied ?? {}).length;
  const critical = (near.length || dealt) && card.damage?.crit ? ` (${esc(teamSays(dealt ? "CriticalDealt" : "NotCritical"))})` : "";
  const buttons = near.map((x) => `<button type="button" data-sots-also="${esc(x.uuid)}">${esc(teamSays("Also", { name: x.name }))}</button>${flat > 0 ? ` <button type="button" data-sots-also="${esc(x.uuid)}" data-flat="${flat}">${esc(teamSays("AlsoFlat", { n: flat, name: x.name }))}</button>` : ""}`).join(" ");
  const div = note("sots-card-extra sots-card-tags", "");
  div.innerHTML = `${esc(t("Extra", { n: spare }))}${critical} ${buttons}${unsure.length ? ` <span class="sots-card-sum">${esc(teamSays("Unsure", { names: listOf(unsure.map((x) => x.name)) }))}</span>` : ""}`;
  return div;
}

/** What the weapon does besides, and the shot that has to be loaded again. */
function tagsNote(/** @type {any} */ message, /** @type {Card} */ card, /** @type {string[]} */ tags) {
  const div = note("sots-card-tags", tags.join("; "));
  const weapon = card.weapon ? foundry.documents.ChatMessage.getSpeakerActor(message.speaker)?.items.get(card.weapon) : null;
  if (weapon?.isOwner && hasTag(tags, "reload")) div.insertAdjacentHTML("beforeend", ` <button type="button" data-sots-reload="${esc(weapon.uuid)}">${esc(t("Reload", { name: weapon.name }))}</button>`);
  return div;
}

/** The lines under the targets. */
function footNotes(/** @type {any} */ message, /** @type {Card} */ card) {
  const spare = spareOf(message, card);
  const tags = card.kind === "attack" ? card.route?.tags ?? [] : [];
  return [
    ...(spare > 0 ? [spareNote(message, card, spare)] : []),
    // a teamwork attack says what it gave, and to whom
    ...(card.help && card.helped ? [note("sots-card-aid", teamSays("Gave", { n: card.helped.dice, name: card.help.name, foe: card.helped.foe }))] : []),
    ...(tags.length ? [tagsNote(message, card, tags)] : []),
  ];
}

/** The damage the hit rolled, on the same card. */
function damageNote(/** @type {NonNullable<Card["damage"]>} */ { total, net, formula, lift }) {
  const line = note("sots-card-damage", "");
  line.innerHTML = `<b>${esc(String(int(total)))}</b> <span>${esc(net ? t("DamageSet") : t("DamageLine", { formula: `${said(formula)}${lift ? ` ${t("Lifted", { n: lift })}` : ""}` }))}</span>`;
  return line;
}

/**
 * @param {any} message
 * @param {HTMLElement} html
 */
function render(message, html) {
  dress(message, html);
  const card = /** @type {Card|undefined} */ (message.getFlag(MODULE_ID, "card"));
  if (message.rolls?.length && message.isContentVisible !== false) drawBest(message, html);
  // a test the GM has yet to roll has no total to read
  if (!card?.targets.length || !message.rolls?.length) return;
  const box = note("sots-extras sots-card-targets", "");
  if (card.kind === "attack" && card.damage) box.append(damageNote(card.damage));
  box.append(...headNotes(message, card), ...card.targets.map((_, at) => targetRow(message, card, at)), ...footNotes(message, card));
  (html.querySelector(".message-content") ?? html).append(box);
}

/** Where a hit was applied: what it took, and the GM's button to take it back. */
function appliedHtml(/** @type {Spot} */ { card, at, actor, track }, /** @type {number} */ n) {
  const key = appliedKey(at, track);
  const did = card.undo?.[key];
  const drained = (card.drained?.[key] ?? []).map((d) => t("Drained", { n: d.n, name: d.name })).join(", ");
  const undo = mayUndo(game.user) && did ? ` <button type="button" class="sots-card-undo" data-sots-undo="${esc(track)}" data-at="${at}">${esc(t("Undo"))}</button>` : "";
  const ward = did?.ward ? ` (${esc(actor.items?.get(did.ward)?.name ?? wardSays("Drawn"))})` : "";
  return `<span class="sots-card-done">${esc(t(seesFoe(actor, track) ? "Applied" : "AppliedUnseen", { n, track: t(track) }))}${ward}${drained ? ` (${esc(drained)})` : ""}</span>${undo}`;
}

/** The sum a hit makes: the damage, less the target's Armor or Grit; a foe's other Armor or Grit says when it holds, also where it is none. */
function sumHtml(/** @type {Spot} */ { card, actor, track }, /** @type {ReturnType<typeof takenBy>} */ { soak, ignored, half, untouched }, /** @type {number} */ total) {
  const name = t(`Soak.${track}`);
  const about = { ability: card.ability, tags: card.route?.tags ?? [] };
  const other = otherSays(actor, SOAK[track], about);
  return [
    other ? t("Other", { name, n: statNow(actor, SOAK[track], about), when: other }) : "",
    soak > 0 ? t("Less", { total, soak, name }) : "",
    ignored.n ? t("Ignores", { by: ignored.name, n: ignored.n, name }) : "",
    half ? wardSays(halvedNow(actor, track) ? "Half" : "Guarded") : "",
    untouched ? t("Untouched") : "",
  ].filter(Boolean).map((x) => ` <span class="sots-card-sum">${esc(x)}</span>`).join("");
}

/** The wards and charms the hurt one may draw on for a hit, once they see what it does. */
function wardsHtml(/** @type {Spot} */ spot, /** @type {number} */ total, /** @type {boolean} */ may) {
  const { card, at, actor, track } = spot;
  const button = (/** @type {string} */ id, /** @type {string} */ label) => ` <button type="button" data-sots-apply="${esc(track)}" data-ward="${esc(id)}" data-uuid="${esc(card.targets[at].uuid)}" ${may && gmHere() ? "" : "disabled"}>${esc(label)}</button>`;
  const [wards, charm] = [wardsOver(actor), charmOver(actor)];
  const flashback = isFoe(actor) ? "" : flashbackButton();
  return `${wards.map((w) => button(w.id, wardSays(wards.length > 1 ? "UseOf" : "Use", { name: w.by, n: takenBy(spot, total, "ward").n, track: t(track) }))).join("") || flashback}${charm ? button(charm.id, wardSays("Charm", { item: charm.name, n: takenBy(spot, total, "charm").n, track: t(track) })) : ""}`;
}

/**
 * A target's Apply button, or what was applied.
 * @param {Spot} spot
 * @param {number} total the damage before Armor or Grit
 */
function applyButton(spot, total) {
  const { message, card, at, actor, track } = spot;
  const done = card.applied?.[appliedKey(at, track)];
  if (done !== undefined) return appliedHtml(spot, done);
  const may = (message.isOwner && gmHere()) || actor.isOwner;
  const taken = takenBy(spot, total);
  // the numbers after Armor or Grit would tell a player who may not see it
  const sees = seesFoe(actor, track === "health" ? "armor" : "grit");
  const button = (/** @type {string} */ data, /** @type {string} */ key, /** @type {number} */ n) => `<button type="button" data-sots-apply="${esc(track)}"${data} data-uuid="${esc(card.targets[at].uuid)}" ${may ? "" : "disabled"}>${esc(t(`${key}${sees ? "" : "Unseen"}`, { n, track: t(track) }))}</button>`;
  // a critical and the foes besides are one or the other: the hit without its dice keeps the others open
  const crit = card.kind === "attack" && !card.own?.[at] ? card.damage?.crit : undefined;
  const plain = crit && moreFoes(message, card).length ? ` ${button(' data-plain="true"', "ApplyPlain", takenBy(spot, int(crit.total) + int(aidOf(card, at))).n)}` : "";
  const wards = sees && taken.n && !taken.half ? wardsHtml(spot, total, may) : "";
  return `${button("", plain ? "ApplyCrit" : "Apply", taken.n)}${plain}${wards}${sees ? sumHtml(spot, taken, total) : ""}`;
}

/**
 * How many dice a critical adds: as many as every target hit was hit that hard.
 * @param {any} message
 * @param {Card} card
 */
const critOf = (message, card) => Math.min(...hitTargets(message, card).map((x) => Math.max(...tracksOf(card).map((track) => outcome(message, card, actorOf(x.uuid), track).crit))));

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
  await message.setFlag(MODULE_ID, "card", { damage: { formula: `${damage.formula} + ${dice}d6`, total, critDice: int(damage.critDice) + dice, crit: damage.crit ?? { formula: damage.formula, total: damage.total } } });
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
  await message.setFlag(MODULE_ID, "card", { helped: { dice: given, foe: foe.name } });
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
  await message.setFlag(MODULE_ID, "card", { ...card, damage, ...cost, ...(Object.keys(aid).length ? { aid } : {}) });
  if (area) await strikeArea(actor, area, hit[0], tracksOf(card));
}

/**
 * Rolls a hit's damage onto the attack card it came from, once, on the
 * roller's client: a test the GM rolls later gets it when its roll lands.
 * @param {any} message
 * @param {string} userId
 */
async function damageOnHit(message, userId) {
  const card = /** @type {Card|undefined} */ (message.getFlag(MODULE_ID, "card"));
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
  else if (fresh.length) await message.setFlag(MODULE_ID, "card", { missed: waiting });
}

/** Rolls the test that dodges an attack: its result must beat the attack, a Difficulty one higher, unless a shield makes meeting it enough. */
function rollDodge(/** @type {HTMLButtonElement} */ button, /** @type {any} */ message) {
  const card = /** @type {Card} */ (message.getFlag(MODULE_ID, "card"));
  const at = Number(button.dataset.sotsDodge);
  const item = dodger(actorOf(card.targets[at]?.uuid ?? ""));
  if (item?.isOwner) void followTest(item, dodgeAt(item.parent, attackTotal(message, card)), { kind: "dodge", card: message.id, at });
}

/** Has a maneuver's defender choose, here or on the GM's client. */
function choose(/** @type {HTMLButtonElement} */ button, /** @type {any} */ message) {
  const takes = /** @type {HTMLInputElement|null} */ (button.parentElement?.querySelector("[data-sots-takes]") ?? null);
  const data = { message: message.id, uuid: String(button.dataset.uuid), track: trackFrom(button.dataset.track), accept: button.dataset.sotsManeuver === "accept", n: takes ? Number(takes.value) : undefined };
  if (actorOf(data.uuid)?.isOwner && message.isOwner) void chooseManeuver(message, data.uuid, data.track, data.accept, { typed: data.n });
  else void relay("maneuver", data);
}

/** Puts on the attacker what was turned back, or takes it back. */
function pressTurned(/** @type {HTMLButtonElement} */ { dataset }, /** @type {any} */ message) {
  const [at, track] = [Number(dataset.at), trackFrom(dataset.track)];
  if (dataset.sotsTurned === "undo") void undoTurned(message, at, track);
  else if (message.isOwner) void turnBack(message, at, track);
  else void relay("turned", { message: message.id, at, track });
}

/**
 * The buttons of a card, by what each is marked with; once: pressed once, for the card redraws when it is done.
 * @type {Record<string, {once?: boolean, press: (button: HTMLButtonElement, message: any) => unknown}>}
 */
const PRESSES = {
  sotsEase: { press: ({ dataset }, message) => ease(message, String(dataset.sotsEase)) },
  sotsGrudge: { press: ({ dataset }, message) => begrudge(message, String(dataset.sotsGrudge)) },
  sotsAlso: { once: true, press: ({ dataset }, message) => strikeAlso(message, String(dataset.sotsAlso), int(dataset.flat)) },
  sotsDodge: { press: rollDodge },
  sotsResist: { press: ({ dataset }, message) => resistManeuver(message, String(dataset.sotsResist), trackFrom(dataset.track)) },
  sotsManeuver: { once: true, press: choose },
  sotsUndo: { once: true, press: ({ dataset }, message) => undoApply(message, Number(dataset.at), trackFrom(dataset.sotsUndo)) },
  sotsTurned: { once: true, press: pressTurned },
  sotsApply: { once: true, press: ({ dataset }, message) => {
    const track = trackFrom(dataset.sotsApply);
    return dataset.plain ? applyPlain(message, String(dataset.uuid), track) : apply(message, String(dataset.uuid), track, dataset.ward);
  } },
};

/**
 * One listener for every card, wherever it is shown (the log, a popout, a
 * notification).
 * @param {HTMLButtonElement} button
 * @param {any} message
 */
function onClick(button, message) {
  if (button.dataset.sotsReload !== undefined) {
    const weapon = /** @type {any} */ (foundry.utils.fromUuidSync(button.dataset.sotsReload));
    if (weapon?.isOwner) void reload(weapon);
    return;
  }
  const { once, press } = Object.entries(PRESSES).find(([mark]) => mark in button.dataset)?.[1] ?? {};
  if (!message || !press) return;
  if (once) button.disabled = true;
  press(button, message);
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
 * What a hero's weapon and what is in effect add to a hit's damage, less for an ability with no rank.
 * @param {any} weapon
 * @param {number} rating
 * @param {any} actor
 * @param {string} ability the combat ability's key
 */
export const damageModifierOf = (weapon, rating, actor, ability) => int(weapon?.system.damage.modifier) + damageNow(actor, ability) - unratedLoss(actor, rating);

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
  message.updateSource({ [`flags.${MODULE_ID}.card`]: {
    kind: "attack", ability: key, name: String(ability.name), targets, rating,
    ...(weapon ? { weapon: weapon.id, ranges: [...weapon.system.ranges], modifier } : filled({ modifier })),
    tracks: attack.tracks ?? hitTracks(role),
    dodgeable: attack.any?.dodgeable ?? role.dodgeable,
    ...filled({ route }),
    ...chosen(attack),
  } });
}

/** @param {HTMLButtonElement} button */
function onFree(button) {
  const actor = actorOf(String(button.dataset.uuid));
  if (actor) void breakFree(actor, String(button.dataset.sotsFree));
}

/** A foe that stopped to talk stops talking once anyone attacks it. */
async function endTalks(/** @type {any} */ message) {
  const card = /** @type {Card|undefined} */ (message.getFlag(MODULE_ID, "card"));
  if (card?.kind !== "attack" || !game.users?.activeGM?.isSelf) return;
  for (const actor of new Set(card.targets.map((x) => actorOf(x.uuid)))) if (nowOf(actor).talks) await swap(actor, effectsOn(actor).filter((e) => e.system.changes.some((/** @type {any} */ c) => c.key === `${NOW}.talks`)).map((e) => e.getFlag(MODULE_ID, "effect")));
}

/**
 * By how much a user's own test for an actor of theirs beat its Difficulty, below 0 for a failure; null where it is no such test.
 * @param {any} test the test's message
 * @param {any} actor
 * @param {string} userId
 */
function testedBy(test, actor, userId) {
  const user = game.users?.get(userId);
  const base = test?.system?.difficulty?.base;
  if (!user || !answersFor(user, test) || !actor.testUserPermission(user, "OWNER") || typeof base !== "number") return null;
  return int(test.rolls?.[0]?.total) - base;
}

export function registerCards() {
  Hooks.on("createChatMessage", (/** @type {any} */ message) => {
    void endTalks(message);
  });
  // a Threshold an Investigative point raised was raised for one attack: this one met it
  Hooks.on("createChatMessage", (/** @type {any} */ message) => {
    const card = /** @type {Card|undefined} */ (message.getFlag(MODULE_ID, "card"));
    if (card?.kind !== "attack" || !game.users?.activeGM?.isSelf) return;
    for (const x of card.targets) for (const track of tracksOf(card)) void spendRaise(actorOf(x.uuid), THRESHOLD[track]);
  });
  Hooks.on("createChatMessage", (/** @type {any} */ message, /** @type {any} */ _options, /** @type {string} */ userId) => {
    if (userId === game.user?.id) void settled(message).then(() => damageOnHit(message, userId));
  });
  Hooks.on("updateChatMessage", (/** @type {any} */ message, /** @type {any} */ changes, /** @type {any} */ _options, /** @type {string} */ userId) => {
    if (changes.rolls && !settling(message.id)) void damageOnHit(message, userId);
  });
  // a dodge that succeeded marks the attack card; through the GM when the card is not the dodger's
  onFollowed("dodge", ({ card, at }, { passed, message: test }) => {
    const message = game.messages?.get(card);
    if (!passed) return undefined;
    if (message?.isOwner) return markDodged(message, at);
    return relay("dodge", { message: card, at, test: test.id });
  });
  onFollowed("maneuver", ({ card, uuid, track }, { passed, message: test }) => {
    const message = game.messages?.get(card);
    if (message?.isOwner) return chooseManeuver(message, uuid, track, !passed, { tested: true });
    return relay("resisted", { message: card, uuid, track, test: test?.id });
  });
  onRelay("dodge", (/** @type {any} */ data, /** @type {string} */ userId) => {
    const message = /** @type {any} */ (game.messages?.get(String(data?.message)));
    const test = /** @type {any} */ (game.messages?.get(String(data?.test)));
    const actor = actorOf(/** @type {Card|undefined} */ (message?.getFlag(MODULE_ID, "card"))?.targets[Number(data.at)]?.uuid ?? "");
    // the GM checks the test was the defender's own, and that it reached the Difficulty it was rolled against
    const by = actor ? testedBy(test, actor, userId) : null;
    return by !== null && by >= 0 ? markDodged(message, Number(data.at)) : undefined;
  });
  // a defender's choice on a card they cannot write: the GM checks the defender is theirs
  onRelay("maneuver", (/** @type {any} */ data, /** @type {string} */ userId) => {
    const message = game.messages?.get(String(data?.message));
    const user = game.users?.get(userId);
    const actor = actorOf(String(data?.uuid));
    if (!message || !user || !actor || !(user.isGM || actor.testUserPermission(user, "OWNER"))) return undefined;
    return chooseManeuver(message, String(data.uuid), trackFrom(data.track), Boolean(data.accept), typeof data.n === "number" ? { typed: data.n } : {});
  });
  // what a defender's own test came to
  onRelay("resisted", (/** @type {any} */ data, /** @type {string} */ userId) => {
    const message = game.messages?.get(String(data?.message));
    const test = /** @type {any} */ (game.messages?.get(String(data?.test)));
    const actor = actorOf(String(data?.uuid));
    const by = optionOn("maneuverTest") && actor ? testedBy(test, actor, userId) : null;
    if (!message || by === null) return undefined;
    if (/** @type {any} */ (foundry.utils.fromUuidSync(String(test.system.abilityUuid)))?.parent !== actor) return undefined;
    return chooseManeuver(message, String(data.uuid), trackFrom(data.track), by < 0, { tested: true });
  });
  onRelay("ease", (/** @type {any} */ data, /** @type {string} */ userId) => {
    const message = game.messages?.get(String(data?.message));
    const user = game.users?.get(userId);
    if (message && user && actorOf(String(data?.uuid))?.testUserPermission(user, "OWNER")) return softened(message, String(data.uuid));

    return undefined;
  });
  // a player's damage on a target they do not own: the GM checks the card is theirs
  onRelay("turned", (/** @type {any} */ data, /** @type {string} */ userId) => {
    const message = game.messages?.get(String(data.message));
    const user = game.users?.get(userId);
    const attacker = message && foundry.documents.ChatMessage.getSpeakerActor(/** @type {any} */ (message).speaker);
    if (!message || !user || !(user.isGM || attacker?.testUserPermission(user, "OWNER"))) return undefined;
    return turnBack(message, int(data.at), trackFrom(data.track));
  });
  onRelay("apply", (/** @type {any} */ data, /** @type {string} */ userId) => {
    const message = game.messages?.get(String(data?.message));
    const user = game.users?.get(userId);
    const target = actorOf(String(data?.uuid));
    // the card's roller, or the target's owner
    if (!message || !user || !(user.isGM || message.author?.id === userId || target?.testUserPermission(user, "OWNER"))) return undefined;
    return write(message, String(data.uuid), trackFrom(data.track), String(data.ward ?? ""));
  });
  Hooks.on("preCreateChatMessage", (/** @type {any} */ message) => {
    stampTest(message);
    stampThresholds(message);
  });
  onCard(render);
  onPress("[data-sots-reload], [data-sots-also], [data-sots-ease], [data-sots-grudge], [data-sots-dodge], [data-sots-resist], [data-sots-maneuver], [data-sots-undo], [data-sots-turned], [data-sots-apply]", onClick);
  onPress("[data-sots-free]", onFree);
  // what refusing a maneuver costs, typed over or with Armor or Grit left out: its button says so
  document.addEventListener("input", (event) => {
    const box = /** @type {HTMLInputElement} */ (event.target);
    const typed = "sotsSoaked" in box.dataset ? /** @type {HTMLInputElement|null} */ (box.closest(".sots-card-target")?.querySelector("[data-sots-takes]") ?? null) : null;
    if (typed) typed.value = String(box.checked ? box.dataset.sotsSoaked : box.dataset.full);
    const input = typed ?? box;
    const button = "sotsTakes" in input.dataset ? /** @type {HTMLElement|null} */ (input.parentElement?.querySelector("[data-sots-maneuver=take]") ?? null) : null;
    if (button) button.textContent = t("Take", { n: int(input.value), track: t(String(button.dataset.track)) });
  });
  registerBest();
}

/** What a track is called on a card. */
export const trackName = (/** @type {string} */ track) => String(game.i18n?.localize(`SOTS-EXTRAS.Card.${track}`));
