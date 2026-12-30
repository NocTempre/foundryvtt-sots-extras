/** Writes the book's part of an adventure's title scene and of the questions its scenes open with. */
import { MODULE_ID } from "../sheet/pack.mjs";
import { mergeQuestions, questionsOf } from "../adventure/scene-flag.mjs";
import { Keeper, fieldsOf, idIn } from "./keep.mjs";
import { titleFor, titleScene } from "../adventure/title.mjs";

/**
 * A scene's questions as an import keeps them: by what they ask, whatever has been answered.
 * @param {import("../adventure/scene-flag.mjs").Question[]} start
 * @returns {import("./keep.mjs").Field}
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
  const start = mergeQuestions(questions, questionsOf(titleScene(journal)?.getFlag(MODULE_ID, "adventure")?.start));
  const { scene, made, outs, page } = await titleFor(journal, book.id, title, start, idIn(game.scenes, `${book.id}.title`));
  const at = `flags.${MODULE_ID}.adventure`;
  await keeper.keep([{ doc: scene, made, fields: [...fieldsOf({ name: title, journalEntryPage: page, [`${at}.outs`]: outs }), asked(start)] }]);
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
