/**
 * Lines copied off a page on the web, as results of a Rollable Table: names,
 * plot hooks, a play's roles. Pure.
 */

/** @typedef {{range: [number, number]}} Ranged */

/**
 * A line, if it says something; a row of a copied table is its first cell, then the rest.
 * @param {string} line
 */
const saidIn = (line) => {
  const [first, ...rest] = line.split("\t").map((s) => s.trim()).filter(Boolean);
  return first ? [rest.length ? `${first}: ${rest.join(", ")}` : first] : [];
};

/** The last line of a card of the politics deck: whose it is, a tab, their age and one letter. */
const CARD_END = /^[^\t]+\t\s*(?:\d+|\?+) \p{L}\s*$/u;

/**
 * The entries of a copied text: each line, or each card of the politics deck,
 * whose lines, from its title to its last, stay together.
 * @param {string} text
 */
export function linesOf(text) {
  /** @type {string[]} */
  const entries = [];
  // where the card being read may have begun
  let from = 0;
  for (const line of text.split(/\r?\n/u)) {
    entries.push(...saidIn(line));
    // a row of cells before a card is none of it
    if (CARD_END.test(line)) entries.push(entries.splice(from).join("\n"));
    if (line.trim().includes("\t")) from = entries.length;
  }
  return entries;
}

/** The last number a table's results reach. */
const lastOf = (/** @type {Ranged[]} */ results) => Math.max(0, ...results.map((r) => r.range[1]));

/**
 * Whether a table is a plain list, one die that ends where its results do: only such a one can grow by a line and stay fair.
 * @param {string} formula
 * @param {Ranged[]} results
 */
export const canGrow = (formula, results) => !results.length || formula.replace(/\s/gu, "").toLowerCase() === `1d${lastOf(results)}`;

/**
 * The results the lines make at the end of a table, and the die that reaches them.
 * @param {string[]} html each line, safe to put in HTML
 * @param {Ranged[]} results those the table has
 */
export function grown(html, results) {
  const from = lastOf(results);
  return {
    formula: `1d${Math.max(1, from + html.length)}`,
    results: html.map((description, i) => ({ type: "text", description, weight: 1, range: [from + i + 1, from + i + 1] })),
  };
}
