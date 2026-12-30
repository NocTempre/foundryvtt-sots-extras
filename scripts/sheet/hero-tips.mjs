/**
 * What each thing in the walk through making a hero means, for its hover: the
 * books' own words, as the import brought them or the GM typed them. A part of
 * a hero is told of by a row of the rules' table `heroBoxes`; an ability, a
 * faction, a Sphere or an origin by its own page or notes. What nobody has
 * told of yet says where its words come from: to the GM, who can bring them
 * in, how; to a player, whom to ask.
 */
import { getTable } from "../rules/table-store.mjs";
import { mayHold } from "../find.mjs";
import { esc, textOf, words } from "../text.mjs";
import { MODULE_ID } from "./pack.mjs";
import { noteOf, ownNote, refNote } from "./notes.mjs";

/** The parts of a hero, in the order of the table's rows. */
const BOXES = /** @type {const} */ (["profession", "ancestry", "template", "adjectives", "best", "investigative", "tier", "language", "allegiance", "general", "tracks", "threshold", "grit", "hurts", "learned", "sphere", "gear", "iconic", "wealth", "lifestyle", "name"]);

/** @typedef {typeof BOXES[number]} Box */

const t = words("Walk.Tip");
/** What stands where nothing is said yet, by what the GM can do about it. */
export const empty = (/** @type {string} */ text) => `<p class="sots-note-empty">${esc(game.user?.isGM ? text : t("AskGM"))}</p>`;

/** Plain words as a hover shows them; "" for none. */
export const plain = (/** @type {unknown} */ text) => (textOf(text).trim() ? `<p>${esc(textOf(text).trim())}</p>` : "");

/** What a part of a hero is. */
export const boxTip = (/** @type {Box} */ box) => plain(getTable("heroBoxes")[BOXES.indexOf(box)]?.text) || empty(t("NoWords"));

/** What a pick list's last choice is for: a name of one's own. */
export const customTip = () => plain(t("Custom"));

/** What an ability does: its page, or its own notes. */
export const abilityTip = (/** @type {any} */ item) => noteOf(item) ?? ownNote(item) ?? empty(game.i18n?.localize("SOTS-EXTRAS.Sheet.NoNote") ?? "");

/** What a page says, by its uuid. */
export const pageTip = (/** @type {unknown} */ ref) => refNote(ref) ?? empty(t("NoPage"));

/** What an item to pick says of itself, by the document or its line in a compendium's index. */
export const itemTip = (/** @type {any} */ item) => ownNote(item) ?? empty(t("NoNotes"));

/** What an origin is: its page, or its note. */
export const originTip = (/** @type {any} */ system) => refNote(system?.ref) ?? (plain(system?.note) || empty(t("NoNotes")));

/**
 * What a row of a rules table says of itself.
 * @param {string} table
 * @param {Record<string, unknown>} row
 */
export const rowTip = (table, row) => plain(row.text) || empty(t("NoRow", { table: game.i18n?.localize(`SOTS-EXTRAS.Rules.Table.${table}.Title`) ?? "" }));

/**
 * A row's numbers, each after its column's heading.
 * @param {string} table
 * @param {Record<string, unknown>} row
 * @param {string[]} columns
 */
export function numbersTip(table, row, columns) {
  const said = columns.filter((c) => textOf(row[c])).map((c) => `<p>${esc(game.i18n?.localize(`SOTS-EXTRAS.Rules.Table.${table}.${c}`) ?? "")}: <b>${esc(row[c])}</b></p>`);
  return said.join("") || rowTip(table, {});
}

/**
 * What an ability an origin gives does, by the hero's own copy of it.
 * @param {any} actor
 * @param {string} link a sheet key, or the uuid of the item it was copied from
 */
export function linkTip(actor, link) {
  const item = actor?.items.find((/** @type {any} */ i) => i.type.endsWith("Ability") && [i.getFlag(MODULE_ID, "key"), i.getFlag(MODULE_ID, "source")].includes(link));
  return item ? abilityTip(item) : itemTip(null);
}

/** Which part of a hero each count is of. */
const COUNTED = /** @type {Record<string, Box>} */ ({ investigative: "investigative", allies: "allegiance", enemies: "allegiance", general: "general", tracks: "tracks", languages: "language", spheres: "sphere", gear: "iconic", drives: "best" });

/** What a count is of. */
export function lineTip(/** @type {string} */ key) {
  const box = mayHold(COUNTED, key);
  return box ? boxTip(box) : "";
}

/** Which part of a hero each number the book fixes is of. */
const FIXED = /** @type {Record<string, Box>} */ ({ hitThreshold: "threshold", moraleThreshold: "threshold", grit: "grit", wealth: "wealth", repute: "lifestyle" });

/** What a number the book fixes is. */
export function fixedTip(/** @type {string} */ key) {
  const box = mayHold(FIXED, key);
  return box ? boxTip(box) : "";
}
