/**
 * How much a healing spend restores. Pure, so the unit tests check it.
 */

/**
 * @param {{points: number, self: boolean, talent: boolean, band: number}} spend points spent, whether the healer heals themself, whether they hold the healing Talent, and the band the patient's track sits in
 * @param {Record<string, number>} rules the rules values
 * @returns {number} what the patient's track regains; 0 while the values are unset
 */
export function healAmount({ points, self, talent, band }, rules) {
  const other = rules.healOther;
  const own = rules.healSelf;
  if (typeof other !== "number" || typeof own !== "number") return 0;
  // the Talent heals the healer as well as anyone else
  const each = self && !talent ? own : other;
  const n = Math.max(0, Math.trunc(points)) * each;
  // in the second band healing works at a fraction (rounded down: an inference)
  const divisor = rules.healDivisor;
  return band === 2 && typeof divisor === "number" && divisor > 1 ? Math.floor(n / divisor) : n;
}
