/**
 * The pick list for a value that comes from a table: Off first, the table's
 * own entries, and Custom last, with a name and a number of its own. Any form
 * may use it; which inputs show follows the pick by CSS alone.
 */
import { CUSTOM, OFF, picked } from "./pick-math.mjs";
import { signed } from "./sheet/how-math.mjs";
import { esc, words } from "./text.mjs";

/** @typedef {import("./pick-math.mjs").Entry} Entry */

const t = words("Pick");

/**
 * The list as a form group. The form holds the pick under `name`, and a custom
 * entry's own under `name.label` and `name.n`.
 * @param {{label: string, name: string, entries: Entry[], value?: string|Entry|null}} list value: the entry's id, or a custom entry itself; none is Off
 */
export function pickField({ label, name, entries, value = OFF }) {
  const own = value && typeof value === "object" ? value : null;
  const now = own ? CUSTOM : value || OFF;
  const option = (/** @type {string} */ id, /** @type {string} */ text, n = 0) => `<option value="${esc(id)}" data-n="${n}" ${id === now ? "selected" : ""}>${esc(text)}</option>`;
  return `<div class="form-group sots-pick"><label>${esc(label)}</label><div class="form-fields"><select name="${esc(name)}">${option(OFF, t("Off"))}${entries.map((e) => option(e.id, `${e.name} (${signed(e.n)})`, e.n)).join("")}${option(CUSTOM, t("Custom"))}</select><input class="sots-pick-own" type="text" name="${esc(name)}.label" value="${esc(own?.name ?? "")}" placeholder="${esc(t("Name"))}" aria-label="${esc(t("Name"))}"><input class="sots-pick-own" type="number" step="1" name="${esc(name)}.n" value="${esc(own?.n ?? 0)}" aria-label="${esc(t("Number"))}"></div></div>`;
}

/**
 * What was picked; null for Off.
 * @param {Record<string, any>} got the form's values
 * @param {string} name
 * @param {Entry[]} entries
 * @returns {Entry|null}
 */
export const readPick = (got, name, entries) => picked({ pick: got[name], label: got[`${name}.label`], n: got[`${name}.n`] }, entries, t("Custom"));
