/**
 * The rules tables kept as Foundry's own Rollable Tables: each one a quick
 * reference shows is a table of the world, found by a flag that names it, with
 * a result for each row. A result's name and description hold the row's first
 * words and its first prose, so Foundry's own search and sheet read them; the
 * other cells are its flags, typed. table-store.mjs alone reads and writes here.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { esc } from "../text.mjs";
import { columnsOf } from "./table-schema.mjs";

/** @typedef {import("./table-schema.mjs").TableSpec} TableSpec */
/** @typedef {Record<string, any>} Row */

const FLAG = "table";
/** How long a Foundry id is. */
const ID_LENGTH = 16;
/** The class of the sheet such a table opens with (references.mjs). */
export const TABLE_SHEET = `${MODULE_ID}.ReferenceSheet`;

/** Whether a table is kept as a Rollable Table: every one a quick reference shows. */
export const isDoc = (/** @type {TableSpec|undefined} */ spec) => Boolean(spec?.reference);

/**
 * The id a rules table's Rollable Table is made with, the same each time: a
 * table taken out with its book and imported again answers the links to it.
 * @param {string} id
 */
export const docIdOf = (id) => id.padEnd(ID_LENGTH, "0").slice(0, ID_LENGTH);

/** Which rules table a Rollable Table keeps, or empty for one of the GM's own. */
export const tableOf = (/** @type {any} */ doc) => String(doc?.flags?.[MODULE_ID]?.[FLAG] ?? "");

/**
 * The world's Rollable Table for a rules table. Of several, as when the GM duplicates one, the first made.
 * @param {string} id
 * @returns {any} null while there is none
 */
export function docOf(id) {
  /** @type {any} */
  let first = null;
  for (const doc of /** @type {any[]} */ (game.tables?.contents ?? [])) if (tableOf(doc) === id && (!first || Number(doc._stats?.createdTime) < Number(first._stats?.createdTime))) first = doc;
  return first;
}

/** The columns a result's own name and description hold. */
function native(/** @type {TableSpec} */ spec) {
  const columns = columnsOf(spec);
  const prose = columns.filter((c) => c.type === "text");
  const name = columns.find((c) => c.type === "string") ?? (prose.length > 1 ? prose[0] : undefined);
  return { name: name?.key ?? "", text: prose.find((c) => c !== name)?.key ?? "" };
}

/** Prose out of the HTML a result's description is. */
function plain(/** @type {string} */ html) {
  if (!/[&<]/u.test(html)) return html;
  const box = document.createElement("template");
  box.innerHTML = html;
  return box.content.textContent;
}

/** A table's results in the order of their ranges. */
const inOrder = (/** @type {any} */ doc) => [...doc.results.contents].sort((a, b) => (a.range?.[0] ?? 0) - (b.range?.[0] ?? 0));

/** A result's row, its cells in the columns' order; one left blank holds nothing, as in any other table. */
function rowIn(/** @type {any} */ result, /** @type {TableSpec} */ spec) {
  const at = native(spec);
  const cells = {
    ...result.flags?.[MODULE_ID]?.row,
    ...(at.name ? { [at.name]: String(result.name ?? "") || null } : {}),
    ...(at.text ? { [at.text]: plain(String(result.description ?? "")) || null } : {}),
  };
  return Object.fromEntries(columnsOf(spec).filter((c) => c.key in cells).map((c) => [c.key, cells[c.key]]));
}

/**
 * A Rollable Table's rows as they are kept, blank ones too.
 * @param {any} doc
 * @param {TableSpec} spec
 * @returns {Row[]}
 */
export function rowsIn(doc, spec) {
  return inOrder(doc).map((r) => rowIn(r, spec));
}

/** A row as a result's data; every cell is named, so a changed row leaves nothing of the one before. */
function resultOf(/** @type {TableSpec} */ spec, /** @type {Row} */ row, /** @type {number} */ i) {
  const at = native(spec);
  const rest = columnsOf(spec).filter((c) => c.key !== at.name && c.key !== at.text).map((c) => [c.key, row[c.key] ?? (c.type === "list" ? [] : null)]);
  return { type: "text", name: at.name ? String(row[at.name] ?? "") : "", description: at.text ? esc(String(row[at.text] ?? "")) : "", weight: 1, range: [i + 1, i + 1], flags: { [MODULE_ID]: { row: Object.fromEntries(rest) } } };
}

const formulaOf = (/** @type {Row[]} */ rows) => `1d${Math.max(1, rows.length)}`;

/** What a Rollable Table of a rules table's rows is made of. */
export const madeOf = (/** @type {TableSpec} */ spec, /** @type {Row[]} */ rows) => ({ formula: formulaOf(rows), results: rows.map((row, i) => resultOf(spec, row, i)), flags: { [MODULE_ID]: { [FLAG]: spec.id } } });

/** The folder the tables are in, if there is one. */
const folderNow = () => /** @type {any[]} */ (game.folders?.contents ?? []).find((f) => f.type === "RollTable" && f.getFlag(MODULE_ID, "references"));

/** The folder the tables are made in; one the GM threw away is made again. */
async function folder() {
  return folderNow() ?? (await foundry.documents.Folder.create(/** @type {any} */ ({ name: game.i18n?.localize("SOTS-EXTRAS.Reference.Title"), type: "RollTable", flags: { [MODULE_ID]: { references: true } } })));
}

/**
 * What brings a table that is there to the rows it is to have.
 * @param {any} doc
 * @param {TableSpec} spec
 * @param {Row[]} rows
 * @returns {Record<string, any>[]}
 */
function changesTo(doc, spec, rows) {
  const had = inOrder(doc);
  const was = rowsIn(doc, spec);
  const wanted = rows.map((row, i) => resultOf(spec, row, i));
  const updates = wanted.flatMap((data, i) => {
    const old = had[i];
    const same = old && old.range?.[0] === i + 1 && old.range?.[1] === i + 1 && foundry.utils.equals(resultOf(spec, was[i] ?? {}, i), data);
    return !old || same ? [] : [{ _id: old.id, ...data }];
  });
  const made = wanted.slice(had.length);
  const gone = had.slice(wanted.length).map((r) => r.id);
  const on = { documentName: "TableResult", parent: doc };
  return [
    ...(doc.formula === formulaOf(rows) ? [] : [{ action: "update", documentName: "RollTable", updates: [{ _id: doc.id, formula: formulaOf(rows) }] }]),
    ...(updates.length ? [{ action: "update", ...on, updates }] : []),
    ...(made.length ? [{ action: "create", ...on, data: made }] : []),
    ...(gone.length ? [{ action: "delete", ...on, ids: gone }] : []),
  ];
}

const WRITES = {};

/**
 * Writes tables, all of them or none.
 * @param {{spec: TableSpec, rows: Row[]|null}[]} tables null takes one out of the world
 */
export const writeDocs = (tables) =>
  inTurn(WRITES, async () => {
    const level = CONST.DOCUMENT_OWNERSHIP_LEVELS;
    const fresh = tables.some(({ spec, rows }) => rows && !docOf(spec.id)) ? (await folder())?.id : null;
    const operations = tables.flatMap(({ spec, rows }) => {
      const doc = docOf(spec.id);
      if (!rows) return doc ? [{ action: "delete", documentName: "RollTable", ids: [doc.id] }] : [];
      if (doc) return changesTo(doc, spec, rows);
      const _id = docIdOf(spec.id);
      const made = madeOf(spec, rows);
      const data = {
        ...made,
        // one of the GM's own may stand there: a copy whose flag they took off
        ...(game.tables?.has(_id) ? {} : { _id }),
        name: game.i18n?.localize(`SOTS-EXTRAS.Reference.${spec.id}.Title`), folder: fresh, img: "icons/svg/book.svg",
        ownership: { default: spec.reference?.gm ? level.NONE : level.OBSERVER },
        flags: { ...made.flags, core: { sheetClass: TABLE_SHEET } },
      };
      return [{ action: "create", documentName: "RollTable", keepId: true, data: [data] }];
    });
    if (operations.length) await foundry.documents.modifyBatch(/** @type {any} */ (operations));
    // the last table taken out takes its folder with it
    const left = tables.some(({ rows }) => !rows) ? folderNow() : null;
    if (left && !left.contents.length && !left.children.length) await left.delete();
  });

/**
 * Writes the rows of one Rollable Table as its own sheet has them, blank ones too.
 * @param {any} doc
 * @param {TableSpec} spec
 * @param {(rows: Row[]) => Row[]} change given the rows as they stand when its turn comes, its own to change
 */
export const changeRows = (doc, spec, change) =>
  inTurn(WRITES, async () => {
    const operations = changesTo(doc, spec, change(foundry.utils.deepClone(rowsIn(doc, spec))));
    if (operations.length) await foundry.documents.modifyBatch(/** @type {any} */ (operations));
  });
