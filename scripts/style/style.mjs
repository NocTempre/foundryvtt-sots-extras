/**
 * The world's style, put on every page: the colours of the rules' palette and
 * the values of the `style` setting, as custom properties over the ones in
 * styles/values.css, so every screen follows the GM's edit. The setting keeps
 * only what differs from the start. The Style window (style-app.mjs) edits it.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { RULES_SETTING, getTable } from "../rules/table-store.mjs";
import { changedStyle, styleVars, wholeStyle } from "./style-math.mjs";

/** The world setting that holds it. */
export const STYLE = "style";

/** Called on every client once a change of style is on the page. */
export const STYLE_HOOK = "sotsExtrasStyle";

/** The world's style, whole. */
export const styleOf = () => wholeStyle(/** @type {any} */ (game.settings)?.get(MODULE_ID, STYLE) ?? {});

/** @param {import("./style-math.mjs").Style} style */
export const setStyle = (style) => /** @type {any} */ (game.settings)?.set(MODULE_ID, STYLE, changedStyle(style));

/** @type {string[]} the properties set last time */
let given = [];

function apply() {
  const { style } = document.documentElement;
  for (const name of given) style.removeProperty(name);
  const now = styleOf();
  const vars = {
    ...Object.fromEntries(getTable("palette").filter((r) => r.key && r.color).map((r) => [`--sots-extras-c-${r.key}`, String(r.color)])),
    ...styleVars(now, Object.keys(changedStyle(now))),
  };
  given = Object.keys(vars);
  for (const [name, value] of Object.entries(vars)) style.setProperty(name, value);
}

/** Keeps every page in the world's style. */
export function registerStyle() {
  Hooks.once("init", () => {
    /** @type {any} */ (game.settings)?.register(MODULE_ID, STYLE, { scope: "world", config: false, type: Object, default: {} });
  });
  Hooks.once("ready", apply);
  const kept = new Set([STYLE, RULES_SETTING].map((key) => `${MODULE_ID}.${key}`));
  for (const hook of ["createSetting", "updateSetting", "deleteSetting"]) {
    Hooks.on(/** @type {any} */ (hook), (/** @type {any} */ setting) => {
      if (!kept.has(setting.key)) return;
      apply();
      Hooks.callAll(/** @type {any} */ (STYLE_HOOK));
    });
  }
}
