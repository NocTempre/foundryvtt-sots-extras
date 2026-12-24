/** What a track holds while some of its ranks are worn off. Pure, so the unit tests check it. */

/** @typedef {{rating: number, pool: number, ranks: number, points: number}} Track ranks: those taken off its rating; points: those that went from its pool with them */

/**
 * A track with so many ranks worn off, from however many there were: its pool
 * is never over its rating, and what that cost comes back with the ranks.
 * @param {Track} now
 * @param {number} spent
 * @returns {Track|null} null where nothing changes
 */
export function worn({ rating, pool, ranks, points }, spent) {
  const whole = rating + ranks;
  const off = Math.max(0, Math.min(whole, spent));
  if (off === ranks) return null;
  const most = whole - off;
  const lost = off > ranks ? points + Math.max(0, pool - most) : Math.min(points, off);
  const next = off > ranks ? Math.min(pool, most) : Math.max(pool, Math.min(most, pool + points - lost));
  return { rating: most, pool: next, ranks: off, points: lost };
}
