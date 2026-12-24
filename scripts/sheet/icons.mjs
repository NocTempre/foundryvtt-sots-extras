/**
 * Icons from the game-icons.net module (game-icons-net), drawn as masks in
 * the colour of what they mark. The rules tables keep each icon by name (the
 * palette's and the ability groups' icon column), so the GM picks them; a
 * full image path works too. With the module off, a name draws nothing.
 */
import { getTable, paletteIcon } from "../rules/table-store.mjs";
import { esc, textOf } from "../text.mjs";

const ICONS = "game-icons-net";

/** Foundry's Handlebars, a global of its page */
const hbs = () => /** @type {any} */ (globalThis).Handlebars;

/**
 * An icon's address: a path as given, a name from the module while it is on, else none.
 * @param {unknown} icon
 */
export function iconSrc(icon) {
  const name = textOf(icon).trim();
  if (!name) return "";
  if (/[/.]/u.test(name)) return name;
  return /** @type {any} */ (game).modules?.get(ICONS)?.active ? `modules/${ICONS}/blackbackground/${name}.svg` : "";
}

/**
 * The icon as markup: a span masked by the picture, filled with the row's colour.
 * @param {string} src
 */
const mark = (src) => {
  const url = new URL(src, document.baseURI).href;
  return new (hbs().SafeString)(`<span class="sots-extras-icon" style="--sots-extras-icon: url('${esc(url)}')" aria-hidden="true"></span>`);
};

/**
 * The same markup for a window built from strings; empty where there is no icon.
 * @param {unknown} icon
 */
export const iconHtml = (icon) => (iconSrc(icon) ? String(mark(iconSrc(icon))) : "");

/** The sheet's helper: {{sotsIcon palette="health"}} or {{sotsIcon group="Social"}}. */
export function registerIcons() {
  hbs().registerHelper("sotsIcon", (/** @type {any} */ options) => {
    const { palette, group } = options?.hash ?? {};
    const icon = palette ? paletteIcon(String(palette)) : getTable("abilityGroups").find((r) => r.name === group)?.icon;
    const src = iconSrc(icon);
    return src ? mark(src) : "";
  });
}
