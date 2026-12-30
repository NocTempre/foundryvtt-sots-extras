/**
 * What becomes of a number of points with a least and a most: a track's or a
 * pool's. Pure, so the unit tests check it without Foundry.
 */

/** @typedef {{value: number, min: number, max: number}} Level max: a hero's rating, a foe's or a pool's most */
/** @typedef {{lose: number}|{gain: number}|{set: number}} Move */

/**
 * The value a move leaves. A loss stops at the least and a gain at the most; one that already stands past either stays.
 * A number set by hand may be more than the most.
 * @param {Level} level
 * @param {Move} move
 */
export function after({ value, min, max }, move) {
  if ("lose" in move) return Math.max(Math.min(min, value), value - Math.max(0, move.lose));
  if ("gain" in move) return Math.min(Math.max(max, value), value + Math.max(0, move.gain));
  return Math.max(min, move.set);
}
