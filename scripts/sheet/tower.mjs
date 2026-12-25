/** The Refresh tokens as a pile, one token for each: on every screen and on the Party sheet (templates/tower.hbs). */

/** How far each token stands above the one under it, in pixels, up to so many; more stand closer, in the same room. */
const LIFT = 5;
const LOOSE = 20;

/**
 * A pile with a token for each there, the count on the top one; an empty one shows where they go.
 * @param {number} n
 * @param {{label?: string, says?: string, held?: boolean}} [as]
 */
export function tower(n, as = {}) {
  const lift = LIFT * Math.min(1, LOOSE / Math.max(1, n));
  return { ...as, count: n, rise: Math.max(0, n - 1) * lift, coins: Array.from({ length: Math.max(1, n) }, (_, i) => ({ at: i * lift, top: i === Math.max(1, n) - 1, none: !n })) };
}
