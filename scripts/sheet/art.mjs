/**
 * Book art the importer took from the user's own PDF, used on the sheets: the
 * wordmark in place of the typed one, and the page's paper texture under the
 * sheet. Stored as paths in a world setting; nothing ships. Without an import
 * the sheets keep their typed wordmark and plain paper.
 */
import { MODULE_ID } from "./pack.mjs";

/** The world setting that holds the imported art's paths. */
export const ART = "art";

/** The art the sheets use, by its use. */
export const SHEET_ART = /** @type {const} */ (["logo", "paper"]);

/** @param {Record<string, string>|undefined} art */
function apply(art) {
  const root = document.documentElement.style;
  for (const use of SHEET_ART) {
    const path = art?.[use];
    if (path) root.setProperty(`--sots-extras-art-${use}`, `url("${foundry.utils.getRoute(path)}")`);
    else root.removeProperty(`--sots-extras-art-${use}`);
    if (path) document.body.dataset[`sotsExtrasArt${use[0].toUpperCase()}${use.slice(1)}`] = "1";
    else delete document.body.dataset[`sotsExtrasArt${use[0].toUpperCase()}${use.slice(1)}`];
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
    game.settings?.register(MODULE_ID, ART, { scope: "world", config: false, type: Object, default: {}, onChange: (v) => apply(/** @type {any} */ (v)) });
  });
  Hooks.once("ready", () => apply(sheetArt()));
}
