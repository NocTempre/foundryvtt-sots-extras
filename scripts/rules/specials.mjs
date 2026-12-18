/**
 * A foe's special abilities, as its stat block lists them: names separated by
 * commas, each with its cost from the foe's pool in brackets when it has one
 * (`Name (cost 2 - a note)`). Pure, so the unit tests check it.
 */

/** @typedef {{name: string, cost: number|null, note: string}} Special */

/**
 * @param {string} text the list, as typed or imported
 * @returns {Special[]}
 */
export function specialsOf(text) {
  /** @type {string[]} */
  const items = [];
  let depth = 0;
  let at = "";
  for (const ch of String(text ?? "")) {
    if (ch === "(") depth++;
    if (ch === ")") depth = Math.max(0, depth - 1);
    if (ch === "," && depth === 0) {
      items.push(at);
      at = "";
    } else at += ch;
  }
  items.push(at);
  return items
    .map((item) => item.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .map((item) => {
      const open = item.indexOf("(");
      const name = (open < 0 ? item : item.slice(0, open)).trim();
      const inside = open < 0 ? "" : item.slice(open + 1, item.lastIndexOf(")") > open ? item.lastIndexOf(")") : undefined);
      const cost = inside.match(/cost\s*(\d+)/i);
      const note = cost ? inside.slice(inside.indexOf(cost[0]) + cost[0].length).replace(/^\s*[-–—:;,]\s*/, "").trim() : inside.trim();
      return { name, cost: cost ? Number(cost[1]) : null, note };
    });
}

/**
 * A stat block's specials as the foe's special items take them: each with
 * the pool that pays it. The importer and the conversion of foes typed before
 * the items use it; from then on the GM edits the items, and nothing reads
 * the text again.
 * @param {string} text the list, as printed or typed
 * @param {string} pool the id of the foe's pool that pays, or "" when it has none
 * @returns {{name: string, cost: number, pool: string, note: string}[]}
 */
export function specialRows(text, pool) {
  return specialsOf(text).map((s) => ({ name: s.name, cost: s.cost ?? 0, pool, note: s.note }));
}

/**
 * A pool line as a stat block prints it: a name and a number.
 * @param {string} text such as `Pool: Reserve 9`
 * @returns {{name: string, value: number}|null}
 */
export function poolOf(text) {
  const m = String(text ?? "").replace(/\s+/g, " ").match(/(?::\s*)?([A-Za-z][A-Za-z' ]*?)\s+(\d+)\s*$/);
  return m ? { name: m[1].trim(), value: Number(m[2]) } : null;
}
