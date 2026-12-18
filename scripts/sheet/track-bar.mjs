/**
 * A Health or Morale track drawn as a bar, as pure math: where its bands sit
 * along it and how far its value reaches, each as a share of the bar from its
 * left end. The bar runs from the lowest value the track can show up to the
 * hero's rating.
 */

/** @typedef {{band: number, from: number, to: number}} Segment shares of the bar, 0 to 1 */

/**
 * @param {number} value the track's current value
 * @param {number} rating the track's maximum
 * @param {number} floor the lowest value the track can show
 * @param {{hurt: number, wounded: number, out: number}|null} edges band edges as magnitudes below 0, null while unset
 * @returns {{segments: Segment[], fill: number, zero: number}} the bands left to right, the value's reach and where 0 sits
 */
export function trackBar(value, rating, floor, edges) {
  const lo = Math.min(floor, value, 0);
  const hi = Math.max(rating, value, 0);
  // each value is one step of the bar; a step's share runs to its right edge
  const at = (/** @type {number} */ n) => (Math.min(hi + 1, Math.max(lo, n)) - lo) / (hi - lo + 1);
  // each band's lowest and highest value, as the bands math reads them
  const ranges = edges
    ? [[-edges.hurt + 1, hi, 0], [-edges.wounded + 1, -edges.hurt, 1], [-edges.out, -edges.wounded, 2], [lo, -edges.out - 1, 3]]
    : [[0, hi, 0], [lo, -1, 3]];
  /** @type {Segment[]} */
  const segments = ranges
    .map(([low, high, band]) => ({ band, from: at(low), to: at(high + 1) }))
    .filter((x) => x.to > x.from)
    .reverse();
  return { segments, fill: at(value + 1), zero: at(0) };
}
