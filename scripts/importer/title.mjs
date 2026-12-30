/** Writes the book's part of an adventure's title scene. */
import { MODULE_ID } from "../sheet/pack.mjs";
import { Keeper, fieldsOf, idIn } from "./keep.mjs";
import { titleFor } from "../adventure/title.mjs";

/**
 * Writes an adventure's title scene, or brings the book's part of it up to
 * date: its name and the cover behind it. What the GM changed by hand stays.
 * @param {any} journal the adventure's journal
 * @param {{id: string, label: string}} book
 * @param {{title: string, cover: string}} from
 * @param {Keeper} [keeper] lists what was left as the GM has it
 * @returns {Promise<any>} the Scene
 */
export async function writeTitle(journal, book, { title, cover }, keeper = new Keeper()) {
  const { scene, made, outs, page } = await titleFor(journal, book.id, title, idIn(game.scenes, `${book.id}.title`));
  await keeper.keep([{ doc: scene, made, fields: fieldsOf({ name: title, journalEntryPage: page, [`flags.${MODULE_ID}.adventure.outs`]: outs }) }]);
  // the cover is the scene's own picture, which the scene screen shows behind it; one the GM chose since stays
  const level = scene?.initialLevel;
  if (cover && level && !level.background?.src) await level.update({ "background.src": cover });
  return scene;
}
