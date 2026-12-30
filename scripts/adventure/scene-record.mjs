/**
 * What a Scene keeps of its beats, their clues and the paths between them, and
 * the one way each changes: scene by scene in turn, so two quick changes both
 * stay. A clue stands in one beat of one scene of its adventure, the scene its
 * own item names, and is filed in that scene's folder.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { beatsOf, waysIn } from "./beats.mjs";
import { CLUE, keyOf } from "./clue.mjs";
import { homes } from "./scene-flag.mjs";
import { flagOf } from "./scene-names.mjs";
import { folderFor } from "./scenes.mjs";

/** @typedef {import("./beats.mjs").Beat} Beat */
/** @typedef {import("./ways.mjs").Way} Way */
/** @typedef {{beats: Beat[], ways: Way[]}} Held */
/** @typedef {(now: Held, scene: any) => {beats?: Beat[], ways?: Way[]}} Change what is left out of the answer stays */

/**
 * Does something once every change before it to these scenes is saved, and holds back those after it.
 * @template T
 * @param {any[]} scenes
 * @param {() => Promise<T>} run
 * @returns {Promise<T>}
 */
const inTurns = (scenes, run) => scenes.toSorted((a, b) => (a.id < b.id ? -1 : 1)).reduceRight((/** @type {() => Promise<T>} */ next, scene) => () => inTurn(scene, next), run)();

/** What to write on a Scene for it to hold what a change makes of it; null where that is what it holds. */
function updateOf(/** @type {any} */ scene, /** @type {Change} */ change) {
  const a = flagOf(scene);
  if (!a) return null;
  const now = { beats: beatsOf(a), ways: waysIn(a) };
  const { beats = now.beats, ways = now.ways } = change(now, scene);
  const update = {
    ...(foundry.utils.equals(beats, now.beats) ? {} : { [`flags.${MODULE_ID}.adventure.sections`]: beats }),
    ...(foundry.utils.equals(ways, now.ways) ? {} : { [`flags.${MODULE_ID}.adventure.ways`]: ways }),
  };
  return Object.keys(update).length ? { _id: scene.id, ...update } : null;
}

/**
 * Changes the beats and paths of some Scenes, all in one write.
 * @param {any[]} scenes
 * @param {Change} change
 */
export const editScenes = (scenes, change) => inTurns(scenes, async () => {
  const updates = scenes.map((s) => updateOf(s, change)).filter(Boolean);
  if (updates.length) await foundry.documents.Scene.updateDocuments(/** @type {any} */ (updates));
});

/** Changes the beats and paths of one Scene. */
export const editScene = (/** @type {any} */ scene, /** @type {Change} */ change) => editScenes([scene], change);

/** The Scenes of an adventure, by the name it goes by. */
export const scenesIn = (/** @type {string} */ book) => (book ? /** @type {any[]} */ (game.scenes?.contents ?? []).filter((s) => flagOf(s)?.book === book) : []);

/**
 * The folder of a scene's clues, made once, inside its adventure's.
 * @param {any} scene any scene of the adventure
 * @param {boolean} loose for a clue in no scene: the adventure's own
 */
async function clueFolder(scene, loose) {
  const a = flagOf(scene);
  const label = String(game.journal?.contents.find((j) => j.id === a.journal)?.name ?? a.book);
  const root = await folderFor("Item", a.book, game.i18n?.format("SOTS-EXTRAS.Clue.Folder", { book: label }) ?? label, { kind: "clues" });
  return loose ? root : folderFor("Item", a.book, String(scene.name), { scene: Number(a.n), parent: root, kind: "clues" });
}

/**
 * Puts a world Clue in a scene of its adventure, or in none: the beats of
 * every scene, the scene its item names and its folder, in one write.
 * @param {any} clue
 * @param {{n?: number|null, beat?: string, behind?: string}} [at] n: the scene, null for none, left out for the one the clue names; beat: else the one it is in, else the first, else a new one; behind: the clue it follows, by key
 */
export async function placeClue(clue, { n, beat = "", behind = "" } = {}) {
  if (clue?.type !== CLUE || clue.parent || clue.pack) return;
  const scenes = scenesIn(String(clue.system.book));
  await inTurns(scenes, async () => {
    const to = n === undefined ? clue.system.scene : n;
    const home = scenes.find((s) => Number(flagOf(s).n) === to);
    const beats = homes(scenes.map((s) => ({ n: Number(flagOf(s).n), title: String(s.name), beats: beatsOf(flagOf(s)) })), keyOf(clue), { n: to, beat, behind }, () => foundry.utils.randomID());
    const updates = beats.flatMap((next, i) => (next ? [{ _id: scenes[i].id, [`flags.${MODULE_ID}.adventure.sections`]: next }] : []));
    const moves = clue.system.scene !== to;
    // a clue that stays in its scene stays in the folder the GM put it in
    const folder = scenes.length && (moves || n === undefined || !clue.folder) ? await clueFolder(home ?? scenes[0], !home) : null;
    const own = { ...(moves ? { "system.scene": to } : {}), ...(folder && folder.id !== clue.folder?.id ? { folder: folder.id } : {}) };
    const operations = [
      ...(updates.length ? [{ action: "update", documentName: "Scene", updates }] : []),
      ...(Object.keys(own).length ? [{ action: "update", documentName: "Item", updates: [{ _id: clue.id, ...own }] }] : []),
    ];
    if (operations.length) await foundry.documents.modifyBatch(/** @type {any} */ (operations));
  });
}
