import { MODULE_ID } from "./sheet/pack.mjs";

/**
 * What one of the module's buttons in Foundry's settings opens: the way to a
 * window for a file that window itself is built on.
 * @param {"rules"|"importer"} key
 * @returns {any}
 */
export const menuOf = (key) => game.settings?.menus.get(`${MODULE_ID}.${key}`)?.type;
