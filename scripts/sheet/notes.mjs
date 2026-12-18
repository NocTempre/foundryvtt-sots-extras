/**
 * What each ability does, as the GM keeps it: a journal page the ability item
 * links to (`flags.<module>.ref`). The importer writes the book's pages, one
 * an ability, and links every hero's ability to the page of its key; the GM
 * links any ability to any page by dropping the page on its row. The hover
 * reads the link, never a name.
 */
import { MODULE_ID } from "./pack.mjs";

/**
 * The imported abilities journals' pages, by the key of the ability each names:
 * where a link is made, never what the sheet reads.
 * @returns {Map<string, string>} ability key to page uuid
 */
export function notePages() {
  /** @type {Map<string, string>} */
  const pages = new Map();
  for (const journal of /** @type {any[]} */ ([...(game.journal ?? [])])) {
    if (!journal.getFlag(MODULE_ID, "abilities")) continue;
    for (const page of /** @type {any[]} */ ([...journal.pages])) {
      const key = page.getFlag(MODULE_ID, "ability");
      if (key && !pages.has(key)) pages.set(String(key), String(page.uuid));
    }
  }
  return pages;
}

/**
 * The page an ability links to, if it is there and this user may read it.
 * @param {any} item
 * @returns {any}
 */
function pageOf(item) {
  const ref = item?.getFlag?.(MODULE_ID, "ref");
  const page = typeof ref === "string" && ref ? /** @type {any} */ (foundry.utils.fromUuidSync(ref)) : null;
  return page?.documentName === "JournalEntryPage" ? page : null;
}

/**
 * The HTML of the page an ability links to, for this user; null when it links
 * to none, or to one this user cannot read.
 * @param {any} item
 * @returns {string|null}
 */
export function noteOf(item) {
  const page = pageOf(item);
  if (!page?.text?.content || !page.testUserPermission(game.user, "OBSERVER")) return null;
  return String(page.text.content);
}

/**
 * Links every hero ability that has a key and no page it can reach to the
 * imported page of its key. Run by the GM's load and by each import.
 */
export async function linkNotes() {
  if (!game.user?.isGM) return;
  const pages = notePages();
  if (!pages.size) return;
  for (const actor of game.actors?.contents ?? []) {
    const changes = /** @type {any[]} */ (actor.items.contents)
      .filter((i) => (i.type === "investigativeAbility" || i.type === "generalAbility") && !pageOf(i) && pages.has(i.getFlag(MODULE_ID, "key")))
      .map((i) => ({ _id: i.id, [`flags.${MODULE_ID}.ref`]: pages.get(i.getFlag(MODULE_ID, "key")) }));
    if (changes.length) await actor.updateEmbeddedDocuments("Item", changes);
  }
}
