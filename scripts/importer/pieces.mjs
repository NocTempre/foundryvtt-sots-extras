/**
 * The pieces an online article's Ancestry or Profession is made of: what is
 * always so for its heroes, what a spend does, its gear, its Allegiances, and
 * an ability it may swap. The designer (scripts/sheet/origin-sheet.mjs) lends
 * them to one of the GM's own.
 */

/** @typedef {import("./article.mjs").WebOp} WebOp */
/** @typedef {"always"|"spend"|"gear"|"ally"|"swap"} PieceKind */
/** @typedef {{is: PieceKind, text: WebOp, cost?: WebOp, abilities?: string[]}} PieceRow cost: what a spend costs, where the article says it; abilities: for a swap, the one given up and the one taken, by their keys */
/** @typedef {{is: PieceKind, text: string, cost: number|null, abilities: string[]}} Piece */

/**
 * @param {PieceRow[]|undefined} rows
 * @param {(op: WebOp) => any} read what an op gives
 * @returns {Piece[]}
 */
export const piecesAt = (rows, read) => (rows ?? []).map((row) => ({ is: row.is, text: String(read(row.text) ?? "").trim(), cost: row.cost ? (read(row.cost) ?? null) : null, abilities: row.abilities ?? [] })).filter((piece) => piece.text);
