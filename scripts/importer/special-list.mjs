/**
 * A row of a book's list of the special abilities its foes have: its name,
 * its cost and what it does, each from its place on the page. Pure, so the
 * unit tests check it without Foundry.
 */
import { wholeRow } from "../rules/does-math.mjs";

/** @typedef {import("./register.mjs").Op} Op */
/**
 * @typedef {object} SpecialRow
 * @property {string} key neutral, one of a kind in its book
 * @property {number} page the page it is on
 * @property {Record<string, Op>} fields name, cost, orCost: its second price, note: the cost as printed, when it is more than a number, and text
 * @property {{stat: string, lasts?: string, n?: Op|number}[]} [does] what it does, n where its number is printed; one without n is the GM's to set
 * @property {{most: Op, back: string}} [uses] how often it can be used
 * @property {boolean} [asks] it prints no price, and is not free
 */
/** @typedef {{page: number, name: string, cost: number, note: string, text: string, does: import("../rules/does-math.mjs").Does[], uses: import("../rules/does-math.mjs").Allowed|null, orCost: number|null, asks: boolean}} Special */

/**
 * @param {SpecialRow} row
 * @param {(op: Op) => any} read
 * @returns {Special}
 */
export function specialAt(row, read) {
  const fields = /** @type {Partial<Record<string, Op>>} */ (row.fields);
  const line = (/** @type {Op|undefined} */ op) => String((op && read(op)) ?? "").replace(/-\n/gu, "-").replace(/\s+/gu, " ").trim();
  return {
    page: row.page,
    name: line(fields.name),
    cost: Number((fields.cost && read(fields.cost)) ?? 0),
    note: line(fields.note),
    text: line(fields.text),
    does: (row.does ?? []).map(({ n, ...d }) => wholeRow({ ...d, n: typeof n === "object" ? read(n) : n })),
    uses: row.uses ? { most: Number(read(row.uses.most)), back: row.uses.back } : null,
    orCost: fields.orCost ? read(fields.orCost) : null,
    asks: Boolean(row.asks),
  };
}
