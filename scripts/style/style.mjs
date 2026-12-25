/**
 * The world's style, put on every page: the colours of the rules' palette and
 * the values of the style in use (style-doc.mjs), as custom properties over the
 * ones in styles/values.css, so every screen follows the GM's edit. The Style
 * window (style-app.mjs) edits it.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { onRules, paletteRows } from "../rules/table-store.mjs";
import { lookOf, STYLE } from "./style-doc.mjs";
import { changedStyle, frameVars, markVars, saidIn, styleVars, wholeStyle } from "./style-math.mjs";

/** Called on every client once a change of style is on the page. */
export const STYLE_HOOK = "sotsExtrasStyle";

/** The world's style, whole. */
export const styleOf = () => wholeStyle(lookOf().values);

/** The frame and title a colour no row of the palette names gives a window, such as an ability group's: none for what is no plain colour. */
export const ownFrame = (/** @type {string} */ color) => frameVars({ own: color }, styleOf());

/** A colour that marks something, for what is no token. */
export const said = (/** @type {string} */ color) => (color ? saidIn(styleOf(), "", color) : "");

/** @type {string[]} the properties set last time */
let given = [];

function apply() {
  const { style } = document.documentElement;
  for (const name of given) style.removeProperty(name);
  const now = styleOf();
  const marks = Object.fromEntries(paletteRows().filter((r) => r.key && r.color).map((r) => [String(r.key), String(r.color)]));
  const vars = {
    ...markVars(marks, now),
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
  const changed = () => {
    apply();
    Hooks.callAll(/** @type {any} */ (STYLE_HOOK));
  };
  onRules(changed);
  for (const hook of ["createSetting", "updateSetting", "deleteSetting"]) {
    Hooks.on(/** @type {any} */ (hook), (/** @type {any} */ setting) => {
      if (setting.key === `${MODULE_ID}.${STYLE}`) changed();
    });
  }
}
