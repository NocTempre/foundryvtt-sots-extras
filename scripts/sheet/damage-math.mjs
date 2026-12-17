/**
 * Damage as the core rules give it (p. 75): Armor reduces damage to Health,
 * Grit damage to Morale, never below 0. Warfare hurts Health, Sway Morale,
 * and Sorcery either, as its caster chose. An attack hits when it reaches the
 * target's Threshold for the track it hurts. Pure math, so it is unit tested.
 */

import { GENERAL, keyOf } from "./layout.mjs";

/** @typedef {"health"|"morale"} Track */

/** The tracks an attack of this ability can hurt, by the ability's key, as the sheet layout marks them. */
export const TRACKS_FOR = /** @type {Record<string, Track[]>} */ (Object.fromEntries(GENERAL.filter((g) => "hurts" in g).map((g) => [keyOf(g.name), /** @type {any} */ (g).hurts])));

/** The stat that reduces damage to each track, and the Threshold an attack on it must reach. */
export const SOAK = /** @type {Record<Track, string>} */ ({ health: "armor", morale: "grit" });
export const THRESHOLD = /** @type {Record<Track, string>} */ ({ health: "hitThreshold", morale: "moraleThreshold" });

/**
 * @param {number} total the damage rolled
 * @param {number} soak the target's Armor or Grit
 */
export const damageTaken = (total, soak) => Math.max(0, Math.trunc(total) - Math.max(0, Math.trunc(soak) || 0));

/**
 * @param {number} total the attack roll
 * @param {number} threshold the target's Threshold
 */
export const hits = (total, threshold) => total >= threshold;

/**
 * What an attack did to one target, beyond hitting: a critical when it beat
 * the Threshold by the rules' margin, and the extra foes nearby it may also
 * hit when the attacker's rating is high enough. A rule left unset adds
 * nothing.
 * @param {number} total the attack roll, with any bonus
 * @param {number} threshold the target's Threshold
 * @param {number} rating the attacker's rating in the attack ability
 * @param {{critMargin?: number, cleaveRank?: number, cleaveStep?: number}} rules
 */
export function attackOutcome(total, threshold, rating, rules) {
  const margin = total - threshold;
  const hit = margin >= 0;
  const crit = hit && rules.critMargin !== undefined && margin >= rules.critMargin;
  const extra = hit && rules.cleaveRank !== undefined && rules.cleaveStep && rating >= rules.cleaveRank ? Math.floor(margin / rules.cleaveStep) : 0;
  return { hit, crit, extra };
}

/**
 * A hit's damage roll: one die whose lowest result is the points spent on the
 * attack (at most the die's size), an extra die on a critical, and the dice
 * Investigative spends add, then the modifier.
 * @param {{spent: number, crit: boolean, extraDice: number, modifier: number}} parts
 */
export function damageFormula({ spent, crit, extraDice, modifier }) {
  const floor = Math.min(6, Math.max(0, Math.trunc(spent)));
  const more = (crit ? 1 : 0) + Math.max(0, Math.trunc(extraDice));
  const terms = [floor > 1 ? `1d6min${floor}` : "1d6"];
  if (more) terms.push(`${more}d6`);
  const mod = Math.trunc(modifier);
  return terms.join(" + ") + (mod > 0 ? ` + ${mod}` : mod < 0 ? ` - ${-mod}` : "");
}
