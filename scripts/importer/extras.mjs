/**
 * What an optional or a general article brings besides foes and heroes: a
 * Profession, an ability or a Talent, told by places of its own
 * (docs/REGISTER.md), and the numbers of its rules. The printed abilities are
 * told by their sheet keys, the article's own by theirs. A list to roll on is
 * a table, a paragraph a result.
 */

import { piecesAt } from "./pieces.mjs";

/** @typedef {import("./article.mjs").WebOp} WebOp */
/**
 * @typedef {object} ExtraRow
 * @property {string} key neutral, one of a kind in its site
 * @property {"profession"|"ability"|"talent"|"sphere"|"gear"|"name"|"table"} kind what it becomes; gear is of a sorcerous kind; a name is what an optional rule calls the printed ability in `abilities`
 * @property {number} block where it stands
 * @property {WebOp} [name] what it is called; by the article's title where it has no name of its own
 * @property {WebOp[]} text what is said of it, a paragraph each
 * @property {string[]} [abilities] a Profession's, by their sheet keys
 * @property {string[]} [own] a Profession's abilities that the article brings itself, by their keys here
 * @property {string[]} [social] the Social abilities a Profession is told to take, by their sheet keys
 * @property {import("./pieces.mjs").PieceRow[]} [pieces] what the designer may lend to another
 * @property {string[]} [does] what an ability does in the rules: flags of its role (layout.mjs)
 */
/** @typedef {{key: string, kind: ExtraRow["kind"], name: string, text: string, abilities: string[], own: string[], social: string[], pieces: import("./pieces.mjs").Piece[], does: string[], misses: string[]}} Extra */

/**
 * @param {ExtraRow} row
 * @param {(op: WebOp) => any} read what an op gives
 * @param {string} title the article's
 * @returns {Extra}
 */
export function extraAt(row, read, title) {
  const said = (/** @type {WebOp} */ op) => String(read(op) ?? "").trim();
  const name = row.name ? said(row.name) : title;
  const parts = row.text.map(said);
  return {
    key: row.key,
    kind: row.kind,
    name,
    text: parts.filter(Boolean).join("\n\n"),
    abilities: row.abilities ?? [],
    own: row.own ?? [],
    social: row.social ?? [],
    pieces: piecesAt(row.pieces, read),
    does: row.does ?? [],
    misses: [...(name ? [] : ["name"]), ...(parts.every(Boolean) ? [] : ["text"])],
  };
}

/** The values the GM can check and type over. */
export const extraValues = (/** @type {Extra} */ { name, text }) => ({ name, text });

/**
 * One with the GM's words over the article's.
 * @param {Extra} read
 * @param {Record<string, unknown>} typed
 * @returns {Extra}
 */
export const typedExtra = (read, typed) => ({
  ...read,
  ...Object.fromEntries(Object.keys(extraValues(read)).filter((k) => k in typed).map((k) => [k, String(typed[k])])),
  misses: read.misses.filter((k) => !typed[k]),
});

/** What tells an article's own numbers from the entries it brings, in the list to check. */
export const numbersKey = (/** @type {string} */ article) => `${article}.numbers`;

/**
 * The numbers an article gives, with the GM's over them; one it did not yield is left out.
 * @param {Record<string, number|null>} read
 * @param {Record<string, unknown>} typed
 * @returns {Record<string, number>}
 */
export function typedNumbers(read, typed) {
  /** @type {Record<string, number>} */
  const out = {};
  for (const [key, got] of Object.entries(read)) {
    const n = key in typed ? Number(typed[key]) : got;
    if (n !== null && Number.isFinite(n)) out[key] = n;
  }
  return out;
}

/**
 * An article's text as a journal page: its headings, its lists and its paragraphs, by the element each block stood in.
 * @param {import("./article.mjs").Block[]} blocks
 * @param {(text: string) => string} esc
 */
export function pageOf(blocks, esc) {
  let html = "";
  let list = false;
  for (const { kind, text } of blocks) {
    const item = kind === "li";
    if (item !== list) html += item ? "<ul>" : "</ul>";
    list = item;
    const tag = /^h\d$/u.test(kind) ? "h2" : "p";
    html += item ? `<li>${esc(text)}</li>` : `<${tag}>${esc(text)}</${tag}>`;
  }
  return list ? `${html}</ul>` : html;
}
