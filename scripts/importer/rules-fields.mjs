/**
 * The register names a rules field by where it lands. A single value keeps
 * its rules key; a table cell is named `<table>.<row>.<column>`, so the
 * import writes the table's rows. Pure, so the unit tests check it.
 */
import { namedRows } from "../rules/table-schema.mjs";

/**
 * A rules value as the import writes it, or null when the book did not yield one.
 * @param {unknown} got
 * @returns {number|string|true|null} a yes/no cell the page does not say yes to stays blank
 */
export function ruleValue(got) {
  if (typeof got === "number" || got === true) return got;
  if (typeof got !== "string" || !got.trim()) return null;
  const text = got.replaceAll("-\n", "-").replaceAll(/\s+/gu, " ").trim();
  // a name printed in capitals reads as a name: "LOST AT SEA" becomes "Lost At Sea"
  return /\p{Ll}/u.test(text) ? text : text.toLowerCase().replaceAll(/(?<before>^|[\s-])(?<letter>\p{L})/gu, (_m, a, b) => a + b.toUpperCase());
}

/**
 * The printed page of each value and table read, as the rules form shows it.
 * @param {{short?: string, folio?: number}} book the book's short name, and how many pages the PDF has before its page 1
 * @param {Record<string, {page?: number}>} fields
 * @returns {Record<string, string>} by rules key or table id
 */
export function printedPages(book, fields) {
  /** @type {Record<string, string>} */
  const pages = {};
  for (const [key, { page }] of Object.entries(fields)) pages[key.split(".", 1)[0] ?? ""] ??= `${book.short ?? ""} p. ${Number(page) - (book.folio ?? 0)}`.trim();
  return pages;
}

/**
 * The fields read, split into single values and table rows. A yes/no cell of a
 * row that nothing said yes to is No, as the rules window saves an empty tick,
 * and a row other things name by its key gets one by its place in the book.
 * @param {Record<string, number|string|boolean>} fields
 * @param {Record<string, string[]>} [ticks] each table's yes/no columns
 * @param {string[]} [keyed] the tables whose rows need a key
 * @returns {{values: Record<string, number|string>, tables: Record<string, Record<string, number|string|boolean>[]>}}
 */
export function splitFields(fields, ticks = {}, keyed = []) {
  /** @type {Record<string, number|string>} */
  const values = {};
  /** @type {Record<string, Record<string, number|string|boolean>[]>} */
  const tables = {};
  for (const [key, value] of Object.entries(fields)) {
    const [table, row, column] = key.split(".");
    if (!row || !column) {
      if (typeof value !== "boolean") values[key] = value; // only a table has yes/no cells
      continue;
    }
    tables[table] ??= [];
    const rows = tables[table];
    const at = Number(row);
    for (let i = rows.length; i <= at; i++) {
      rows.push({});
    }
    /** @type {Record<string, number|string|boolean>} */ (rows[at])[column] = value;
  }
  for (const [id, rows] of Object.entries(tables)) for (const row of rows) for (const column of ticks[id] ?? []) row[column] ??= false;
  for (const id of keyed) if (id in tables) tables[id] = namedRows(id, tables[id]);
  return { values, tables };
}
