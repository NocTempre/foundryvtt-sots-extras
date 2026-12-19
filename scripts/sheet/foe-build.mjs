/**
 * Building a foe by the book's own procedure: the danger level the GM picks,
 * what the book says of it, and the single figures it gives that this foe does
 * not have yet, each for the GM to take or leave. Everything comes from the
 * rules table; with no levels in it there is nothing to build from. Pure, so
 * the unit tests check it without Foundry.
 */
import { TRACKS } from "./layout.mjs";

/** @typedef {{name: string, tracks?: number|null, bonus?: number|null, defenses?: string, attack?: string, specials?: string}} Level a row of the danger levels table */
/** @typedef {{what: "track"|"threshold"|"bonus", key: string, name: string, n: number}} Figure key: the track's, or the attack item's id */

/**
 * The Threshold a track of this many points has, or null while the rules values do not say.
 * @param {number} max
 * @param {Record<string, any>} rules
 * @returns {number|null}
 */
export function thresholdFor(max, { thresholdRank, thresholdHigh, thresholdLow }) {
  if ([thresholdRank, thresholdHigh, thresholdLow].some((n) => typeof n !== "number")) return null;
  return max >= thresholdRank ? thresholdHigh : thresholdLow;
}

/**
 * The figures the book gives that this foe differs from.
 * @param {Level|undefined} level
 * @param {{tracks: {key: string, none: boolean, max: number, threshold: number}[], attacks: {id: string, name: string, bonus: number}[]}} foe
 * @param {Record<string, any>} rules
 * @returns {Figure[]}
 */
export function figuresFor(level, foe, rules) {
  /** @type {Figure[]} */
  const out = [];
  for (const { key, none, max, threshold } of foe.tracks) {
    if (none) continue;
    const name = TRACKS.find((x) => x.key === key)?.name ?? key;
    // the level's own number for a track still empty; one the GM has set stands
    const n = max || level?.tracks || 0;
    if (!max && n) out.push({ what: "track", key, name, n });
    const at = n ? thresholdFor(n, rules) : null;
    if (at !== null && at !== threshold) out.push({ what: "threshold", key, name, n: at });
  }
  if (typeof level?.bonus === "number") for (const a of foe.attacks) if (a.bonus !== level.bonus) out.push({ what: "bonus", key: a.id, name: a.name, n: level.bonus });
  return out;
}
