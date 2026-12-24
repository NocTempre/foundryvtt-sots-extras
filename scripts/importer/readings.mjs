/**
 * What the GM typed over a reading of the book, in the import's review. Kept
 * by book, entry and field, so the next import reads the page and still uses
 * the GM's word. Pure, so the unit tests check it.
 */

/** @typedef {[book: string, entry: string, field: string, value: string|number|boolean|string[]]} Reading */
/** @typedef {"number"|"text"|"list"|"flag"} Kind how a value is typed */

/**
 * How the value an op reads is typed.
 * @param {string} op
 * @returns {Kind}
 */
export const kindOfOp = (op) => ({ number: "number", mark: "number", dots: "number", rings: "number", ring: "number", flag: "flag", bullets: "list" }[op] ?? "text");

/**
 * What a field's text stands for; null for one left blank, which is the
 * book's reading again, and for a number that is none.
 * @param {Kind} kind
 * @param {string} said
 * @returns {string|number|boolean|string[]|null}
 */
export function valueOf(kind, said) {
  const text = said.trim();
  if (!text) return null;
  if (kind === "number") return Number.isInteger(Number(text)) ? Number(text) : null;
  if (kind === "flag") return text === "true";
  if (kind === "list") return text.split("\n").map((l) => l.trim()).filter(Boolean);
  return text;
}

/**
 * The GM's words for an entry, by field.
 * @param {Reading[]} all
 * @param {string} book
 * @param {string} entry
 * @returns {Record<string, any>}
 */
export const typedIn = (all, book, entry) => Object.fromEntries(all.filter(([b, e]) => b === book && e === entry).map(([, , f, v]) => [f, v]));

/**
 * The list with a field's word changed, or dropped when it is null.
 * @param {Reading[]} all
 * @param {string} book
 * @param {string} entry
 * @param {string} field
 * @param {Reading[3]|null} value
 * @returns {Reading[]}
 */
export const withReading = (all, book, entry, field, value) => [
  ...all.filter(([b, e, f]) => b !== book || e !== entry || f !== field),
  ...(value === null ? [] : [/** @type {Reading} */ ([book, entry, field, value])]),
];
