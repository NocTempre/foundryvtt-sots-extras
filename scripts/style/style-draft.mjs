/**
 * Everything the Style window changes, as one flat record: a style's colours,
 * icons and values, and the world's pictures. Reads them from their homes and
 * puts them back there.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { setSheetArt, SHEET_ART, sheetArt } from "../sheet/art.mjs";
import { iconSrc } from "../sheet/icons.mjs";
import { groupKey, groupRowsNow, paletteRows, seedOf } from "../rules/table-store.mjs";
import { baseOf, lookOf, styleDoc, writeStyle } from "./style-doc.mjs";
import { START, wholeStyle } from "./style-math.mjs";

/** The world setting that holds the picture behind GUMSHOE's sheets (scripts/gumshoe/configure.mjs). */
const BACKDROP = "themeArt";

/** @typedef {Record<string, string|number>} Draft `<key>` a palette colour or a value of the style, `group-<key>` an ability group's colour, `icon-<either>` its icon, `art-<where>` a picture's path */

/** @typedef {Record<string, any>} Row a row of the rules' tables */

const isArt = (/** @type {string} */ key) => key.startsWith("art-");
const isIcon = (/** @type {string} */ key) => key.startsWith("icon-");

/**
 * Rows' colours and icons, by the key each has in a draft.
 * @param {Row[]} rows
 * @param {(row: Row) => string} keyOf
 * @returns {Draft}
 */
const marksOf = (rows, keyOf) => Object.fromEntries(rows.flatMap((r) => [[keyOf(r), String(r.color ?? "")], [`icon-${keyOf(r)}`, String(r.icon ?? "")]]));

/** All a style gives this world, whole. */
function styleIn(/** @type {string} */ id) {
  const look = lookOf(id);
  return /** @type {Draft} */ ({ ...wholeStyle(look.values), ...marksOf(paletteRows(look), (r) => String(r.key)), ...marksOf(groupRowsNow(look), groupKey) });
}

/** The world's pictures. */
function pictures() {
  const art = sheetArt();
  return /** @type {Draft} */ ({
    ...Object.fromEntries(SHEET_ART.map((use) => [`art-${use}`, art[use] ?? ""])),
    "art-backdrop": /** @type {any} */ (game.settings)?.get(MODULE_ID, BACKDROP) ?? "",
  });
}

/** What a style and the pictures are now. */
export const draftOf = (/** @type {string} */ id) => ({ ...styleIn(id), ...pictures() });

/** What the shipped style one began as gives; a group of the GM's own and the pictures have no such start. */
export function startOf(/** @type {string} */ id) {
  const known = new Set([...Object.keys(START), ...seedOf("palette").map((r) => String(r.key)), ...seedOf("abilityGroups").map(groupKey)]);
  return /** @type {Draft} */ (Object.fromEntries(Object.entries(styleIn(baseOf(id))).filter(([key]) => known.has(key.replace(/^icon-/u, "")))));
}

/** The keys of the values that differ. */
export const changedKeys = (/** @type {Draft} */ now, /** @type {Draft} */ before) => Object.keys(now).filter((key) => now[key] !== before[key]);

/** Whether a draft changes the look of a style, and not only the pictures. */
export const restyles = (/** @type {Draft} */ draft, /** @type {string} */ id) => changedKeys(draft, draftOf(id)).some((key) => !isArt(key));

/**
 * Puts a draft in the world, each home only where the draft changes it. What
 * a style says of an ability group this world does not have stays in it.
 * @param {Draft} draft
 * @param {string} id the style it was made from
 * @param {string} name what a new table is called, where that is a shipped one
 * @returns {Promise<string>} the style that now has it
 */
export async function saveDraft(draft, id, name) {
  const changed = new Set(changedKeys(draft, draftOf(id)));
  if (SHEET_ART.some((use) => changed.has(`art-${use}`))) await setSheetArt({ ...sheetArt(), ...Object.fromEntries(SHEET_ART.map((use) => [use, String(draft[`art-${use}`])])) });
  if (changed.has("art-backdrop")) await game.settings?.set(MODULE_ID, BACKDROP, String(draft["art-backdrop"]));
  if ([...changed].every(isArt)) return id;
  const was = lookOf(id);
  const ours = styleIn("");
  const differs = Object.entries(draft).filter(([key, value]) => !isArt(key) && value !== (ours[key] ?? ""));
  const strange = (/** @type {Record<string, string|number>} */ from) => Object.fromEntries(Object.entries(from).filter(([key]) => !(key in draft)));
  const look = {
    values: { ...strange(was.values), ...Object.fromEntries(differs.filter(([key]) => !isIcon(key))) },
    icons: /** @type {Record<string, string>} */ ({ ...strange(was.icons), ...Object.fromEntries(differs.filter(([key]) => isIcon(key)).map(([key, icon]) => [key.slice("icon-".length), icon])) }),
  };
  return writeStyle(look, { doc: styleDoc(id), name, from: baseOf(id), img: iconSrc("palette") });
}
