/**
 * An adventure's title scene, its scene 0: the book's cover behind it, the
 * heroes' portraits along its foot, and the book's Starting the Game
 * questions, each with the answer the table gave. It is a Scene of the
 * adventure like any other, so Foundry's navigation, the scene screen and the
 * scene map find it the same way; the questions and answers live in its flag,
 * where the GM edits them.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { fieldsOf, Keeper } from "../importer/keep.mjs";
import { sceneDocs } from "./scenes.mjs";
import { TITLE_N, isTitle, mergeQuestions, questionsOf } from "./scene-flag.mjs";

/**
 * @param {any} journal the adventure's journal
 * @returns {any} its title scene, if it has one
 */
export const titleScene = (journal) => sceneDocs(journal).find((s) => isTitle(s.getFlag(MODULE_ID, "adventure"))) ?? null;

/**
 * A scene's questions as an import keeps them: by what they ask, whatever has been answered.
 * @param {import("./scene-flag.mjs").Question[]} start
 * @returns {import("../importer/keep.mjs").Field}
 */
function asked(start) {
  const key = `flags.${MODULE_ID}.adventure.start`;
  return { key, change: { [key]: start }, read: (s) => questionsOf(s.flags?.[MODULE_ID]?.adventure?.start).map((q) => q.text) };
}

/**
 * Writes an adventure's title scene, or brings the book's part of it up to
 * date: its name, the cover behind it and the questions. What the table
 * answered stays, and so does what the GM changed by hand.
 * @param {any} journal the adventure's journal
 * @param {{id: string, label: string}} book
 * @param {{title: string, questions: string[], cover: string}} from
 * @param {Keeper} [keeper] lists what was left as the GM has it
 * @returns {Promise<any>} the Scene
 */
export async function writeTitle(journal, book, { title, questions, cover }, keeper = new Keeper()) {
  const was = titleScene(journal);
  const had = /** @type {any} */ (was?.getFlag(MODULE_ID, "adventure"));
  const start = mergeQuestions(questions, questionsOf(had?.start));
  // it leads on to the book's first scene, which the screen offers as it offers any scene's leads
  const first = Math.min(...sceneDocs(journal).map((s) => Number(s.getFlag(MODULE_ID, "adventure").n)).filter((n) => n > TITLE_N));
  const outs = Number.isFinite(first) ? [first] : [];
  const flag = { journal: journal.id, book: book.id, n: TITLE_N, from: 0, page: "", sections: [], readaloud: [], cast: [], foes: [], outs, ins: [], leads: true, kind: "", start };
  // the journal's cover page goes with the scene, as a chapter page goes with its scene
  const page = journal.pages.find((/** @type {any} */ p) => p.getFlag(MODULE_ID, "page") === "cover")?.id ?? null;
  let scene = was;
  if (!scene) {
    // in the folder of the adventure's scenes, where the import made one
    const folder = game.folders?.find((/** @type {any} */ f) => f.type === "Scene" && f.getFlag(MODULE_ID, "book") === book.id && f.getFlag(MODULE_ID, "scene") == null);
    // like the book's scenes: off the navigation bar until its adventure runs, for the GM, seen whole
    scene = await foundry.documents.Scene.create(/** @type {any} */ ({ name: title, tokenVision: false, folder: folder?.id ?? null, navigation: false, ownership: { default: 0 }, journal: journal.id, journalEntryPage: page, flags: { [MODULE_ID]: { adventure: flag } } }));
  }
  const at = `flags.${MODULE_ID}.adventure`;
  await keeper.keep([{ doc: scene, made: !was, fields: [...fieldsOf({ name: title, journalEntryPage: page, [`${at}.outs`]: outs }), asked(start)] }]);
  // the cover is the scene's own picture, which the scene screen shows behind it; one the GM chose since stays
  const level = scene?.initialLevel;
  if (cover && level && !level.background?.src) await level.update({ "background.src": cover });
  return scene;
}

/**
 * The questions a later scene opens with, as the book prints them, beside those the GM added.
 * @param {any} scene
 * @param {string[]} questions
 * @param {Keeper} keeper
 */
export async function writeAsks(scene, questions, keeper) {
  const had = questionsOf(scene.getFlag(MODULE_ID, "adventure")?.start);
  await keeper.keep([{ doc: scene, made: false, fields: [asked(mergeQuestions(questions, had))] }]);
}

/**
 * A title scene for an adventure begun by hand: no cover and no questions
 * yet, for the GM to add on the screen.
 * @param {any} journal
 */
export async function newTitle(journal) {
  if (titleScene(journal)) return;
  await writeTitle(journal, { id: String(journal.getFlag(MODULE_ID, "adventure")), label: String(journal.name) }, { title: String(journal.name), questions: [], cover: "" });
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
