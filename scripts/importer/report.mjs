/**
 * The importer's report, kept in the world until the next import: what each
 * book and site brought, what stayed as the table has it, and what was left
 * out. Its rows are plain data (docs/TABLES.md), so the book's word can be
 * taken, and the table's put back, after a reload too.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { putBack, useBook } from "./keep.mjs";
import { replaced } from "./report-math.mjs";

export const REPORT = "importReport";

/** @typedef {"wait"|"now"|"done"|"failed"|"skipped"} State wait: not begun, or stopped before its end */
/** @typedef {{id: string, label: string, state: State, n: number, why: string, done?: string[], skip?: string[]}} SourceRow n: how many entries it brought; why: what went wrong; done: of one cut short, the entries behind it, by key; skip: those the GM left unticked */
/** @typedef {import("./keep.mjs").Kept & {source: string}} KeptRow */
/** @typedef {{id: string, source: string, key: string, name: string, uuid: string, why: string}} LeftRow an entry not read in full; key: what the inspection knows it by, or empty */
/** @typedef {{at: number, sources: SourceRow[], kept: KeptRow[], left: LeftRow[]}} Report */

/** @returns {Report} */
export function report() {
  const { at = 0, sources = [], kept = [], left = [] } = /** @type {Partial<Report>} */ (game.settings?.get(MODULE_ID, REPORT) ?? {});
  return { at, sources, kept, left };
}

const save = (/** @type {Report} */ next) => game.settings?.set(MODULE_ID, REPORT, next);

/**
 * Notes what an import has done so far.
 * @param {SourceRow[]} sources
 * @param {string[]} read the sources whose rows are new
 * @param {{kept: KeptRow[], left: LeftRow[]}} fresh
 */
export async function noteReport(sources, read, fresh) {
  // of the import before, only the sources this one is about stand in the report
  const ids = new Set(sources.map((s) => s.id));
  const old = report();
  const ours = (/** @type {{source: string}} */ row) => ids.has(row.source);
  await save({ at: Date.now(), sources, kept: replaced(old.kept.filter(ours), read, fresh.kept), left: replaced(old.left.filter(ours), read, fresh.left) });
}

/**
 * Puts the book's word over the kept values, or the table's own back.
 * @param {boolean} book
 * @param {string|((row: KeptRow) => boolean)} [which] one row by its id, or those that fit; without it, all of them
 */
export async function swapKept(book, which) {
  const fits = (/** @type {KeptRow} */ row) => (typeof which === "function" ? which(row) : which === undefined || row.id === which);
  const now = report();
  const rows = [...now.kept];
  // back in the opposite order, so what two rows both changed ends as it began
  const order = book ? [...rows.keys()] : [...rows.keys()].reverse();
  try {
    for (const i of order) {
      const row = /** @type {KeptRow} */ (rows[i]);
      if (Boolean(row.back) !== book && fits(row)) rows[i] = { ...(await (book ? useBook : putBack)(row)), source: row.source };
    }
  } finally {
    // one that fails must not lose the way back of those before it
    await save({ ...now, kept: rows });
  }
}

/** Forgets the rows of a source whose import was taken out. */
export async function dropSource(/** @type {string} */ id) {
  const now = report();
  const others = (/** @type {{source: string}} */ row) => row.source !== id;
  await save({ ...now, sources: now.sources.filter((s) => s.id !== id), kept: now.kept.filter(others), left: now.left.filter(others) });
}

export function registerReport() {
  Hooks.once("init", () => {
    game.settings?.register(MODULE_ID, REPORT, /** @type {any} */ ({ scope: "world", config: false, type: Object, default: {} }));
  });
}
