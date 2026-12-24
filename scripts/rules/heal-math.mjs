/**
 * How much a healing spend restores. Pure, so the unit tests check it.
 */

/** @typedef {{points: number, self: boolean, talent: boolean, band: number}} Spend */

/**
 * @param {Spend} spend points spent, whether the healer heals themself, whether they hold the healing Talent, and the band the patient's track sits in
 * @param {Record<string, number>} rules the rules values
 * @returns {{n: number, points: number, each: number, divisor: number}} what the patient's track regains, 0 while the values are unset, and how it comes to that
 */
export function healWorking({ points, self, talent, band }, rules) {
  const other = rules.healOther;
  const own = rules.healSelf;
  if (typeof other !== "number" || typeof own !== "number") return { n: 0, points: 0, each: 0, divisor: 1 };
  // the Talent heals the healer as well as anyone else
  const each = self && !talent ? own : other;
  const spent = Math.max(0, Math.trunc(points));
  // in the second band healing works at a fraction (rounded down: an inference)
  const divisor = band === 2 && typeof rules.healDivisor === "number" && rules.healDivisor > 1 ? rules.healDivisor : 1;
  return { n: Math.floor((spent * each) / divisor), points: spent, each, divisor };
}

/** What the patient's track regains, alone. */
export const healAmount = (/** @type {Spend} */ spend, /** @type {Record<string, number>} */ rules) => healWorking(spend, rules).n;
