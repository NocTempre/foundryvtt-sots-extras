/**
 * A book's list of the special abilities its foes have: a table of name, cost
 * and what it does, running over several pages. Pure, so the unit tests check
 * it without Foundry.
 */
import { wholeRow } from "../rules/does-math.mjs";
import { lineOf, rowsIn } from "./register.mjs";

/** @typedef {import("./register.mjs").Run} Run */
/**
 * @typedef {object} ListPages where the table stands; the columns are measured from its heading, which each page prints again
 * @property {[number, number]} pages the first and the last
 * @property {string} heading the word over the names
 * @property {number} left where the names start
 * @property {number} cost where the costs start
 * @property {number} text where the descriptions start
 * @property {number} right where the descriptions end
 * @property {number} bottom the page number stands below it
 * @property {{stat: string, lasts?: string, n?: number, says: string}[]} [does] how a description says what it does, its number the group, or n where the words give it; neither is one the GM sets
 * @property {{most: number, back: string, says: string}[]} [uses] how a description says how often it can be used
 * @property {string} [or] how a cost says its second price, the group
 * @property {string} [feat] how a description says what more of it costs, the group
 * @property {string} [innate] how a description or a cost says that the second price is for those who are not so by nature, so a foe has one of the two
 * @property {number} gap a space this tall between two lines of a description starts another row
 */
/** @typedef {{page: number, name: string, cost: number, note: string, text: string, does: import("../rules/does-math.mjs").Does[], uses: import("../rules/does-math.mjs").Allowed|null, orCost: number|null, asks: boolean}} Special note: the cost as printed, when it is more than a number; asks: whether it prints none, and is not free */

const tidy = (/** @type {string} */ s) => s.replace(/\s+/g, " ").trim();

/**
 * @param {Record<number, Run[]>} pages
 * @param {ListPages} at
 * @returns {Special[]}
 */
export function specialList(pages, at) {
  /** @type {Special[]} */
  const out = [];
  for (let page = at.pages[0]; page <= at.pages[1]; page++) {
    const runs = pages[page] ?? [];
    const head = runs.find((r) => r.str.trim() === at.heading);
    if (!head) continue;
    const column = (/** @type {number} */ from, /** @type {number} */ to) => rowsIn(runs, { x0: head.x + from, x1: head.x + to, y0: head.y + 5, y1: at.bottom }).map((row) => ({ y: row[0].y, text: lineOf(row) }));
    /** @type {{from: number, to: number, lines: string[]}[]} */
    const rows = [];
    for (const { y, text } of column(at.text, at.right)) {
      const row = rows.at(-1);
      if (row && y - row.to < at.gap) {
        row.to = y;
        row.lines.push(text);
      } else rows.push({ from: y, to: y, lines: [text] });
    }
    const [names, costs] = [column(at.left, at.cost), column(at.cost, at.text)];
    rows.forEach((row, i) => {
      // a name or a cost taller than its description reaches into the space around it
      const top = i ? (rows[i - 1].to + row.from) / 2 : -Infinity;
      const end = rows[i + 1] ? (row.to + rows[i + 1].from) / 2 : Infinity;
      const beside = (/** @type {typeof names} */ lines) => lines.filter((l) => l.y > top && l.y < end).map((l) => l.text).join("\n");
      const name = tidy(beside(names).replace(/-\n/g, "-"));
      // the narrow column breaks words with a hyphen the word does not have
      const printed = tidy(beside(costs).replace(/(\p{L})-\n(?=\p{Ll})/gu, "$1"));
      const n = printed.match(/^\d+/)?.[0] ?? "";
      const text = tidy(row.lines.join("\n").replace(/-\n(?=\p{L})/gu, "-"));
      const says = (/** @type {string|undefined} */ pattern, of = text) => (pattern ? of.match(new RegExp(pattern, "u")) : null);
      const does = (at.does ?? []).flatMap(({ says: how, ...d }) => { const m = says(how); return m ? [wholeRow({ ...d, n: d.n ?? (m[1] === undefined ? null : Number(m[1])) })] : []; });
      const use = (at.uses ?? []).find((u) => says(u.says));
      const innate = does.some((d) => d.lasts === "always") || says(at.innate, `${printed} ${text}`);
      const or = innate ? null : (says(at.or, printed) ?? says(at.feat));
      if (name) out.push({ page, name, cost: Number(n), note: printed === n ? "" : printed, text, does, uses: use ? { most: use.most, back: use.back } : null, orCost: or ? Number(or[1]) : null, asks: Boolean(printed && !n) });
    });
  }
  return out;
}
