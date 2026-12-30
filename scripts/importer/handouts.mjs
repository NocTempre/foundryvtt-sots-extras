/** Names the scene each of an adventure's handouts is shown with. */
import { Keeper, fieldsOf } from "./keep.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { words } from "../text.mjs";
import { FOLLOWS, scenePages } from "../adventure/handouts.mjs";

const t = words("Handout");

/**
 * Sets each imported handout's scene page, by the chapter the import read it under;
 * a scene the GM picked since stays.
 * @param {any} journal
 * @param {{key: string, chapter: string}[]} handouts each handout page's key and its chapter page's key
 * @param {Keeper} [keeper] lists what was left as the GM has it
 */
export async function linkHandouts(journal, handouts, keeper = new Keeper()) {
  const byKey = new Map(/** @type {any[]} */ (journal.pages.contents).map((p) => [String(p.getFlag(MODULE_ID, "page") ?? ""), p]));
  const scenes = new Set(scenePages(journal).map((p) => p.id));
  const changes = handouts
    .map((h) => ({ page: byKey.get(h.key), of: byKey.get(h.chapter) }))
    // a picture in a chapter that is no scene's, such as the cast's, is shown with none: the sheet offers only scenes
    .filter((c) => c.page && c.of && scenes.has(String(c.of.id)))
    .map((c) => ({ doc: c.page, fields: fieldsOf({ [`flags.${MODULE_ID}.${FOLLOWS}`]: c.of.id }).map((x) => ({ ...x, show: (/** @type {unknown} */ id) => String(journal.pages.get(String(id))?.name ?? t("None")) })) }));
  await keeper.keep(changes);
}
