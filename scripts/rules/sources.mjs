/**
 * What each imported book says of the rules, kept beside the one set of rules
 * values the automations read: so two books that print the same rule do not
 * undo each other, and a value the GM changed since stays the GM's. Pure, so
 * the unit tests check it without Foundry.
 */
import { mayHold } from "../find.mjs";

/** @typedef {{values: Record<string, number|string>, tables: Record<string, Record<string, unknown>[]>, pages?: Record<string, string>}} Said what a book says: its values, its tables' rows, and the page of each by key */

/** The books whose word on a rule stands over another's, first over later; a book not listed comes after. */
const ORDER = ["core", "lf"];

const rank = (/** @type {string} */ id) => (ORDER.indexOf(id) + ORDER.length + 1) % (ORDER.length + 1);

/**
 * The books' records, the one that stands over the others first.
 * @param {Record<string, Said>} books
 */
const ranked = (books) => Object.keys(books).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b)).map((id) => /** @type {[string, Said]} */ ([id, books[id]]));

/** The cells of a row its book says something in: a stored row has the others too, as null. */
const told = (/** @type {Record<string, unknown>|undefined} */ row) => Object.fromEntries(Object.entries(row ?? {}).filter(([, cell]) => cell !== null));

/**
 * What the books say together: each value, and each table cell of a book's
 * rows, from the first book that has it. A book's table stands whole unless
 * the table has a fixed row for each thing it tells of; rows whose key begins
 * with a book's id are its own, and stand beside another's.
 * @param {Record<string, Said>} books
 * @param {(table: string) => boolean} fixed
 * @returns {{values: Record<string, number|string>, tables: Record<string, Record<string, unknown>[]>}}
 */
export function saidBy(books, fixed) {
  /** @type {Record<string, number|string>} */
  const values = {};
  /** @type {Record<string, Record<string, unknown>[]>} */
  const tables = {};
  for (const [book, said] of ranked(books)) {
    for (const [key, value] of Object.entries(said.values)) if (!(key in values)) values[key] = value;
    for (const [id, rows] of Object.entries(said.tables)) {
      const have = mayHold(tables, id);
      if (!have) tables[id] = rows.map((r) => ({ ...r }));
      else if (fixed(id)) rows.forEach((row, i) => (have[i] = { ...row, ...told(have[i]) }));
      else have.push(...rows.filter((r) => typeof r.key === "string" && r.key.startsWith(`${book}-`)).map((r) => ({ ...r })));
    }
  }
  return { values, tables };
}

/**
 * What to write into the rules values when the books' records change: what
 * they now say, but not over a value the GM has changed since the import
 * before; a value no book says any more goes, unless the GM changed it.
 * @param {{values: Record<string, unknown>, tables: Record<string, unknown>}} now the rules values as they stand
 * @param {Record<string, Said>} before
 * @param {Record<string, Said>} after
 * @param {(table: string) => boolean} fixed
 * @param {(a: unknown, b: unknown, table: string) => boolean} same whether two tables' rows are the same
 * @returns {{values: Record<string, number|string|null>, tables: Record<string, unknown[]|null>}}
 */
export function changesOf(now, before, after, fixed, same) {
  const was = saidBy(before, fixed);
  const is = saidBy(after, fixed);
  /** @type {Record<string, number|string|null>} */
  const values = {};
  for (const key of new Set([...Object.keys(was.values), ...Object.keys(is.values)])) {
    const own = now.values[key] !== undefined && key in was.values && now.values[key] !== was.values[key];
    if (!own) values[key] = is.values[key] ?? null;
  }
  /** @type {Record<string, unknown[]|null>} */
  const tables = {};
  for (const id of new Set([...Object.keys(was.tables), ...Object.keys(is.tables)])) {
    const own = now.tables[id] !== undefined && id in was.tables && !same(now.tables[id], was.tables[id], id);
    if (!own) tables[id] = is.tables[id] ?? null;
  }
  return { values, tables };
}

/**
 * Where the books print a value or a table: the page the first book that has it gives.
 * @param {Record<string, Said>} books
 * @param {string} key a rules key or a table's id
 * @returns {string} empty when no imported book has it
 */
export function pageIn(books, key) {
  const said = ranked(books).map(([, one]) => one).find((b) => key in b.values || key in b.tables);
  return said?.pages?.[key] ?? "";
}
