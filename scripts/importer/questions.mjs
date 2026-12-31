/** Writes the open questions an adventure leaves, as items: what the table answers before play, and what one scene leaves open and another needs. */
import { MODULE_ID } from "../sheet/pack.mjs";
import { clueBy } from "../adventure/clue.mjs";
import { QUESTION, questionFolder, questionItems } from "../adventure/question.mjs";
import { flagOf } from "../adventure/scene-names.mjs";
import { fixedId } from "../rules/effect-math.mjs";
import { itemFields } from "./keep.mjs";
import { targetOf } from "./question-rows.mjs";

/** @typedef {import("./question-rows.mjs").Asked} Asked */
/** @typedef {import("./question-rows.mjs").Told} Told */

/** Where a scene or a clue is, or will be once its adventure comes in, by its row's key. */
function linkTo(/** @type {Told[]} */ told, /** @type {string} */ key) {
  const to = targetOf(told, key);
  if (!to) return "";
  if (to.clue) {
    const clue = clueBy(to.book, to.clue);
    return clue?.uuid ?? `Item.${fixedId(`${to.book}.clue.${to.clue}`)}`;
  }
  const scene = game.scenes?.find((/** @type {any} */ s) => flagOf(s)?.book === to.book && Number(flagOf(s)?.n) === to.n);
  return scene?.uuid ?? `Scene.${fixedId(`${to.book}.scene.${to.n}`)}`;
}

/**
 * Writes an adventure's questions. One that is there keeps its answer and what the GM changed.
 * @param {{id: string, label: string}} book the name the adventure goes by, and what it is called
 * @param {Told[]} told the adventures an answer may return in
 * @param {Asked[]} list
 * @param {import("./keep.mjs").Keeper} keeper
 */
export async function putQuestions(book, told, list, keeper) {
  const named = list.filter((q) => q.name);
  if (!named.length) return;
  const had = questionItems(book.id);
  const folder = await questionFolder(book.id, book.label);
  await keeper.bring(foundry.documents.Item, named.map(({ key, name, who, critical, ref, sort, options, returns, asked }) => {
    const system = {
      key, book: book.id, asked: asked ? linkTo(told, asked) : "", who, critical, ref,
      options: options.map((o) => ({ name: o, uuid: "" })),
      returns: returns.map((to) => ({ uuid: linkTo(told, to), beat: "" })).filter((r) => r.uuid),
    };
    // one a world kept from before questions were items has no key yet, and is known by its words
    const known = had.find((i) => i.system.key === key) ?? had.find((i) => !i.system.key && i.name === name && i.getFlag(MODULE_ID, "carried"));
    return { stamp: `${book.id}.question.${key}`, known, data: () => ({ name, type: QUESTION, folder: folder.id, sort, system, ownership: { default: 0 } }), fields: itemFields(name, system) };
  }));
}
