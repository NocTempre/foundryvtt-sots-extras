/**
 * What the world keeps of its imports, for whoever asks: each source's last
 * import, and what the GM typed over a book's readings. It loads with the
 * module; what reads and writes the books loads with the importer (open.mjs).
 */
import { MODULE_ID } from "../sheet/pack.mjs";

/** The world setting that notes each book's last import, for the shelf. */
export const BOOKS = "books";
/** The world setting that keeps what the GM typed over the book's readings. */
export const READINGS = "readings";

/** @returns {Record<string, {at: number, art: number, foes: number, heroes: number, articles?: string[], left?: number}>} left: how many documents, where it was taken out in part */
export function books() {
  try {
    return /** @type {any} */ (game.settings?.get(MODULE_ID, BOOKS)) ?? {};
  } catch {
    return {};
  }
}

export const readings = () => /** @type {import("./readings.mjs").Reading[]} */ (/** @type {any} */ (game.settings)?.get(MODULE_ID, READINGS) ?? []);

export function registerImported() {
  Hooks.once("init", () => {
    game.settings?.register(MODULE_ID, READINGS, /** @type {any} */ ({ scope: "world", config: false, type: Array, default: [] }));
    game.settings?.register(MODULE_ID, BOOKS, /** @type {any} */ ({ scope: "world", config: false, type: Object, default: {} }));
  });
}

/** The window's id, by which Foundry finds it while it is open. */
export const IMPORTER = "sots-extras-importer";
