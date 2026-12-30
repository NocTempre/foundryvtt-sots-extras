/**
 * A book's map as a Foundry scene, with a pin on each place that opens its
 * journal page: what a GM gets by hand with the map as a scene's background
 * and each page dragged onto it. The pins are Foundry's own map notes, so a
 * player sees the ones whose page the GM has shown them.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { fieldsOf, idIn } from "./keep.mjs";
import { byKey } from "./keep-math.mjs";

/** @typedef {{key: string, page: any, text: string, x: number, y: number}} Note page: the journal page it opens; x and y in points on the printed map */

/** Pixels of the scene a point of the printed map; the picture is drawn at the same scale. */
const SCALE = 2;
const ICON = "icons/svg/book.svg";
/** A pin's size in pixels, and how far above its spot it stands, in points, so the number or name printed there stays readable. */
const SIZE = 24;
const ABOVE = 14;
const PIN = "pin";

/**
 * Puts the pins on a map's scene, or brings the book's part of them up to
 * date. What the GM moved or renamed stays, and so does any pin the GM added.
 * @param {any} scene
 * @param {Note[]} notes
 * @param {import("./keep.mjs").Keeper} keeper
 */
export async function pinMap(scene, notes, keeper) {
  const pinOf = (/** @type {any} */ n) => n.getFlag(MODULE_ID, PIN);
  const had = byKey(scene.notes.contents, pinOf);
  const wanted = notes.map((n) => ({ key: n.key, data: { entryId: n.page.parent.id, pageId: n.page.id, text: n.text, x: Math.round(n.x * SCALE), y: Math.round((n.y - ABOVE) * SCALE) } }));
  const fresh = wanted.filter((w) => !had.has(w.key));
  const made = fresh.length ? await scene.createEmbeddedDocuments("Note", fresh.map((w) => ({ ...w.data, global: true, texture: { src: ICON }, iconSize: SIZE, flags: { [MODULE_ID]: { [PIN]: w.key } } }))) : [];
  const by = byKey(made, pinOf);
  await keeper.keep([
    ...fresh.map((w) => ({ doc: by.get(w.key), made: true, fields: fieldsOf(w.data) })),
    ...wanted.filter((w) => had.has(w.key)).map((w) => ({ doc: had.get(w.key), fields: fieldsOf(w.data) })),
  ]);
}

/**
 * The book's pins on a map's scene, for another map drawn alike.
 * @param {any} scene
 * @returns {Note[]}
 */
export const pinsOn = (scene) => (scene?.notes.contents ?? []).filter((/** @type {any} */ n) => n.getFlag(MODULE_ID, PIN) && n.page).map((/** @type {any} */ n) => ({ key: n.getFlag(MODULE_ID, PIN), page: n.page, text: n.text, x: n.x / SCALE, y: n.y / SCALE + ABOVE }));

/** The scene a map was written as, by its stamp. */
export const mapOf = (/** @type {string} */ id) => /** @type {any} */ (game.scenes?.find((/** @type {any} */ s) => s.getFlag(MODULE_ID, "import")?.id === id));

/**
 * Writes the scene, or brings the book's part of an earlier one up to date.
 * @param {{id: string, book: string, name: string, src: string, width: number, height: number, as?: string}} map id: what a later import knows it by; its size in points; as: the map whose pins it has
 * @param {any} journal the journal most of its pins open, if there is one
 * @param {Note[]} notes
 * @param {import("./keep.mjs").Keeper} keeper
 * @returns {Promise<any>} the Scene
 */
export async function writeMap(map, journal, notes, keeper) {
  const { id, book, as } = map;
  const was = mapOf(id);
  // off the navigation bar and for the GM until they show it, and seen whole: a map to point at has no walls or sight
  const scene = was ?? /** @type {any} */ (await foundry.documents.Scene.create(/** @type {any} */ ({
    ...idIn(game.scenes, id),
    name: map.name,
    width: map.width * SCALE,
    height: map.height * SCALE,
    padding: 0,
    grid: { type: CONST.GRID_TYPES.GRIDLESS },
    tokenVision: false,
    navigation: false,
    // or Foundry makes it the one in play, in a world that has none in play
    active: false,
    ownership: { default: 0 },
    journal: journal?.id ?? null,
    flags: { [MODULE_ID]: { import: { id, book, ...(as ? { as } : {}) } } },
  }), { keepId: true }));
  await keeper.keep([{ doc: scene, made: !was, fields: fieldsOf({ name: map.name }) }]);
  const level = scene.initialLevel;
  if (level && !level.background?.src) await level.update({ "background.src": map.src });
  await pinMap(scene, notes, keeper);
  return scene;
}
