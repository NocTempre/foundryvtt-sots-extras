/**
 * An Ancestry as an online article prints it, for heroes who are not human:
 * its name, the abilities it grants, the ability of its own, what is said of
 * it and its people as an Allegiance. Each thing has a place of its own
 * (docs/REGISTER.md); the printed abilities are told by their sheet keys.
 */

import { piecesAt } from "./pieces.mjs";

/** @typedef {import("./article.mjs").WebOp} WebOp */
/**
 * @typedef {object} AncestryRow
 * @property {string} key neutral, one of a kind in its site
 * @property {number} block where its name stands
 * @property {string[]} abilities the printed abilities it grants, by their sheet keys
 * @property {string[]} [forbidden] those its heroes may not have
 * @property {{name: WebOp, text: WebOp[]}} own the ability of its own
 * @property {WebOp[]} [stands] what its own ability and each printed one stand for in this people, in that order
 * @property {import("./pieces.mjs").PieceRow[]} [pieces] what the designer may lend to another
 * @property {WebOp[]} note what is said of it, a paragraph each
 * @property {WebOp[]} [faction] what is said of its people as an Allegiance
 */
/** @typedef {{key: string, name: string, ability: string, abilities: string[], forbidden: string[], text: string[], stands: string[], pieces: import("./pieces.mjs").Piece[], note: string, faction: string[], misses: string[]}} Ancestry */

/**
 * @param {AncestryRow} row
 * @param {(op: WebOp) => any} read what an op gives
 * @returns {Ancestry}
 */
export function ancestryAt(row, read) {
  /** @type {string[]} */
  const misses = [];
  const get = (/** @type {WebOp} */ op, /** @type {string} */ field) => {
    const got = String(read(op) ?? "").trim();
    if (!got && !misses.includes(field)) misses.push(field);
    return got;
  };
  const words = (/** @type {WebOp[]|undefined} */ ops, /** @type {string} */ field) => (ops ?? []).map((op) => get(op, field)).filter(Boolean);
  return {
    key: row.key,
    name: get({ op: "name" }, "name"),
    ability: get(row.own.name, "ability"),
    abilities: row.abilities,
    forbidden: row.forbidden ?? [],
    text: words(row.own.text, "ability"),
    stands: (row.stands ?? []).map((op) => String(read(op) ?? "").trim()),
    pieces: piecesAt(row.pieces, read),
    note: words(row.note, "note").join("\n\n"),
    faction: words(row.faction, "faction"),
    misses,
  };
}

/** The values the GM can check and type over. */
export const ancestryValues = (/** @type {Ancestry} */ { name, ability, note }) => ({ name, ability, note });

/**
 * An Ancestry with the GM's words over the article's.
 * @param {Ancestry} read
 * @param {Record<string, unknown>} typed
 * @returns {Ancestry}
 */
export const typedAncestry = (read, typed) => ({
  ...read,
  ...Object.fromEntries(Object.keys(ancestryValues(read)).filter((k) => k in typed).map((k) => [k, String(typed[k])])),
  misses: read.misses.filter((k) => !typed[k]),
});
