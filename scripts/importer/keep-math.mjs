/**
 * What a second import does with one value: the book's word goes over what the
 * last import left, and a value the table changed since stays. Pure, so the
 * unit tests check it without Foundry.
 */
import { fixedId } from "../rules/effect-math.mjs";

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

/**
 * Which of the documents that are there each thing a book lists is: by its
 * stamp, and by its page where a book has two things of one name.
 * @template D
 * @param {{stamp: string, page: number}[]} list
 * @param {D[]} docs
 * @param {(doc: D) => {id?: string, page?: number}|undefined} importOf what the import noted on a document
 * @returns {{stamp: string, known: D|undefined}[]} stamp: one of its own, for the id it is made with
 */
export function sameThings(list, docs, importOf) {
  const twice = (/** @type {string} */ stamp) => list.filter((e) => e.stamp === stamp).length > 1;
  return list.map(({ stamp, page }, i) => {
    const there = docs.filter((d) => importOf(d)?.id === stamp);
    return {
      stamp: list.findIndex((e) => e.stamp === stamp) === i ? stamp : `${stamp}.${page}`,
      known: twice(stamp) ? there.find((d) => importOf(d)?.page === page) : there.at(-1),
    };
  });
}
