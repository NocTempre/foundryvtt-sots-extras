/**
 * A table a book prints to roll on, as Foundry's own roll table: a row for
 * each result, with what it says. The GM rolls it from the sidebar or from a
 * link in a scene's notes, and edits it there.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { fieldsOf, idIn, importOf } from "./keep.mjs";

/** @typedef {{key: string, from: number, to?: number, html: string}} Row key: its own, the same for every import; from, to: what the die shows */

const ROW = "row";

/**
 * The die that reaches every row of a table, each number as likely.
 * @param {Row[]} rows
 */
export const dieOf = (rows) => `1d${Math.max(1, ...rows.map((r) => r.to ?? r.from))}`;

/**
 * Writes a table, or brings the book's part of an earlier one up to date: a
 * row the GM changed or added stays, and so does one they took out.
 * @param {{id: string}} book
 * @param {string} key the table's own, after the book's
 * @param {{name: string, rows: Row[], folder?: string|null, description?: string}} what
 * @param {import("./keep.mjs").Keeper} keeper
 * @returns {Promise<any>} the RollTable
 */
export async function writeTable(book, key, { name, rows, folder = null, description = "" }, keeper) {
  const id = `${book.id}.${key}`;
  const dataOf = (/** @type {Row} */ r) => ({ description: r.html, range: [r.from, r.to ?? r.from] });
  const was = /** @type {any} */ (game).tables.find((/** @type {any} */ x) => importOf(x).id === id);
  const table = was ?? await foundry.documents.RollTable.create(/** @type {any} */ ({
    ...idIn(/** @type {any} */ (game).tables, id),
    name,
    folder,
    description,
    formula: dieOf(rows),
    replacement: true,
    // the GM's until they show it: a result says what is coming
    ownership: { default: 0 },
    results: rows.map((r) => ({ ...dataOf(r), type: "text", weight: 1, flags: { [MODULE_ID]: { [ROW]: r.key } } })),
    flags: { [MODULE_ID]: { import: { id, book: book.id } } },
  }), { keepId: true });
  const made = !was;
  await keeper.keep([{ doc: table, made, fields: fieldsOf({ name, formula: dieOf(rows) }) }]);
  const had = new Map(table.results.contents.map((/** @type {any} */ r) => [r.getFlag(MODULE_ID, ROW), r]));
  await keeper.keep(rows.filter((r) => had.has(r.key)).map((r) => ({ doc: had.get(r.key), made, fields: fieldsOf(dataOf(r)) })));
  return table;
}
