/**
 * What the GM sets by hand on a chase under way, with the pen on: how it
 * stands, never a roll that was made. While the pen is on nothing goes on to
 * the next turn or ends, so a number may be wrong on the way to the right one;
 * turned off, the chase goes on from what is there, or ends by it.
 * Pure, so the unit tests check it without Foundry.
 */
import { counts, inOrder, isIn, isShort, lastRound, leadBy, rowOf, settle } from "./chase-math.mjs";
import { endsAlone } from "./chase-rules.mjs";

/** @typedef {import("./chase-math.mjs").Contest} Contest */
/** @typedef {import("./chase-math.mjs").Why} Why */

/** The pen goes on, once it runs; one that was over is under way again until the pen goes off. */
export const opened = (/** @type {Contest} */ c) => (!c.round || c.open ? c : { ...c, over: null, fight: /** @type {const} */ (""), open: true, led: counts(c) });

/**
 * The pen goes off; in a contest only once each side has someone.
 * @param {Contest} c
 * @param {import("./chase-math.mjs").Side[]} dry whose points are gone by now
 */
export function closed(c, dry) {
  if (!c.open || isShort(c)) return c;
  // nobody has to say who stays with someone who was put back in
  const asked = c.ask?.what === "stay" ? rowOf(c, c.ask.id) : null;
  return settle({ ...c, open: false, led: false, dry, ask: asked && isIn(asked) ? null : c.ask });
}

/** Someone tests next: those before them have tested this round, and nobody after them has. */
export function upSet(/** @type {Contest} */ c, /** @type {string} */ id) {
  const order = inOrder(c).map((r) => r.id);
  const at = order.indexOf(id);
  if (at === -1) return c;
  return { ...c, up: id, begun: at > 0, more: 0, acts: [], ask: null, rows: c.rows.map((r) => (order.includes(r.id) ? { ...r, mod: 0, done: order.indexOf(r.id) < at, ...(r.id === id ? { last: null, test: "" } : {}) } : r)) };
}

/** Another round, no later than the last there is; every lead stays what it was. */
export function roundSet(/** @type {Contest} */ c, /** @type {number} */ typed) {
  const round = Math.min(Math.max(1, typed), (endsAlone(c.rules, c.both) ? lastRound(c) : null) ?? Infinity);
  if (round >= c.from) return { ...c, round };
  return { ...c, round, from: round, rows: c.rows.map((r) => ({ ...r, hist: Object.keys(r.hist).length ? { [round]: leadBy(c, r) } : r.hist })) };
}

/** How many tests a side has made, for what comes back after so many. */
export const madeSet = (/** @type {Contest} */ c, /** @type {string} */ side, /** @type {number} */ n) => ({ ...c, made: { ...c.made, [side]: Math.max(0, n) } });

/** An Investigative point that was not spent this round after all. */
export const unspent = (/** @type {Contest} */ c, /** @type {string} */ party) => ({ ...c, used: Object.fromEntries(Object.entries(c.used).filter(([k]) => k !== party)) });

/** How someone left it. */
export const whySet = (/** @type {Contest} */ c, /** @type {string} */ id, /** @type {Why} */ why) => ({ ...c, rows: c.rows.map((r) => (r.id === id && r.out ? { ...r, out: { round: r.out.round, why } } : r)) });
