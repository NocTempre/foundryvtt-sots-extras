/**
 * What a fall, a fire or a lack of air does, from the GM's own figures. Pure,
 * so the unit tests check it without Foundry.
 */
import { int } from "../numbers.mjs";
import { textOf } from "../text.mjs";

/** @typedef {{kind?: unknown, name?: unknown, each?: unknown, modifier?: unknown, least?: unknown, step?: unknown, track?: unknown, armor?: unknown}} Hazard a row of the hazards table */
/** @typedef {{round: number, fails: number, tested: number, dazed?: number}} Air rounds without air (below 1 with breath still held), tests failed, the last round tested, and what being Dazed adds where the GM said */

/** A hazard's name, after what it is part of. */
export const hazardName = (/** @type {Hazard} */ row) => [row.kind, row.name].map((x) => textOf(x).trim()).filter(Boolean).join(": ");

/** The track a hazard hurts: Morale where its row says so, else Health. */
export const hazardTrack = (/** @type {Hazard|null|undefined} */ row) => (/^morale$/iu.test(textOf(row?.track).trim()) ? "morale" : "health");

/**
 * A hazard's damage: so much for each story or the like, or a die with its
 * Damage Modifier. Empty where nothing is left of it.
 * @param {Hazard} row
 * @param {number} times how many stories, or the like
 * @param {number} change more or less than that, as the GM sees it
 * @returns {string}
 */
export function hazardFormula(row, times, change) {
  if (int(row.each) > 0) {
    const n = int(row.each) * Math.max(1, times) + change;
    return n > 0 ? String(n) : "";
  }
  if (typeof row.modifier !== "number") return "";
  const mod = row.modifier + change;
  const roll = mod ? `1d6 ${mod < 0 ? "-" : "+"} ${Math.abs(mod)}` : "1d6";
  const least = int(row.least);
  return least > 1 + mod ? `max(${roll}, ${least})` : roll;
}

/**
 * A Health test's Difficulty in a round without air.
 * @param {Record<string, any>} rules
 * @param {Air} air
 * @param {boolean} active whether the hero struggles, fights or swims
 */
export const airDifficulty = (rules, air, active) => int(rules.airTest) + int(rules.airRise) * Math.max(0, air.round - 1) + (active ? int(rules.airActive) : 0) + (air.fails ? int(air.dazed ?? rules.airDazed) : 0);
