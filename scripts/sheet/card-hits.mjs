/**
 * What a card's hit comes to by the rules as they stand: whom it hit and how
 * hard, what is left of it after Armor or Grit, and who may answer it. It
 * writes nothing and draws nothing.
 */
import { rulesValues } from "../rules/rules.mjs";
import { roleOf } from "./abilities.mjs";
import { MODULE_ID } from "./pack.mjs";
import { int } from "../numbers.mjs";
import { wornFor } from "../rules/worn.mjs";
import { lacksTrack } from "./layout.mjs";
import { THRESHOLD, attackOutcome, damageTaken, hits } from "./damage-math.mjs";
import { attackTotal, cardOf, targetsNow, tracksOf } from "./card-store.mjs";
import { steppedRules } from "../rules/power-math.mjs";
import { actorOf } from "./tracks.mjs";
import { damageNow, halvedNow, statNow, turnsNow, untouchedNow } from "../rules/round-boost.mjs";
import { reachOf, soakAgainst, thresholdAgainst, thrownTo } from "../rules/field.mjs";
import { nowOf } from "../rules/effects.mjs";
import { frailtyOf } from "../rules/frailty.mjs";
import { guarded } from "../rules/options.mjs";
import { alsoNear } from "../rules/teamwork.mjs";
import { enemyFields } from "./enemy-point.mjs";
import { unratedLoss } from "../rules/unrated.mjs";
import { seesFoe } from "../rules/sees.mjs";

/** @typedef {import("./card-store.mjs").Card} Card */
/** @typedef {import("./card-store.mjs").Spot} Spot */
/** @typedef {import("./tracks.mjs").Track} Track */

/**
 * The Athletics ability a hero may dodge a Warfare attack with: rated at the
 * rules' Talent rank or higher.
 * @param {any} actor
 */
export function dodger(actor) {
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
export const dodgeAt = (actor, total) => total + (wornFor(actor, "meets").length ? 0 : 1);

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
export function thresholdOf(card, actor, track) {
  const at = card.targets.findIndex((x) => actorOf(x.uuid) === actor);
  const kept = card.thresholds?.[at]?.[track];
  return typeof kept === "number" ? kept : statNow(actor, THRESHOLD[track], { ability: card.ability });
}

/** What an attack card says of its reach, for the distance to be judged by. */
export const shotOf = (/** @type {Card} */ card) => ({ ability: card.ability, reach: card.ranges?.length ? card.ranges : reachOf(card.ability), most: thrownTo(card.route?.tags) });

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

/** What is left of a hit something takes only half of; all of it while the rules hold no number to divide by. */
const halved = (/** @type {number} */ n) => Math.floor(n / Math.max(1, int(rulesValues().halfDivisor)));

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
export function takenBy(spot, total, by = "") {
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
export const turnedBack = (card, actor, track, soak, total) => (card.kind === "attack" && turnsNow(actor, track) ? Math.max(0, Math.min(soak, total)) : 0);

/**
 * Whether someone else may still take a Health hit or a Maneuver for one of a card's targets: nothing of it has landed.
 * @param {any} message
 * @param {number} at the target's place on the card
 */
export function mayStandIn(message, at) {
  const card = cardOf(message);
  return card?.kind === "attack" && tracksOf(card).includes("health") && hitTargets(message, card).includes(card.targets[at]) && !card.choices?.[at] && Object.keys(card.applied ?? {}).every((key) => !key.startsWith(`${at}-`));
}

/**
 * What a target of a maneuver takes if it refuses the effect, before its Armor or Grit.
 * @param {any} message
 * @param {Card} card
 * @param {number} at
 */
export const refused = (message, card, at) => Math.max(0, attackTotal(message, card) + int(card.raised) - int(rulesValues().maneuverLoss) - int(card.eased?.[at]) * int(rulesValues().maneuverEase) - int(card.grudge?.[at]) - int(card.guard?.[at]));

/**
 * What its Armor or Grit takes off that: most effects let it, and the card has a tick to leave it out (core p. 72).
 * @param {Card} card
 * @param {any} actor
 * @param {"health"|"morale"} track
 */
export const refusedSoak = (card, actor, track) => soakAgainst(actor, track, card.route?.tags ?? [], card.ability);

/**
 * The foes this attack may still strike besides, with its own sender's client asking.
 * @param {any} message
 * @param {Card} card
 */
export function moreFoes(message, card) {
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
 * The points a maneuver's target may spend to soften it.
 * @param {any} actor
 * @returns {any[]}
 */
export const easers = (actor) => (int(rulesValues().maneuverEase) > 0 && actor?.type === "pc" ? actor.items.filter((/** @type {any} */ i) => i.type === "investigativeAbility" && int(i.system.pool) > 0) : []);

/** The hero who made a maneuver, while the GM may spend a point of an Enemy's of theirs against it (core p. 210). */
export const grudged = (/** @type {any} */ message) => {
  const hero = foundry.documents.ChatMessage.getSpeakerActor(message.speaker);
  return enemyFields(hero, ["ease"]) ? hero : null;
};

/**
 * The Difficulty a Maneuver is resisted at: what its roller added to it, less what the target's token takes off.
 * @param {any} message
 * @param {Card} card
 * @param {number} at the target's place on the card
 */
export const resistedAt = (message, card, at) => attackTotal(message, card) + int(card.raised) - int(card.grudge?.[at]) - int(card.guard?.[at]);

/**
 * How many dice a critical adds: as many as every target hit was hit that hard.
 * @param {any} message
 * @param {Card} card
 */
export const critOf = (message, card) => Math.min(...hitTargets(message, card).map((x) => Math.max(...tracksOf(card).map((track) => outcome(message, card, actorOf(x.uuid), track).crit))));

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

/** How far an attack that missed fell short of the nearest target; 0 where this user may not see a Threshold it met. */
export function missedBy(/** @type {any} */ message, /** @type {Card} */ card) {
  const met = card.targets.map((x) => actorOf(x.uuid)).filter(Boolean).flatMap((actor) => tracksOf(card).filter((track) => !lacksTrack(actor, track)).map((track) => ({ sees: seesFoe(actor, "threshold"), n: thresholdOf(card, actor, track) - attackTotal(message, card) })));
  return met.length && met.every((x) => x.sees) ? Math.max(0, Math.min(...met.map((x) => x.n))) : 0;
}

/**
 * What a hero's weapon and what is in effect add to a hit's damage, less for an ability with no rank.
 * @param {any} weapon
 * @param {number} rating
 * @param {any} actor
 * @param {string} ability the combat ability's key
 */
export const damageModifierOf = (weapon, rating, actor, ability) => int(weapon?.system.damage.modifier) + damageNow(actor, ability) - unratedLoss(actor, rating);

/** What a ward leaves of a hit that already went through Armor or Grit. */
export const warded = (/** @type {number} */ n) => Math.floor(n / Math.max(1, int(rulesValues().wardDivisor)));
