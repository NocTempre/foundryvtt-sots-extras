/** Where a text names a printed page of a book. Pure, so the unit tests check it. */
import { mayHold } from "../find.mjs";

/** @typedef {{start: number, end: number, book: string, page: number}} PageRef */

/**
 * Every printed page a text names: "p. 12", "pp. 12-14", "SotS p. 12". A
 * range is one reference, and opens at its first page. A
 * book's short name in front says which book; without one it is the book the
 * text itself comes from, and with neither there is nothing to open.
 * @param {string} text
 * @param {string} own the id of the book the text comes from, or ""
 * @param {Record<string, string>} shorts book ids by the short name printed in front
 * @returns {PageRef[]}
 */
export function pageRefs(text, own, shorts) {
  /** @type {PageRef[]} */
  const refs = [];
  for (const m of text.matchAll(/(?:(?<book>\p{Lu}[\p{L}\d]*)\s+)?\bpp?\.\s?(?<page>\d{1,3})(?!\d)(?:(?:\s?[-–]\s?|\s+to\s+)\d{1,3}(?!\d))?/gu)) {
    const named = mayHold(shorts, m.groups?.book ?? "");
    const book = named ?? own;
    if (!book) continue;
    const start = m.index + (named ? 0 : m[0].search(/pp?\./u));
    refs.push({ start, end: m.index + m[0].length, book, page: Number(m[2]) });
  }
  return refs;
}
