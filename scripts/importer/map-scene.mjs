/**
 * A book's map as a Foundry scene, with a pin on each place that opens its
 * journal page: what a GM gets by hand with the map as a scene's background
 * and each page dragged onto it. The pins are Foundry's own map notes, so a
 * player sees the ones whose page the GM has shown them.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { fieldsOf } from "./keep.mjs";

/** @typedef {{key: string, page: any, text: string, x: number, y: number}} Note page: the journal page it opens; x and y in points on the printed map */

/** Pixels of the scene a point of the printed map; the picture is drawn at the same scale. */
const SCALE = 2;
const ICON = "icons/svg/book.svg";
/** A pin's size in pixels, and how far above its spot it stands, in points, so the number or name printed there stays readable. */
const SIZE = 24;
const ABOVE = 14;
const PIN = "pin";

/**
 * Writes the scene, or brings the book's part of an earlier one up to date.
 * What the GM moved or renamed stays, and so does any pin the GM added.
 * @param {{id: string, book: string, name: string, src: string, width: number, height: number}} map id: what a later import knows it by; its size in points
 * @param {any} journal the journal most of its pins open
 * @param {Note[]} notes
 * @param {import("./keep.mjs").Keeper} keeper
 * @returns {Promise<any>} the Scene
 */
export async function writeMap(map, journal, notes, keeper) {
  const { id, book } = map;
  const was = /** @type {any} */ (game.scenes?.find((/** @type {any} */ s) => s.getFlag(MODULE_ID, "import")?.id === id));
  // off the navigation bar and for the GM until they show it, and seen whole: a map to point at has no walls or sight
  const scene = was ?? /** @type {any} */ (await foundry.documents.Scene.create(/** @type {any} */ ({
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
    journal: journal.id,
    flags: { [MODULE_ID]: { import: { id, book } } },
  })));
  await keeper.keep([{ doc: scene, made: !was, fields: fieldsOf({ name: map.name }) }]);
  const level = scene.initialLevel;
  if (level && !level.background?.src) await level.update({ "background.src": map.src });

  const had = new Map(scene.notes.contents.map((/** @type {any} */ n) => [n.getFlag(MODULE_ID, PIN), n]));
  const wanted = notes.map((n) => ({ key: n.key, data: { entryId: n.page.parent.id, pageId: n.page.id, text: n.text, x: Math.round(n.x * SCALE), y: Math.round((n.y - ABOVE) * SCALE) } }));
  const fresh = wanted.filter((w) => !had.has(w.key));
  const made = fresh.length ? await scene.createEmbeddedDocuments("Note", fresh.map((w) => ({ ...w.data, global: true, texture: { src: ICON }, iconSize: SIZE, flags: { [MODULE_ID]: { [PIN]: w.key } } }))) : [];
  await keeper.keep([
    ...fresh.map((w, i) => ({ doc: made[i], made: true, fields: fieldsOf(w.data) })),
    ...wanted.filter((w) => had.has(w.key)).map((w) => ({ doc: had.get(w.key), fields: fieldsOf(w.data) })),
  ]);
  return scene;
}
