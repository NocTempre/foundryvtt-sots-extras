/**
 * How many of a foe a fight brings, as it comes out
 * for the heroes at the table; and where on the map there is room for them.
 * Pure, so the unit tests check it without Foundry.
 */
import { int } from "../numbers.mjs";

/** The flag of a token that says how many it stands for. */
export const MANY = "many";

/** The mark of a token whose foe stays hidden as its fight begins, until the GM shows it. */
export const WAITS = "waits";

/** @typedef {{n: number, perHero?: boolean}} Many perHero: so many for each hero in the fight */

/** The most of one foe a fight brings at once. */
export const MOST = 40;

/**
 * @param {Partial<Many>|null|undefined} many what a token says of its number; none is one
 * @param {number} heroes in the fight
 * @returns {number}
 */
export function countFor(many, heroes) {
  const n = int(many?.n);
  return n < 1 ? 1 : Math.min(MOST, many?.perHero ? n * Math.max(1, heroes) : n);
}

/**
 * Squares with nobody on them, row by row.
 * @param {{x: number, y: number}[]} taken in squares
 * @param {number} n how many are wanted
 * @param {{x: number, y: number, wide: number}} from the first square of the first row, and how many squares a row has
 * @returns {{x: number, y: number}[]}
 */
export function freeSquares(taken, n, { x, y, wide }) {
  const full = new Set(taken.map((c) => `${c.x},${c.y}`));
  const free = [];
  let i = 0;
  while (free.length < n) {
    const at = { x: x + (i % wide), y: y + Math.floor(i / wide) };
    if (!full.has(`${at.x},${at.y}`)) free.push(at);
    i++;
  }
  return free;
}
