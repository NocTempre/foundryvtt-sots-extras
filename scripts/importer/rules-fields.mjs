/**
 * The register names a rules field by where it lands. A single value keeps
 * its rules key; a table cell is named `<table>.<row>.<column>`, so the
 * import writes the table's rows. Pure, so the unit tests check it.
 */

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
