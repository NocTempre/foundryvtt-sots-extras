/**
 * The pieces an online article's Ancestry or Profession is made of: what is
 * always so for its heroes, what a spend does, its gear, its Allegiances, and
 * an ability it may swap. The designer (scripts/sheet/origin-sheet.mjs) lends
 * them to one of the GM's own.
 */

/** @typedef {import("./article.mjs").WebOp} WebOp */
/** @typedef {"always"|"spend"|"gear"|"ally"|"swap"} PieceKind */
/** @typedef {{is: PieceKind, text: WebOp, abilities?: string[]}} PieceRow abilities: for a swap, the one given up and the one taken, by their keys */
/** @typedef {{is: PieceKind, text: string, abilities: string[]}} Piece */

/**
 * @param {PieceRow[]|undefined} rows
 * @param {(op: WebOp) => any} read what an op gives
 * @returns {Piece[]}
 */
export const piecesAt = (rows, read) => (rows ?? []).map((row) => ({ is: row.is, text: String(read(row.text) ?? "").trim(), abilities: row.abilities ?? [] })).filter((piece) => piece.text);
