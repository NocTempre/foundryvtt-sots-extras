/**
 * The styles there are, and the one in the world's socket. A style is a
 * Rollable Table marked as one, so Foundry's own list, copies, folders and
 * exports work on it. The two the module ships are code: nobody can spoil or
 * delete them, and a change to one is saved as a table of the GM's own.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { changeRows, madeOf, rowsIn, tableOf } from "../rules/table-docs.mjs";
import SPEC from "../rules/tables/style.mjs";
import { FOUNDRY, SIZES } from "./style-math.mjs";

/** The world setting that says which style is in use: `used` is a shipped one's key or a table's id. */
export const STYLE = "style";
/** The sheet such a table opens with (style-app.mjs). */
export const STYLE_SHEET = `${MODULE_ID}.StyleSheet`;
/** The styles the module ships, by key: ours is the start itself, the other what differs from it. */
export const SHIPPED = /** @type {Record<string, Record<string, string|number>>} */ ({ "": {}, "foundry": FOUNDRY });

/** @typedef {{values: Record<string, string|number>, icons: Record<string, string>}} Look what a style says, by the key of the value */

/** Whether a Rollable Table is a style. */
export const isStyle = (/** @type {any} */ doc) => tableOf(doc) === SPEC.id;

/** A style's table by its id; undefined for a shipped one, and for a table that is gone or no style. */
export function styleDoc(/** @type {string} */ id) {
  const doc = /** @type {any} */ (game.tables)?.get(id);
  return doc && isStyle(doc) ? doc : undefined;
}

/** Every style of the world's own, by name. */
export const ownStyles = () => /** @type {any[]} */ (game.tables?.contents ?? []).filter(isStyle).toSorted((a, b) => a.name.localeCompare(b.name, game.i18n?.lang));

const inSocket = () => String(/** @type {any} */ (game.settings)?.get(MODULE_ID, STYLE)?.used ?? "");

/** Whether the table in the socket is gone. */
export const isGone = () => !(inSocket() in SHIPPED) && !styleDoc(inSocket());

/** The style in use; ours while the table in the socket is gone, so one brought back is in use again. */
export const usedStyle = () => (isGone() ? "" : inSocket());

export const useStyle = (/** @type {string} */ id) => /** @type {any} */ (game.settings)?.set(MODULE_ID, STYLE, { used: id });

/** Which shipped style one began as. */
export const baseOf = (/** @type {string} */ id) => {
  if (id in SHIPPED) return id;
  const from = String(styleDoc(id)?.getFlag(MODULE_ID, "from") ?? "");
  return from in SHIPPED ? from : "";
};

/**
 * What a style says; nothing for one that is not there.
 * @param {string} [id] the one in use where none is named
 * @returns {Look}
 */
export function lookOf(id = usedStyle()) {
  if (id in SHIPPED) return { values: SHIPPED[id] ?? {}, icons: {} };
  const doc = styleDoc(id);
  const rows = doc ? rowsIn(doc, SPEC).filter((r) => r.key) : [];
  return {
    values: Object.fromEntries(rows.filter((r) => r.value !== null && r.value !== undefined).map((r) => [r.key, r.key in SIZES ? Number(r.value) : r.value])),
    icons: Object.fromEntries(rows.filter((r) => r.icon).map((r) => [r.key, r.icon])),
  };
}

/** A look as a style's rows. */
const rowsFor = (/** @type {Look} */ { values, icons }) => [...new Set([...Object.keys(values), ...Object.keys(icons)])].map((key) => ({ key, value: key in values ? String(values[key]) : null, icon: icons[key] ?? null }));

/**
 * Writes a look in a style's table, or in a new one.
 * @param {Look} look only what is not as the module starts it
 * @param {{doc?: any, name: string, from: string, img?: string}} as doc: the table to write in; name, from, img: a new one's
 * @returns {Promise<string>} the table's id
 */
export async function writeStyle(look, { doc, name, from, img }) {
  const rows = rowsFor(look);
  if (doc) {
    await changeRows(doc, SPEC, () => rows);
    return doc.id;
  }
  // every seat wears it, and only the GM finds it in the list
  const made = await foundry.documents.RollTable.create(/** @type {any} */ (foundry.utils.mergeObject(madeOf(SPEC, rows), { name, ...(img ? { img } : {}), ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE }, flags: { core: { sheetClass: STYLE_SHEET }, [MODULE_ID]: { from } } })));
  return String(/** @type {any} */ (made)?.id ?? "");
}
