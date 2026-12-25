/**
 * Icons from the game-icons.net module (game-icons-net), each on a disc of the
 * colour it marks, light or dark, whichever stands out more there; on a title
 * bar, a banner or a button, which is that colour already, without the disc.
 * The rules tables keep each icon by name beside its colour (the palette's and
 * the ability groups' icon column), so the GM picks them; a full image path
 * works too. With the module off, a name draws nothing.
 */
import { groupRowsNow, paletteColor, paletteIcon, paletteRows } from "../rules/table-store.mjs";
import { STYLE_HOOK, styleOf } from "../style/style.mjs";
import { darkOf, isColor, standsOn } from "../style/style-math.mjs";
import { esc, textOf } from "../text.mjs";

const ICONS = "game-icons-net";
/** Where that module keeps them, white on black, one file an icon. */
export const ICON_FOLDER = `modules/${ICONS}/blackbackground`;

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
  return /** @type {any} */ (game).modules?.get(ICONS)?.active ? `${ICON_FOLDER}/${name}.svg` : "";
}

/** An icon as a style takes it, or empty where there is none. */
export const iconUrl = (/** @type {unknown} */ icon) => (iconSrc(icon) ? `url("${new URL(iconSrc(icon), document.baseURI).href}")` : "");

/** Gives every page each meaning's icon by its key, for the title bars (styles/frame.css). */
function wearIcons() {
  for (const { key, icon } of paletteRows()) if (key) document.documentElement.style.setProperty(`--sots-extras-icon-${key}`, iconUrl(icon));
}

/** The disc under an icon, and which of the page's two colours for words the icon takes on it. */
function discStyle(/** @type {string} */ mark, style = styleOf()) {
  // where only tokens have colours, on the grey of a field
  const color = style.tint === "tokens" ? String(style.field) : mark;
  const [light, dark] = [String(style.cream), String(style[darkOf(style)])];
  return `--sots-extras-disc: ${color}; --sots-extras-on: var(--sots-extras-c-${standsOn(color, light, dark) === light ? "cream" : darkOf(style)}); `;
}

/**
 * The icon as markup; empty where there is no icon.
 * @param {unknown} icon
 * @param {unknown} [color] what it marks, for the disc; none where it stands on that colour already
 * @param {import("../style/style-math.mjs").Style} [style] the world's, or a draft of it
 */
export function iconHtml(icon, color, style) {
  const src = iconSrc(icon);
  if (!src) return "";
  const url = new URL(src, document.baseURI).href;
  const disc = isColor(color) ? discStyle(String(color), style) : "";
  return `<span class="sots-extras-icon ${disc ? "is-disc" : ""}" style="${disc}--sots-extras-icon: url('${esc(url)}')" aria-hidden="true"></span>`;
}

/** The sheet's helper: {{sotsIcon palette="health"}} or {{sotsIcon group="Social"}}; with bare=true, no disc. */
export function registerIcons() {
  Hooks.once("ready", wearIcons);
  Hooks.on(/** @type {any} */ (STYLE_HOOK), wearIcons);
  hbs().registerHelper("sotsIcon", (/** @type {any} */ options) => {
    const { palette, group, bare } = options?.hash ?? {};
    const row = palette ? { icon: paletteIcon(String(palette)), color: paletteColor(String(palette)) } : groupRowsNow().find((r) => r.name === group);
    return new (hbs().SafeString)(iconHtml(row?.icon, bare ? "" : row?.color));
  });
}
