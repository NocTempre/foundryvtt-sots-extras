/**
 * The kinds of montage a book tells of, as rows of the montage table: each
 * part's name and what it asks are read at their places on the page; who tells
 * it is the module's own word. Pure, so the unit tests check it.
 */
import { ruleValue } from "./rules-fields.mjs";

/** @typedef {import("./register.mjs").Op} Op */
/** @typedef {{key: string, page: number, parts: {label: Op, asks: Op, who: string}[]}} MontageRow */

/**
 * @param {MontageRow[]} rows
 * @param {(op: Op, page: number) => unknown} read
 * @param {(row: MontageRow) => {name: string, page: string}} called what a kind is called, for no book names one, and its page as printed
 * @returns {{rows: Record<string, unknown>[], misses: string[]}} a kind with a part not found is left out
 */
export function montagesFrom(rows, read, called) {
  const found = rows.map((row) => {
    const say = (/** @type {Op} */ op) => {
      const said = ruleValue(read(op, row.page));
      return typeof said === "string" ? said.charAt(0).toUpperCase() + said.slice(1) : "";
    };
    return { key: row.key, ...called(row), parts: row.parts.map((p) => ({ label: say(p.label), asks: say(p.asks), who: p.who })) };
  });
  const whole = (/** @type {typeof found[number]} */ r) => r.parts.every((p) => p.label && p.asks);
  return { rows: found.filter(whole), misses: found.filter((r) => !whole(r)).map((r) => r.key) };
}
