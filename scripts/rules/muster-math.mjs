/**
 * How many of a foe a fight brings: as a book prints it, and as it comes out
 * for the heroes at the table; and where on the map there is room for them.
 * Pure, so the unit tests check it without Foundry.
 */
import { int } from "../numbers.mjs";

/** The flag of a token that says how many it stands for. */
export const MANY = "many";

/** @typedef {{n: number, perHero?: boolean}} Many perHero: so many for each hero in the fight */

const WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
const NUMBER = `(\\d+|${WORDS.slice(1).join("|")})`;
const read = (/** @type {string} */ s) => (/^\d+$/.test(s) ? Number(s) : WORDS.indexOf(s.toLowerCase()));

/** The most of one foe a fight brings at once. */
export const MOST = 40;

/** A number in brackets at the end of a foe's name: "(four of them)", "(20 total)". */
const IN_NAME = new RegExp(`\\s*\\(${NUMBER}(?: of them| total| in all)?\\)\\s*$`, "i");

/**
 * How many of a foe its printed name says there are.
 * @param {string} name
 * @returns {{many: Many|null, name: string}} name: without the number
 */
export function countIn(name) {
  const m = name.match(IN_NAME);
  return m ? { many: { n: read(m[1]) }, name: name.slice(0, m.index).trim() } : { many: null, name };
}

/**
 * How many of a foe a scene's text brings for each hero, in the first sentence
 * that gives a number of them "for every Hero" or "per Hero".
 * @param {string} text
 * @param {string} name the foe's; the text calls several of it by its first word
 * @returns {Many|null}
 */
export function perHeroIn(text, name) {
  const [first] = name.split(/[\s,(]/);
  if (!/s$/.test(first)) return null;
  const said = new RegExp(`\\b${NUMBER}(?: [\\w-]+){0,2} ${first.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b[^.!?]*?\\b(?:for (?:every|each)|per) hero\\b`, "i");
  const m = text.match(said);
  return m ? { n: read(m[1]), perHero: true } : null;
}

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
  for (let i = 0; free.length < n; i++) {
    const at = { x: x + (i % wide), y: y + Math.floor(i / wide) };
    if (!full.has(`${at.x},${at.y}`)) free.push(at);
  }
  return free;
}
