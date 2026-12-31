/** What an import added to a world's settings, put into a world that has changed since. Pure, so the unit tests check it without Foundry. */
import { isDeepStrictEqual as same } from "node:util";

const isObject = (/** @type {unknown} */ v) => v !== null && typeof v === "object" && !Array.isArray(v);

/**
 * A setting as it would be, had the import come now: what it changed is
 * changed, and whatever else is in it by now stays.
 * @param {any} now
 * @param {any} was before the import
 * @param {any} then after it
 * @returns {any}
 */
export function cameIn(now, was, then) {
  if (same(was, then) || same(now, then)) return now;
  if (same(now, was)) return then;
  if ([now, was, then].every(isObject)) {
    const keys = [...new Set([...Object.keys(now), ...Object.keys(then)])];
    // one it took away goes, unless someone wrote in it since
    return Object.fromEntries(keys.filter((k) => k in then || !same(now[k], was[k])).map((k) => [k, k in then ? cameIn(now[k], was[k], then[k]) : now[k]]));
  }
  if ([now, was, then].every(Array.isArray)) {
    const has = (/** @type {any[]} */ list, /** @type {any} */ x) => list.some((y) => same(x, y));
    return [...now.filter((/** @type {any} */ x) => has(then, x) || !has(was, x)), ...then.filter((/** @type {any} */ x) => !has(was, x) && !has(now, x))];
  }
  return then;
}
