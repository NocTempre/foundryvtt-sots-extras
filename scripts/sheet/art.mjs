/**
 * Book art the importer took from the user's own PDF, used on the sheets: the
 * wordmark in place of the typed one, and the page's paper texture under the
 * sheet. Stored as paths in a world setting; nothing ships. Without an import
 * the sheets keep their typed wordmark and plain paper.
 */
import { MODULE_ID } from "./pack.mjs";

/** The world setting that holds the imported art's paths. */
export const ART = "art";

/** The world setting that lists every picture imported, for the art picker. */
export const LIBRARY = "library";

/** @typedef {{path: string, book: string, label: string, use: string}} Imported a picture an import took, with the book it came from */

/** @returns {Imported[]} */
export function library() {
  try {
    return /** @type {any} */ (game.settings?.get(MODULE_ID, LIBRARY)) ?? [];
  } catch {
    return [];
  }
}

/**
 * Notes a picture an import took; a second import of the same file replaces its entry.
 * @param {Imported} entry
 */
export async function addToLibrary(entry) {
  await game.settings?.set(MODULE_ID, LIBRARY, [...library().filter((e) => e.path !== entry.path), entry]);
}

/**
 * Puts a file in the world's own folder for this module.
 * @param {string} name
 * @param {string|Blob} body
 * @param {string} type
 * @param {string} [sub] a folder inside it
 * @returns {Promise<string>} its path
 */
export async function upload(name, body, type, sub = "") {
  const picker = /** @type {any} */ (foundry).applications.apps.FilePicker.implementation;
  const dir = `worlds/${game.world?.id}/${MODULE_ID}${sub ? `/${sub}` : ""}`;
  for (const at of sub ? [dir.slice(0, -sub.length - 1), dir] : [dir]) {
    try {
      await picker.createDirectory("data", at);
    } catch {
      // it is there already
    }
  }
  await picker.upload("data", dir, new File([body], name, { type }), {}, { notify: false });
  return `${dir}/${name}`;
}

/** The art the sheets use, and the scene screen for a spirit world with no picture of its own, by its use. */
export const SHEET_ART = /** @type {const} */ (["logo", "paper", "spirit"]);

/** @param {Record<string, string>|undefined} art */
function apply(art) {
  const root = document.documentElement.style;
  for (const use of SHEET_ART) {
    const path = art?.[use];
    if (path) root.setProperty(`--sots-extras-art-${use}`, `url("${foundry.utils.getRoute(path)}")`);
    else root.removeProperty(`--sots-extras-art-${use}`);
    if (path) document.body.dataset[`sotsExtrasArt${use[0].toUpperCase()}${use.slice(1)}`] = "1";
    else Reflect.deleteProperty(document.body.dataset, `sotsExtrasArt${use[0].toUpperCase()}${use.slice(1)}`);
  }
}

/** @returns {Record<string, string>} */
export function sheetArt() {
  try {
    return /** @type {any} */ (game.settings?.get(MODULE_ID, ART)) ?? {};
  } catch {
    return {};
  }
}

/** @param {Record<string, string>} art */
export async function setSheetArt(art) {
  await game.settings?.set(MODULE_ID, ART, art);
}

export function registerArt() {
  Hooks.once("init", () => {
    game.settings?.register(MODULE_ID, ART, { scope: "world", config: false, type: Object, default: {}, onChange: (v) => {
      apply(/** @type {any} */ (v));
    } });
    game.settings?.register(MODULE_ID, LIBRARY, /** @type {any} */ ({ scope: "world", config: false, type: Array, default: [] }));
  });
  Hooks.once("ready", () => {
    apply(sheetArt());
  });
}
