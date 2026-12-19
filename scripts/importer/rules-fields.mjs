/**
 * The register names a rules field by where it lands. A single value keeps
 * its rules key; a table cell is named `<table>.<row>.<column>`, so the
 * import writes the table's rows. Pure, so the unit tests check it.
 */

/**
 * A rules value as the import writes it, or null when the book did not yield one.
 * @param {unknown} got
 * @returns {number|string|null}
 */
export function ruleValue(got) {
  if (typeof got === "number") return got;
  if (typeof got !== "string" || !got.trim()) return null;
  const text = got.replace(/-\n/g, "-").replace(/\s+/g, " ").trim();
  // a name printed in capitals reads as a name: "LOST AT SEA" becomes "Lost At Sea"
  return /\p{Ll}/u.test(text) ? text : text.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_m, a, b) => a + b.toUpperCase());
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
  for (const [key, { page }] of Object.entries(fields)) pages[key.split(".")[0] ?? ""] ??= `${book.short ?? ""} p. ${Number(page) - (book.folio ?? 0)}`.trim();
  return pages;
}

/**
 * The fields read, split into single values and table rows.
 * @param {Record<string, number|string>} fields
 * @returns {{values: Record<string, number|string>, tables: Record<string, Record<string, number|string>[]>}}
 */
export function splitFields(fields) {
  /** @type {Record<string, number|string>} */
  const values = {};
  /** @type {Record<string, Record<string, number|string>[]>} */
  const tables = {};
  for (const [key, value] of Object.entries(fields)) {
    const [table, row, column] = key.split(".");
    if (!row || !column) {
      values[key] = value;
      continue;
    }
    const rows = (tables[table ?? ""] ??= []);
    const at = Number(row);
    for (let i = rows.length; i <= at; i++) rows.push({});
    /** @type {Record<string, number|string>} */ (rows[at])[column] = value;
  }
  return { values, tables };
}
