/**
 * What an ability gets as a hero gains it, whichever way it comes: its key and
 * role, the name an optional rule gives it, its place in the print order and
 * the page that says what it does.
 */
import { calledNow } from "../rules/option-play.mjs";
import { birthFlags } from "./abilities.mjs";
import { placeOf } from "./ability-groups.mjs";
import { sheetAbilities } from "./layout.mjs";
import { notePages } from "./notes.mjs";
import { MODULE_ID } from "./pack.mjs";

/** The blank sheet's reading order, as the compendium sorts it. */
const PRINT_ORDER = new Map(sheetAbilities(MODULE_ID).map((a, i) => [a.flags[MODULE_ID].key, (i + 1) * 100]));

/** Where an unsorted ability goes: where the ability groups table puts it, the blank sheet's until the GM changes it. */
function whereTo(/** @type {string} */ key) {
  const place = placeOf(key);
  return place ? { "sort": place.sort, "system.categoryId": place.group } : { sort: PRINT_ORDER.get(key) ?? 0 };
}

/**
 * @param {any} data an ability's data
 * @returns {Record<string, unknown>|null} what to change in it; null for one of the hero's own
 */
export function bornAs(data) {
  const flags = data.flags?.[MODULE_ID] ?? {};
  const born = flags.key === undefined ? birthFlags(data) : null;
  const key = flags.key ?? born?.key;
  if (!key) return null;
  // what it does: the imported page of its key, once; the GM relinks it on the sheet
  const page = flags.ref ? undefined : notePages().get(key);
  return { ...calledNow(key), ...(born ? { [`flags.${MODULE_ID}`]: born } : {}), ...(page ? { [`flags.${MODULE_ID}.ref`]: page } : {}), ...(data.sort ? {} : whereTo(key)) };
}
