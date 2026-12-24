/**
 * The colours of the rules' palette as custom properties on the page, so every
 * style that marks one follows the GM's edit. A blank one, or a row taken out,
 * leaves the styles their own.
 */
import { getTable, onRules } from "./table-store.mjs";

/** @type {string[]} the properties set last time */
let given = [];

function apply() {
  const { style } = document.documentElement;
  for (const name of given) style.removeProperty(name);
  const rows = getTable("palette").filter((r) => r.key && r.color);
  given = rows.map((r) => `--sots-extras-c-${r.key}`);
  rows.forEach((r, i) => style.setProperty(given[i], String(r.color)));
}

export function registerPalette() {
  Hooks.once("ready", apply);
  onRules(apply);
}
