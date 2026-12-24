/**
 * The arithmetic of Refresh tokens: what a pool of them holds after an award,
 * an award taken back, or the end of a chase, and what one take adds to the
 * take before it.
 */
import { whole } from "../numbers.mjs";

/** @typedef {{value: number, held: number}} Holds value: ready to take; held: earned in a chase, and waiting for its end */
/** @typedef {import("./undo.mjs").Change} Change */

/** @param {any} pool */
const holds = (pool) => ({ value: whole(pool?.value), held: whole(pool?.held) });

/**
 * A pool with tokens put on it.
 * @param {any} pool
 * @param {number} n
 * @param {boolean} [wait] in a chase: kept apart until it is over
 * @returns {Holds}
 */
export function given(pool, n, wait = false) {
  const { value, held } = holds(pool);
  return wait ? { value, held: held + whole(n) } : { value: value + whole(n), held };
}

/**
 * A pool with an award taken back, as far as it is still there: one earned in a
 * chase leaves what is held first.
 * @param {any} pool
 * @param {number} n
 * @param {boolean} [wait] whether it was earned in a chase
 * @returns {Holds}
 */
export function takenBack(pool, n, wait = false) {
  const { value, held } = holds(pool);
  const first = wait ? Math.min(held, whole(n)) : 0;
  return { value: Math.max(0, value - (whole(n) - first)), held: held - first };
}

/**
 * A pool once what was held may be used.
 * @param {any} pool
 * @returns {Holds}
 */
export function released(pool) {
  const { value, held } = holds(pool);
  return { value: value + held, held: 0 };
}

/**
 * What tokens give an ability: each restores the rate, none past the rating, and the last is spent whole.
 * @param {{pool: number, rating: number}} ability
 * @param {number} n the most tokens
 * @param {unknown} rate the rules' points a token
 * @returns {{take: number, points: number}}
 */
export function refilled({ pool, rating }, n, rate) {
  const room = Math.max(0, whole(rating) - whole(pool));
  const take = typeof rate === "number" && rate >= 1 ? Math.min(whole(n), Math.ceil(room / rate)) : 0;
  return { take, points: Math.min(room, take * Number(rate ?? 0)) };
}

/**
 * Two lots of changes as one, so one Undo takes back both: a number counts what each added, whatever else changed it between.
 * @param {Change[]} before
 * @param {Change[]} after
 * @returns {Change[]}
 */
export function joined(before, after) {
  const all = before.map((c) => ({ ...c }));
  for (const c of after) {
    const same = all.find((x) => x.uuid === c.uuid && x.path === c.path);
    if (!same) all.push({ ...c });
    else same.now = typeof same.now === "number" && typeof c.now === "number" ? same.now + c.now - Number(c.was ?? 0) : c.now;
  }
  return all;
}
