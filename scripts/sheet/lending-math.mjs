/**
 * What a pool stands at once its own share of a spend is taken, or put back.
 * @param {number} pool
 * @param {number} by what the system took, below 0, or put back
 * @param {{lent: number, strains: boolean}} how lent: how much of it was never the pool's; strains: whether it may go below 0
 */
export function afterPaying(pool, by, { lent, strains }) {
  const own = Math.max(0, Math.abs(by) - lent);
  if (by > 0) return pool + own;
  return strains ? pool - own : Math.max(Math.min(0, pool), pool - own);
}
