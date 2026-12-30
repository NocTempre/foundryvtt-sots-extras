/**
 * An adventure's title scene, its scene 0: the book's cover behind it, the
 * heroes' portraits along its foot, and the book's Starting the Game
 * questions, each with the answer the table gave. It is a Scene of the
 * adventure like any other, so Foundry's navigation, the scene screen and the
 * scene map find it the same way; the questions and answers live in its flag,
 * where the GM edits them.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { sceneDocs } from "./scenes.mjs";
import { TITLE_N, isTitle } from "./scene-flag.mjs";

/**
 * @param {any} journal the adventure's journal
 * @returns {any} its title scene, if it has one
 */
export const titleScene = (journal) => sceneDocs(journal).find((s) => isTitle(s.getFlag(MODULE_ID, "adventure"))) ?? null;

/**
 * An adventure's title scene, made where it has none. It leads on to the first scene, which the screen offers as it offers any scene's leads.
 * @param {any} journal the adventure's journal
 * @param {string} book the book's id
 * @param {string} title
 * @param {import("./scene-flag.mjs").Question[]} [start] its questions
 * @param {{_id?: string}} [id] the id to make it with; by default one of Foundry's
 * @returns {Promise<{scene: any, made: boolean, outs: number[], page: string|null}>} outs: where it leads; page: the journal's cover page
 */
export async function titleFor(journal, book, title, start = [], id = {}) {
  const was = titleScene(journal);
  const first = Math.min(...sceneDocs(journal).map((s) => Number(s.getFlag(MODULE_ID, "adventure").n)).filter((n) => n > TITLE_N));
  const outs = Number.isFinite(first) ? [first] : [];
  // the journal's cover page goes with the scene, as a chapter page goes with its scene
  const page = journal.pages.find((/** @type {any} */ p) => p.getFlag(MODULE_ID, "page") === "cover")?.id ?? null;
  if (was) return { scene: was, made: false, outs, page };
  const flag = { journal: journal.id, book, n: TITLE_N, from: 0, page: "", sections: [], readaloud: [], outs, ins: [], leads: true, kind: "", start };
  // in the folder of the adventure's scenes, where the import made one
  const folder = game.folders?.find((/** @type {any} */ f) => f.type === "Scene" && f.getFlag(MODULE_ID, "book") === book && f.getFlag(MODULE_ID, "scene") == null);
  // like the book's scenes: off the navigation bar until its adventure runs, for the GM, seen whole
  const scene = await foundry.documents.Scene.create(/** @type {any} */ ({ ...id, name: title, tokenVision: false, folder: folder?.id ?? null, navigation: false, ownership: { default: 0 }, journal: journal.id, journalEntryPage: page, flags: { [MODULE_ID]: { adventure: flag } } }), { keepId: true });
  return { scene, made: true, outs, page };
}

/**
 * A title scene for an adventure begun by hand: no cover and no questions
 * yet, for the GM to add on the screen.
 * @param {any} journal
 */
export async function newTitle(journal) {
  await titleFor(journal, String(journal.getFlag(MODULE_ID, "adventure")), String(journal.name));
}

/**
 * Writes the title scene's questions back, after the GM answered, added or took one away.
 * @param {any} scene
 * @param {import("./scene-flag.mjs").Question[]} start
 */
export async function setQuestions(scene, start) {
  // an array is written whole, so a question taken away is gone
  await scene.update({ [`flags.${MODULE_ID}.adventure.start`]: start });
}
