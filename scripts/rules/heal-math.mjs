/**
 * How much a healing spend restores. Pure, so the unit tests check it.
 */

/** @typedef {{points: number, self: boolean, talent: boolean, band: number, at?: number}} Spend */

/**
 * @param {Spend} spend points spent, whether the healer heals themself, whether they hold the healing Talent, the band that counts for the patient's track, and the number it stands at
 * @param {Partial<Record<string, number>>} rules the rules values
 * @returns {{n: number, points: number, each: number, divisor: number, full: number}} what the patient's track regains, 0 while the values are unset, and how it comes to that; full: how many of the points came once the track was back at 0, which nothing divides
 */
export function healWorking({ points, self, talent, band, at = 0 }, rules) {
  const other = rules.healOther;
  const own = rules.healSelf;
  if (typeof other !== "number" || typeof own !== "number") return { n: 0, points: 0, each: 0, divisor: 1, full: 0 };
  // the Talent heals the healer as well as anyone else
  const each = self && !talent ? own : other;
  const spent = Math.max(0, Math.trunc(points));
  // from the second band down healing works at a fraction (rounded down: an inference), until the track is back at 0
  const divisor = band >= 2 && typeof rules.healDivisor === "number" && rules.healDivisor > 1 ? rules.healDivisor : 1;
  const slow = divisor > 1 && each > 0 ? Math.min(spent, Math.ceil((Math.max(0, -at) * divisor) / each)) : 0;
  const full = divisor > 1 ? spent - slow : 0;
  return { n: Math.floor((slow * each) / divisor) + (spent - slow) * each, points: spent, each, divisor, full };
}
