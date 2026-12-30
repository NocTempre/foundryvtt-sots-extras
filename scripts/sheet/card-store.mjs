/**
 * What a chat card with targets keeps, and the one place that reads and writes
 * it: the flag `card` on its message. What a hit comes to by the rules is in
 * card-hits.mjs, how a card looks in card-draw.mjs, what a press does in
 * card-acts.mjs.
 */
import { MODULE_ID } from "./pack.mjs";
import { int } from "../numbers.mjs";
import { defaultRole } from "./abilities.mjs";

/** @typedef {{kind: "attack"|"damage", net?: boolean, ability: string, raised?: number, grudge?: Record<number, number>, name?: string, modifier?: number, fixed?: number, dice?: string, spent?: number, targets: {uuid: string, name: string}[], missed?: {id: string, dice: number, by: string}[][], applied?: Record<string, number>, bonus?: number, penalty?: number, rating?: number, maneuver?: string, puts?: import("../rules/effects.mjs").Ready, choices?: Record<string, {accept: boolean, n: number, tested?: boolean}>, dodged?: Record<string, boolean>, extra?: any, tracks?: ("health"|"morale")[], dodgeable?: boolean, damage?: import("./damage-roll.mjs").Damage, own?: Record<string, import("./damage-roll.mjs").Damage>, aid?: Record<string, {n: number, dice: number, by: string}>, help?: {id: string, name: string}|null, helped?: {dice: number, foe: string}, eased?: Record<string, number>, route?: import("./layout.mjs").Route, drained?: Record<string, {name: string, n: number}[]>, undo?: Record<string, {changes?: import("../rules/undo.mjs").Change[], ward?: string}>, moved?: Partial<Record<"health"|"morale", number>>, thresholds?: {health: number, morale: number}[], why?: {health: string, morale: string}[], ranges?: number[], penaltyWhy?: string, weapon?: string, sphere?: string, lent?: number, surge?: number, fury?: number, kept?: import("../rules/powers.mjs").Kept, guard?: Record<string, number>, powers?: Record<string, import("../rules/powers.mjs").Did>, stood?: Record<string, {name: string}|null>, back?: Record<string, number>, turned?: Record<string, {n: number, rest: number, changes?: import("../rules/undo.mjs").Change[]}>}} Card back: what a target's Armor or Grit turned back of an applied hit; turned: what of that is on the attacker, and what their track lost; undo: what an applied hit changed, none on a card of an earlier version, and the ward it drew on; stood: whom a target took the place of; surge: what a weapon added to the attack; fury: the Morale a berserk hit cost; lent: Sorcery points an item lent; guard: what a target's token takes off a Maneuver */
/** @typedef {import("./tracks.mjs").Track} Track */
/** @typedef {{message: any, card: Card, at: number, actor: any, track: Track}} Spot one target of a card, on one track; at: its place on the card */

/** Where it stands on its message, for a change to one part of it. */
export const CARD = `flags.${MODULE_ID}.card`;

/** What a message keeps; undefined for one that is no such card. */
export const cardOf = (/** @type {any} */ message) => /** @type {Card|undefined} */ (message?.getFlag(MODULE_ID, "card"));

/** Changes these parts of it and leaves the others. */
export const noteCard = (/** @type {any} */ message, /** @type {Partial<Card>} */ parts) => message.setFlag(MODULE_ID, "card", parts);

/** What an ally's help adds to what a target takes, as the card holds it. */
export const aidOf = (/** @type {Card} */ card, /** @type {number|string} */ at) => (card.aid && String(at) in card.aid ? card.aid[String(at)].n : 0);

/** @typedef {{bonus: number, penalty: number, rating: number, maneuver: string, puts?: Card["puts"], raised?: number, help?: {id: string, name: string}|null, extra?: any, weapon?: string, penaltyWhy?: string, tracks?: ("health"|"morale")[], modifier?: number, sphere?: string, lent?: number, any?: {dice?: string, dodgeable: boolean}, ready?: boolean, moved?: Partial<Record<"health"|"morale", number>>}} Attack tracks, modifier and sphere: what an item's Sphere hurts, adds and is called; lent: the Sorcery points an item lent; ready: the drawbacks of no ranks are set aside */

/** @type {Map<string, Attack>} what the test dialog chose for the attack it is about to roll, by ability uuid */
export const pending = new Map();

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

export const appliedKey = (/** @type {number} */ at, /** @type {string} */ track) => `${at}-${track}`;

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
export const dodgeableOf = (card) => card.dodgeable ?? defaultRole(card.ability).dodgeable;

/**
 * The damage a card deals one target before Armor or Grit: an attack's rolled
 * hit, or the extra foe's own, with an ally's help; or a damage card's roll.
 * @param {any} message
 * @param {Card} card
 * @param {number} at the target's place on the card
 */
export const cardTotal = (message, card, at) => (card.kind === "attack" ? int((card.own?.[at] ?? card.damage)?.total) + int(aidOf(card, at)) : int(message.rolls?.[0]?.total));
