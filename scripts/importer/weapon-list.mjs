/**
 * A book's table of weapons, read by its columns: each row is found by its
 * size, which stands alone on its line, and takes what is printed around that
 * line in the other columns. Pure, so the unit tests check it without Foundry.
 */
import { lineOf, rowsIn } from "./register.mjs";

/**
 * @typedef {object} WeaponTable
 * @property {number} page the PDF page it is on
 * @property {[number, number]} rows where the rows start and end on the page
 * @property {Record<"name"|"size"|"range"|"price"|"modifier"|"tags", [number, number]>} columns where each starts and ends across the page
 * @property {Record<string, number>} bands the bands' names as the table prints them, and which each is, the nearest 1
 * @property {{names: string, to: string}} [thrown] which names are thrown, and the farthest band they can be thrown to
 */
/** @typedef {{name: string, size: string, ranges: number[], price: string, modifier: number, tags: string[]}} Weapon */

/**
 * @param {import("./register.mjs").Run[]} runs the page's
 * @param {WeaponTable} at
 * @returns {Weapon[]}
 */
export function weaponList(runs, at) {
  const column = (/** @type {keyof WeaponTable["columns"]} */ key, /** @type {number} */ y0, /** @type {number} */ y1) => rowsIn(runs, { x0: at.columns[key][0], x1: at.columns[key][1], y0, y1 });
  const ys = column("size", ...at.rows).map((row) => row[0].y);
  return ys.map((y, i) => {
    const top = i ? (ys[i - 1] + y) / 2 : at.rows[0];
    const end = i + 1 < ys.length ? (y + ys[i + 1]) / 2 : at.rows[1];
    const read = (/** @type {keyof WeaponTable["columns"]} */ key) => column(key, top, end).map(lineOf).join(" ").replace(/\s+/g, " ").trim();
    const name = read("name");
    const far = at.thrown && new RegExp(at.thrown.names).test(name) ? at.bands[at.thrown.to] : 0;
    return {
      name,
      size: read("size"),
      ranges: read("range").split("/").map((w) => at.bands[w.trim().toLowerCase()] ?? 0).filter(Boolean),
      price: read("price"),
      modifier: Number(read("modifier").replace(/[−–]/, "-")) || 0,
      tags: [...read("tags").split(";").map((w) => w.trim()).filter(Boolean), ...(far ? [`Thrown ${far}`] : [])],
    };
  });
}
