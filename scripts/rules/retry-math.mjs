/** Trying a failed test again, as sums. Pure, so the unit tests check it without Foundry. */

const int = (/** @type {unknown} */ v) => Math.trunc(Number(v) || 0);

/**
 * The fewest points a failed test may be tried again with: more than the try
 * before it spent. 0 for a test that passed, or that the pool cannot pay.
 * @param {{total: number, difficulty: number, spent: number, pool: number}} test
 */
export function leastToRetry({ total, difficulty, spent, pool }) {
  const least = Math.max(0, int(spent)) + 1;
  return int(total) < int(difficulty) && int(pool) >= least ? least : 0;
}
