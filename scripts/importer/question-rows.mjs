/** Reads an adventure's open questions off their rows. Pure, so the unit tests check it without Foundry. */

/** How far apart the items of a folder are filed, as Foundry spaces them. */
const APART = 100_000;
/** The rows' questions are filed after those a list asks the table. */
const ROWS = 1000;

/** @typedef {{key: string, name: any, options?: any[], who?: Asked["who"], asked?: string, returns: string[], critical?: boolean}} QuestionRow asked: the row of the scene it is asked in, none for one before play; returns: the rows of the scenes and clues that need its answer */
/** @typedef {{nth: number, returns: string[], critical?: boolean}} Needed one of a list's questions whose answer returns; nth: its place in the list, from 1 */
/** @typedef {{key: string, name: string, options: string[], who: "gm"|"table"|"heroes", asked: string, returns: string[], critical: boolean, ref: string, sort: number}} Asked */
/** @typedef {{book: string, rows: {key: string, is?: string, id?: string, n?: number}[]}} Told an adventure's rows, with the name its scenes and clues go by */

/**
 * Printed words as a question's name: a phrase out of a sentence has no full stop and starts with a capital.
 * @param {string} words
 */
export function asked(words) {
  const bare = words.replaceAll(/\s+/gu, " ").replaceAll(/^[\s"\u201C]+|[\s"\u201D.,;:]+$/gu, "");
  return bare.charAt(0).toUpperCase() + bare.slice(1);
}

/**
 * @param {QuestionRow} row
 * @param {(op: any) => any} read
 * @param {number} i its place among the rows
 * @param {string} ref the printed page
 * @returns {Asked}
 */
export function questionAt({ key, name, options = [], who = "gm", asked: scene = "", returns, critical = false }, read, i, ref) {
  const said = (/** @type {any} */ op) => asked(String(read(op) ?? ""));
  return { key, name: said(name), options: options.map(said).filter(Boolean), who, asked: scene, returns, critical, ref, sort: (ROWS + i) * APART };
}

/**
 * What a printed list asks the table.
 * @param {string} key the list's entry
 * @param {string[]} list
 * @param {{asked?: string, needed?: Needed[], ref?: string}} [at]
 * @returns {Asked[]}
 */
export const listedAt = (key, list, { asked: scene = "", needed = [], ref = "" } = {}) => list.map((name, i) => {
  const again = needed.find((x) => x.nth === i + 1);
  return { key: `${key}.${i + 1}`, name, options: [], who: "table", asked: scene, returns: again?.returns ?? [], critical: Boolean(again?.critical), ref, sort: (i + 1) * APART };
});

/**
 * The scene or the clue a row's key is.
 * @param {Told[]} told
 * @param {string} key
 * @returns {{book: string, clue: string, n: number}|null} clue: its own key, "" for a scene
 */
export function targetOf(told, key) {
  for (const { book, rows } of told) {
    const row = rows.find((r) => r.key === key);
    if (row) return { book, clue: row.is === "clue" ? row.id ?? row.key : "", n: Number(row.n) };
  }
  return null;
}
