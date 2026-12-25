/**
 * What a second import does with one value: the book's word goes over what the
 * last import left, and a value the table changed since stays. Pure, so the
 * unit tests check it without Foundry.
 */
import { fixedId } from "../rules/effect-math.mjs";

/**
 * A value as one string, the same whatever order its keys were stored in.
 * @param {unknown} v
 * @returns {string}
 */
export function print(v) {
  if (Array.isArray(v)) return `[${v.map(print).join(",")}]`;
  if (v && typeof v === "object") return `{${Object.entries(v).filter(([, x]) => x !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, x]) => `${JSON.stringify(k)}:${print(x)}`).join(",")}}`;
  return JSON.stringify(v ?? null);
}

/** Whether a value holds nothing yet. */
export const blank = (/** @type {unknown} */ v) => v === null || v === undefined || v === "" || (Array.isArray(v) && !v.length);

/**
 * @param {object} at
 * @param {string|undefined} at.left what the last import left there, as a mark; none when no import has noted it
 * @param {string} at.now the mark of what is there now
 * @param {string} at.book the mark of what the book says
 * @param {boolean} [at.empty] whether nothing is there, for a value no import has noted
 * @returns {"same"|"write"|"keep"} keep: the table changed it, so the book's word is only offered
 */
export function judge({ left, now, book, empty = false }) {
  if (now === book) return "same";
  return now === left || (left === undefined && empty) ? "write" : "keep";
}

/**
 * Documents by what the import knows each by. Foundry does not always give new ones back in the order asked, so none is told by its place.
 * @param {any[]} docs
 * @param {(doc: any) => any} keyOf
 * @returns {Map<any, any>}
 */
export const byKey = (docs, keyOf) => new Map(docs.map((doc) => [keyOf(doc), doc]));

/**
 * The ids new documents are made with, the same at every import: what is taken
 * out and comes in again answers the links to it. One that is in use already
 * gets none, and Foundry gives it one of its own.
 * @param {string[]} stamps what the import knows each by
 * @param {(id: string) => boolean} taken whether a document there has the id
 * @returns {{_id?: string}[]}
 */
export function steadyIds(stamps, taken) {
  const used = new Set();
  return stamps.map((stamp) => {
    const _id = fixedId(stamp);
    if (used.has(_id) || taken(_id)) return {};
    used.add(_id);
    return { _id };
  });
}
