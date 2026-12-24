/**
 * The values a roll's Difficulty is made of, as picks on its board: each comes
 * from a table or a sheet, can be left out, and can be swapped for another of
 * its table or for one of the roller's own.
 */
import { pickField, readPick } from "../pick.mjs";
import { getTable } from "../rules/table-store.mjs";
import { signed } from "./how-math.mjs";
import { words } from "../text.mjs";
import { int } from "../numbers.mjs";

/** @typedef {import("./how-math.mjs").Row} Row */
/** @typedef {import("../pick-math.mjs").Entry} Entry */
/** @typedef {{key: string, label: string, entries: Entry[], table: Entry[], value: string, row: Row|null}} Piece table: the entries the rules give; row: what it stands at, as the card says it */

const how = words("How");

/** A value's name without the number its words end in: the list shows that itself. */
const bare = (/** @type {string} */ text) => text.replace(/^[+−-]\d+: /u, "").replace(/\s*[+−-]\s?\d+$/u, "");

/**
 * The GM's own entries for a list.
 * @param {string} key
 * @returns {Entry[]}
 */
const ownEntries = (key) => getTable("ownValues").flatMap((r, i) => (r.list === key && r.name ? [{ id: `own:${i}`, name: String(r.name), n: int(r.adds) }] : []));

/**
 * The picks for what stands now, and for what a table offers besides.
 * @param {Row[]} rows
 * @param {Record<string, {label: string, entries: Entry[], value?: string}|undefined>} tables by a row's key; value: the entry in place while no row says so
 * @returns {Piece[]}
 */
export function piecesOf(rows, tables) {
  const used = rows.filter((r) => typeof r.n === "number" && r.key);
  const keys = [...new Set([...Object.keys(tables).filter((k) => tables[k]?.entries.length), ...used.map((r) => String(r.key))])];
  return keys.map((key) => {
    const row = used.find((r) => r.key === key) ?? null;
    const table = tables[key];
    const given = table?.entries ?? [];
    const entries = [...given, ...ownEntries(key)];
    let at = table?.value ?? "";
    if (row) {
      const own = entries.find((e) => (table?.value ? e.id === table.value : e.name === bare(row.text)) && e.n === row.n);
      if (!own) entries.push({ id: "now", name: bare(row.text), n: Number(row.n) });
      at = own?.id ?? "now";
    }
    return { key, label: table?.label ?? how(`Piece.${key}`), entries, table: given, value: at, row };
  });
}

/** @param {Piece[]} pieces */
export const drawPieces = (pieces) => pieces.map((p) => pickField({ label: p.label, name: `on.${p.key}`, entries: p.entries, value: p.value })).join("");

/**
 * What the roller left in them, as rows for the sum and the card.
 * @param {Piece[]} pieces
 * @param {Record<string, any>} got
 * @returns {Row[]}
 */
export function readPieces(pieces, got) {
  return pieces.flatMap((p) => {
    const name = `on.${p.key}`;
    if (got[name] === undefined || got[name] === p.value) return p.row ? [p.row] : [];
    const picked = readPick(got, name, p.entries);
    if (picked) return [{ key: p.key, n: picked.n, text: how("Eases", { n: signed(picked.n), name: picked.name }) }];
    return p.row ? [{ key: p.key, n: 0, text: how("Off", { name: bare(p.row.text) }) }] : [];
  });
}
