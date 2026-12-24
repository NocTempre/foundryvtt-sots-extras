/**
 * A row of a book's table of weapons, each column from its place on the page.
 * Pure, so the unit tests check it without Foundry.
 */
import { joined } from "./register.mjs";

/** @typedef {import("./register.mjs").Op} Op */
/**
 * @typedef {object} WeaponRow
 * @property {string} key neutral, one of a kind in its book
 * @property {number} page the PDF page it is on
 * @property {Record<string, Op>} fields name, size, price and modifier
 * @property {Op[]} [ranges] a pick for each band it reaches, the nearest 1
 * @property {Op[]} [tags] as the table prints them
 * @property {Op} [thrown] a pick of the farthest band it can be thrown to
 */
/** @typedef {{name: string, size: string, ranges: number[], price: string, modifier: number, tags: string[]}} Weapon */

/**
 * @param {WeaponRow} row
 * @param {(op: Op) => any} read
 * @returns {Weapon}
 */
export function weaponAt(row, read) {
  const fields = /** @type {Partial<Record<string, Op>>} */ (row.fields);
  const line = (/** @type {Op|undefined} */ op) => joined([String((op && read(op)) ?? "")]);
  const far = row.thrown && read(row.thrown);
  return {
    name: line(fields.name),
    size: line(fields.size),
    ranges: (row.ranges ?? []).map(read).filter(Boolean),
    price: line(fields.price),
    modifier: Number((fields.modifier && read(fields.modifier)) ?? 0),
    tags: [...(row.tags ?? []).map(line).filter(Boolean), ...(far ? [`Thrown ${far}`] : [])],
  };
}
