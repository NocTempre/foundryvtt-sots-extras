/**
 * Everything the Style window changes, as one flat record: the rules' palette
 * and the ability groups' colours and icons, the world's style, and its
 * pictures. Reads them from their homes and puts them back there.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { setSheetArt, sheetArt } from "../sheet/art.mjs";
import { getTable, seedOf } from "../rules/table-store.mjs";
import { setRules } from "../rules/rules.mjs";
import { setStyle, styleOf } from "./style.mjs";
import { START } from "./style-math.mjs";

/** The world setting that holds the picture behind GUMSHOE's sheets (scripts/gumshoe/configure.mjs). */
const BACKDROP = "themeArt";

/** @typedef {Record<string, string|number>} Draft `<key>` a palette colour or a value of the style, `group-<key>` an ability group's colour, `icon-<either>` its icon, `art-<where>` a picture's path */

/** @typedef {Record<string, any>} Row a row of the rules' tables */

/** An ability group's key in a draft. */
export const groupKey = (/** @type {Row} */ row) => `group-${row.key ?? row.name}`;

/**
 * Rows' colours and icons, by the key each has in a draft.
 * @param {Row[]} rows
 * @param {(row: Row) => string} keyOf
 * @returns {Draft}
 */
const marksOf = (rows, keyOf) => Object.fromEntries(rows.flatMap((r) => [[keyOf(r), String(r.color ?? "")], [`icon-${keyOf(r)}`, String(r.icon ?? "")]]));

const paletteKey = (/** @type {Row} */ row) => String(row.key);

/** What everything starts as; the pictures start with none. */
export const startingDraft = () => ({ ...START, ...marksOf(seedOf("palette"), paletteKey), ...marksOf(seedOf("abilityGroups"), groupKey) });

/** Everything as the world has it now. A row the palette lacks is as it starts. */
export function worldDraft() {
  const { logo = "", paper = "" } = sheetArt();
  return /** @type {Draft} */ ({
    ...styleOf(),
    ...marksOf([...seedOf("palette"), ...getTable("palette")], paletteKey),
    ...marksOf(getTable("abilityGroups"), groupKey),
    "art-logo": logo,
    "art-paper": paper,
    "art-backdrop": /** @type {any} */ (game.settings)?.get(MODULE_ID, BACKDROP) ?? "",
  });
}

/** The keys of the values that differ. */
export const changedKeys = (/** @type {Draft} */ now, /** @type {Draft} */ before) => Object.keys(now).filter((key) => now[key] !== before[key]);

/**
 * Rows with a draft's colours and icons in them.
 * @param {Row[]} rows
 * @param {(row: Row) => string} keyOf
 * @param {Draft} draft
 */
const marked = (rows, keyOf, draft) => rows.map((r) => ({ ...r, color: draft[keyOf(r)] || null, icon: draft[`icon-${keyOf(r)}`] || null }));

/** Puts a draft in the world: each home is written only where the draft changes it. */
export async function saveDraft(/** @type {Draft} */ draft) {
  const changed = new Set(changedKeys(draft, worldDraft()));
  const had = getTable("palette");
  const palette = [...had, ...seedOf("palette").filter((r) => !had.some((x) => x.key === r.key))];
  const groups = getTable("abilityGroups");
  const touches = (/** @type {Row[]} */ rows, /** @type {typeof groupKey} */ keyOf) => rows.some((r) => changed.has(keyOf(r)) || changed.has(`icon-${keyOf(r)}`));
  /** @type {Record<string, unknown[]>} */
  const tables = {};
  if (touches(palette, paletteKey)) tables.palette = marked(palette, paletteKey, draft);
  if (touches(groups, groupKey)) tables.abilityGroups = marked(groups, groupKey, draft);
  if (Object.keys(tables).length > 0) await setRules({}, tables);
  if (Object.keys(START).some((key) => changed.has(key))) await setStyle(draft);
  if (changed.has("art-logo") || changed.has("art-paper")) await setSheetArt({ ...sheetArt(), logo: `${draft["art-logo"]}`, paper: `${draft["art-paper"]}` });
  if (changed.has("art-backdrop")) await game.settings?.set(MODULE_ID, BACKDROP, String(draft["art-backdrop"]));
}
