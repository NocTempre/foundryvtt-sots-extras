/**
 * Worlds from before open questions were items kept a scene's questions for
 * the table, with their answers, on the Scene. Each becomes an item once, with
 * its answer, in the same write that empties the Scene's list.
 */
import { madeOrWorkedOn } from "../importer/open.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { QUESTION, questionFolder } from "./question.mjs";
import { isTitle, questionsOf } from "./scene-flag.mjs";
import { flagOf } from "./scene-names.mjs";
import { bookIn } from "./scope.mjs";

/** Turns one Scene's kept list into items. */
async function carry(/** @type {any} */ scene) {
  const { book, journal, start, ...rest } = flagOf(scene);
  const folder = await questionFolder(book, String(/** @type {any} */ (game.journal?.get(journal))?.name ?? scene.name));
  const data = questionsOf(start).filter((q) => q.text.trim() || q.answer.trim()).map(({ text, answer }, i) => ({
    name: text.trim() || String(scene.name),
    type: QUESTION,
    folder: folder.id,
    // the next import knows it by its words, and gives it the book's key
    flags: { [MODULE_ID]: { carried: true } },
    sort: (i + 1) * /** @type {any} */ (CONST).SORT_INTEGER_DENSITY,
    system: { book, who: "table", asked: isTitle({ start, ...rest }) ? "" : scene.uuid, answer: answer.trim() },
  }));
  // the list stays, empty: that it is there is what makes a scene 0 the title scene
  await foundry.documents.modifyBatch(/** @type {any} */ ([
    ...(data.length ? [{ action: "create", documentName: "Item", data }] : []),
    { action: "update", documentName: "Scene", updates: [{ _id: scene.id, [`flags.${MODULE_ID}.adventure.start`]: [] }] },
  ]));
}

/** The one GM's seat that does it turns every kept list into items. */
async function carryAll() {
  if (!game.users?.activeGM?.isSelf) return;
  const scenes = /** @type {any[]} */ (game.scenes.contents).filter((s) => questionsOf(/** @type {any} */ (flagOf(s))?.start).length);
  if (!scenes.length) return;
  // a Scene nobody has worked on stays one for the next import, though its list has gone
  const marks = await madeOrWorkedOn();
  const bookOf = (/** @type {any} */ s) => String(s.getFlag(MODULE_ID, "import")?.book ?? bookIn(/** @type {any} */ (flagOf(s)).book));
  for (const book of new Set(scenes.map(bookOf))) {
    const worked = await marks?.workedOn(book);
    for (const scene of scenes.filter((s) => bookOf(s) === book)) await carry(scene);
    if (worked) await marks?.stampBook(book, worked);
  }
}

/** Carries the kept questions over once the world is ready. */
export function registerQuestionCarry() {
  Hooks.once("ready", () => {
    void carryAll();
  });
}
