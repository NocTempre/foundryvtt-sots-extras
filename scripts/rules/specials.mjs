/**
 * A foe's special abilities, as its stat block lists them: names separated by
 * commas, each with its cost from the foe's pool in brackets when it has one
 * (`Name (cost 2 - a note)`). Pure, so the unit tests check it.
 */

import { textOf } from "../text.mjs";

/** @typedef {{name: string, cost: number|null, note: string}} Special */

/**
 * @param {unknown} text the list, as typed or imported
 * @returns {Special[]}
 */
export function specialsOf(text) {
  /** @type {string[]} */
  const items = [];
  let depth = 0;
  let at = "";
  for (const ch of textOf(text)) {
    if (ch === "(") depth++;
    if (ch === ")") depth = Math.max(0, depth - 1);
    if (ch === "," && depth === 0) {
      items.push(at);
      at = "";
    } else at += ch;
  }
  items.push(at);
  return items
    .map((item) => item.replaceAll(/\s+/gu, " ").trim())
    .filter(Boolean)
    .map((item) => {
      const open = item.indexOf("(");
      const name = (open === -1 ? item : item.slice(0, open)).trim();
      const inside = open === -1 ? "" : item.slice(open + 1, item.lastIndexOf(")") > open ? item.lastIndexOf(")") : undefined);
      const cost = /cost\s*(?<n>\d+)/iu.exec(inside);
      const note = cost ? inside.slice(inside.indexOf(cost[0]) + cost[0].length).replace(/^\s*[-–—:;,]\s*/u, "").trim() : inside.trim();
      return { name, cost: cost ? Number(cost[1]) : null, note };
    });
}

/**
 * A pool line as a stat block prints it: a name and a number.
 * @param {unknown} text such as `Pool: Reserve 9`
 * @returns {{name: string, value: number}|null}
 */
export function poolOf(text) {
  const m = /(?::\s*)?(?<name>[A-Za-z][A-Za-z' ]*?)\s+(?<n>\d+)\s*$/u.exec(textOf(text).replaceAll(/\s+/gu, " "));
  return m ? { name: m[1].trim(), value: Number(m[2]) } : null;
}
