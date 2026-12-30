/**
 * What the world keeps of its imports, for whoever asks: each source's last
 * import, and what the GM typed over a book's readings. It loads with the
 * module; what reads and writes the books loads with the importer (open.mjs).
 */
import { MODULE_ID } from "./sheet/pack.mjs";

/** The world setting that notes each book's last import, for the shelf. */
export const BOOKS = "books";
/** The world setting that keeps what the GM typed over the book's readings. */
export const READINGS = "readings";

/** The world setting that keeps the last import's report (importer/report.mjs). */
export const REPORT = "importReport";
/** The world setting that lists the official sheets the GM saved to fill in (importer/sheet-keep.mjs). */
export const SHEETS = "officialSheets";

/** The importer's id, by which Foundry finds its window while it is open. */
export const IMPORTER = "sots-extras-importer";
/** What the id of each window that saves a hero on the official sheet starts with. */
export const SAVES = "sots-extras-official-save-";

/** @returns {Record<string, {at: number, art: number, foes: number, heroes: number, articles?: string[], left?: number}>} left: how many documents, where it was taken out in part */
export function books() {
  try {
    return /** @type {any} */ (game.settings?.get(MODULE_ID, BOOKS)) ?? {};
  } catch {
    return {};
  }
}

export const readings = () => /** @type {import("./importer/readings.mjs").Reading[]} */ (/** @type {any} */ (game.settings)?.get(MODULE_ID, READINGS) ?? []);

/** Lists the saved sheets anew in the windows that show them. */
function relist() {
  for (const app of foundry.applications.instances.values()) if (app.id.startsWith(SAVES)) void /** @type {any} */ (app).refresh();
}

export function registerImported() {
  Hooks.once("init", () => {
    game.settings?.register(MODULE_ID, READINGS, /** @type {any} */ ({ scope: "world", config: false, type: Array, default: [] }));
    game.settings?.register(MODULE_ID, BOOKS, /** @type {any} */ ({ scope: "world", config: false, type: Object, default: {} }));
    game.settings?.register(MODULE_ID, REPORT, /** @type {any} */ ({ scope: "world", config: false, type: Object, default: {} }));
    game.settings?.register(MODULE_ID, SHEETS, /** @type {any} */ ({ scope: "world", config: false, type: Object, default: { shared: false, list: [] }, onChange: relist }));
  });
}
