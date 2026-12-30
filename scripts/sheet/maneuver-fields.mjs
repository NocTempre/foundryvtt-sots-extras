/** What a Maneuver puts on its target, as fields of a board. */
import { esc, words } from "../text.mjs";
import { boughtFor, effectColumns } from "../rules/effects.mjs";
import { limitLine } from "./told.mjs";
import { int } from "../numbers.mjs";

/** @typedef {import("../rules/effects.mjs").Ready} Ready */

const t = words("Maneuver");

const word = (/** @type {string} */ key) => esc(game.i18n?.localize(`SOTS-EXTRAS.${key}`) ?? key);

/** Who a maneuver's effects are bought by, in the table's column for it. */
const BY = "maneuver";

/** What the book says no maneuver does, then the pick of what this one leaves and how long that lasts; the pick only where the table has some. */
export function putsFields(/** @type {string} */ row) {
  const list = boughtFor(BY);
  const limits = limitLine("Maneuver", "maneuver", "puts") + limitLine("Mind", "maneuver", "puts") + (row === "sorcery" ? limitLine("Sorcery", "maneuver") : "");
  if (!list.length) return limits;
  return `${limits}<div class="form-group sots-under"><label>${esc(t("Puts"))}</label><select name="puts"><option value="">${word("Pick.Off")}</option>${list.map((r) => `<option value="${esc(r.id)}" data-lasts="${r.lasts}" data-n="${r.n ?? ""}">${esc(r.name)}</option>`).join("")}</select></div>
<div class="form-group sots-under" hidden><label>${esc(t("By"))}</label><input type="number" name="putsBy" step="1" value=""></div>
<div class="form-group sots-under" hidden><label>${word("Effects.Form.Lasts")}</label><select name="putsLasts">${effectColumns().lasts.map((id) => `<option value="${id}">${word(`Rules.Choice.${id}`)}</option>`).join("")}</select></div>`;
}

/**
 * The effect the board says a maneuver puts on, as its card keeps it.
 * @param {Record<string, any>} got
 * @returns {{puts?: Ready}}
 */
export function readPuts(got) {
  const row = got.puts ? boughtFor(BY).find((r) => r.id === got.puts) : null;
  if (!row || !String(got.maneuver ?? "").trim()) return {};
  return { puts: { ...row, n: row.n === null ? null : int(got.putsBy), lasts: String(got.putsLasts || row.lasts) } };
}
