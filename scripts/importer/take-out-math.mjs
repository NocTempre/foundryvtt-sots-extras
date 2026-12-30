/**
 * What a document looked like when the import ended, and what may go when its
 * book is taken out. Pure, so the unit tests check it without Foundry.
 */
import { blank as empty } from "./keep-math.mjs";
import { print } from "../print.mjs";

/** What play, sharing or tidying moves (tokens, conditions, who sits a scene out, answers to the opening questions, how a fight stood before it began), and the module's own notes: none of it is an edit. */
const MOVES = new Set(["_stats", "ownership", "folder", "sort", "active", "navigation", "navName", "navOrder", "thumb", "tokens", "away", "unseen", "effects", "answer", "drawn", "said", "whole", "stood", "refight"]);

/**
 * A document's data as one string, without what changes though nobody wrote in it.
 * @param {any} v
 * @returns {any}
 */
export function still(v) {
  if (Array.isArray(v)) return v.map(still);
  if (!v || typeof v !== "object") return v;
  // a track or pool is its size, not how much of it is left
  const track = "max" in v && "value" in v;
  // and a foe's note of the points it gave the party is the fight's
  const gave = "refreshed" in v;
  return Object.fromEntries(Object.entries(v).filter(([k]) => !MOVES.has(k) && !(track && k === "value") && !(gave && ["refreshed", "given"].includes(k))).map(([k, x]) => [k, still(x)]));
}

/** What 2026.12.23 marked: every field a document had. */
export const wholeOf = (/** @type {any} */ source) => print(still(source));

/** @returns {v is Record<string, any>} whether a value has parts of its own, by name */
export const isObject = (/** @type {any} */ v) => v !== null && typeof v === "object" && !Array.isArray(v);

/**
 * What is written in a value that has no blank to hold it against.
 * @param {any} v
 * @returns {any}
 */
function filled(v) {
  if (Array.isArray(v)) return v.map(filled);
  if (!isObject(v)) return v;
  return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, filled(x)]).filter(([, x]) => !empty(x) && x !== false && !(isObject(x) && !Object.keys(x).length)));
}

/**
 * What is written in a document: each field that differs from a blank one of
 * its type. So a field a later version adds, blank in all it finds, is no edit.
 * @param {any} source
 * @param {any} blank
 * @returns {any}
 */
export function writtenOf(source, blank) {
  if (!isObject(source) || !isObject(blank)) return filled(source);
  return Object.fromEntries(Object.entries(source).filter(([k, x]) => print(x) !== print(blank[k])).map(([k, x]) => [k, writtenOf(x, blank[k])]));
}

/**
 * What goes and what stays, before the GM says otherwise: a document with a
 * reason to stay stays, and so does whatever one that stays still uses.
 * @template {{id: string, reasons: string[], usedBy: string[]}} R
 * @param {R[]} rows what the book brought; a user that is not among them stays
 * @returns {Map<string, {goes: boolean, by: string}>} by: the one that stays and uses it, where that alone keeps it
 */
export function planOf(rows) {
  const plan = new Map(rows.map((r) => [r.id, { goes: !r.reasons.length, by: "" }]));
  for (let moved = true; moved;) {
    moved = false;
    for (const r of rows) {
      const own = /** @type {{goes: boolean, by: string}} */ (plan.get(r.id));
      const by = own.goes ? r.usedBy.find((u) => !plan.get(u)?.goes) : undefined;
      if (by === undefined) continue;
      Object.assign(own, { goes: false, by });
      moved = true;
    }
  }
  return plan;
}
