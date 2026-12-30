/**
 * Book art the importer took from the user's own PDF, used on the sheets: the
 * wordmark in place of the typed one, and the page's paper texture under the
 * sheet. Stored as paths in a world setting; nothing ships. Without an import
 * the sheets keep their typed wordmark and plain paper.
 */
import { MODULE_ID } from "./pack.mjs";
import { stemOf } from "./art-math.mjs";
import { STYLE_HOOK, styleOf } from "../style/style.mjs";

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
 * Notes the pictures an import took, in one save; a second import of the same picture replaces its entry, whatever type its file had.
 * @param {...Imported} entries
 */
export async function addToLibrary(...entries) {
  const taken = new Set(entries.map((e) => stemOf(e.path)));
  if (entries.length) await game.settings?.set(MODULE_ID, LIBRARY, [...library().filter((e) => !taken.has(stemOf(e.path))), ...entries]);
}

/** The world's own folder for this module: every picture an import took or a player gave is in it. */
export const ART_FOLDER = () => `worlds/${game.world?.id}/${MODULE_ID}`;

/**
 * Opens Foundry's file picker on the world's own folder, or where a picture of
 * the world is now; never in the folder of a module or of the system, where a
 * stock picture is and an update takes away what is added.
 * @param {string} current the picture there now
 * @param {(path: string) => void} callback
 */
export async function browseArt(current, callback) {
  const FilePicker = /** @type {any} */ (foundry).applications.apps.FilePicker.implementation;
  const world = `worlds/${game.world?.id}`;
  // the folder is there once a book is in
  const start = library().length ? ART_FOLDER() : world;
  await new FilePicker({ type: "image", current: current.startsWith(`${world}/`) ? current : start, callback }).browse();
}

/** @type {Map<string, Promise<unknown>>} the folders this page has made or found already, or is about to, so each is asked for once */
const ready = new Map();

/**
 * Puts a file in the world's own folder for this module.
 * @param {string} name
 * @param {string|Blob} body
 * @param {string} type
 * @param {string} [sub] a folder inside it
 * @returns {Promise<string>} its path: an optimizer may have given the file another type on its way in
 */
export async function upload(name, body, type, sub = "") {
  const picker = /** @type {any} */ (foundry).applications.apps.FilePicker.implementation;
  const dir = `${ART_FOLDER()}${sub ? `/${sub}` : ""}`;
  for (const at of sub ? [dir.slice(0, -sub.length - 1), dir] : [dir]) {
    // one that is there already is refused, and is as good
    const made = ready.get(at) ?? picker.createDirectory("data", at).catch(() => undefined);
    ready.set(at, made);
    await made;
  }
  const taken = await picker.upload("data", dir, new File([body], name, { type }), {}, { notify: false });
  // no file where there was a folder: it may be gone, and is asked for again
  if (!taken?.path) ready.clear();
  return String(taken?.path || `${dir}/${name}`);
}

/** The art the sheets use, and the scene screen for a spirit world with no picture of its own, by its use. */
export const SHEET_ART = /** @type {const} */ (["logo", "paper", "spirit"]);

/** @param {Record<string, string>|undefined} art */
function apply(art) {
  const root = document.documentElement.style;
  const plain = styleOf().pictures === "plain";
  for (const use of SHEET_ART) {
    const path = plain && use === "paper" ? "" : art?.[use];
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
  const wear = () => {
    apply(sheetArt());
  };
  Hooks.once("ready", wear);
  Hooks.on(/** @type {any} */ (STYLE_HOOK), wear);
}
