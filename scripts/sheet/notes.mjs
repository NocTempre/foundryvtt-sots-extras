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
 * A page by its uuid, if it is there.
 * @param {unknown} ref
 * @returns {any}
 */
function pageAt(ref) {
  // strict off: a page gone, or one in a compendium (never linked, see the drop), reads as none
  const page = typeof ref === "string" && ref ? /** @type {any} */ (foundry.utils.fromUuidSync(ref, { strict: false })) : null;
  return page?.documentName === "JournalEntryPage" ? page : null;
}

/**
 * The page an ability links to, if it is there.
 * @param {any} item
 * @returns {any}
 */
const pageOf = (item) => pageAt(item?.getFlag?.(MODULE_ID, "ref"));

/** A hover holds about this many letters; a longer page shows its first paragraphs and where the rest is. */
const HOVER = 700;

/**
 * A page's HTML cut to what a hover holds, whole paragraphs only.
 * @param {string} html
 * @param {string} name the page's
 */
function excerpt(html, name) {
  const box = document.createElement("div");
  box.innerHTML = html;
  if ((box.textContent).length <= HOVER) return html;
  const kept = document.createElement("div");
  for (const el of [...box.children]) {
    if (kept.children.length && (kept.textContent).length + (el.textContent).length > HOVER) break;
    kept.append(el);
  }
  // a heading with nothing under it says nothing
  while (/^H\d$/u.test(kept.lastElementChild?.tagName ?? "")) kept.lastElementChild?.remove();
  const rest = document.createElement("p");
  rest.className = "sots-note-empty";
  rest.textContent = game.i18n?.format("SOTS-EXTRAS.Sheet.NoteRest", { page: name }) ?? "";
  kept.append(rest);
  return kept.innerHTML;
}

/**
 * The HTML of a page as a hover shows it, for this user; null when there is none, or this user
 * cannot read it.
 * @param {unknown} ref the page's uuid
 * @returns {string|null}
 */
export function refNote(ref) {
  const page = pageAt(ref);
  if (!page?.text?.content || !page.testUserPermission(game.user, "OBSERVER")) return null;
  return excerpt(String(page.text.content), String(page.name));
}

/**
 * The HTML of the page an ability links to, for this user.
 * @param {any} item
 * @returns {string|null}
 */
export const noteOf = (item) => refNote(item?.getFlag?.(MODULE_ID, "ref"));

/**
 * What an ability of a book's or the table's own says of itself, in its own Notes, for its hover.
 * @param {any} item
 * @returns {string|null}
 */
export const ownNote = (item) => (item?.system?.notes ? excerpt(String(item.system.notes), String(item.name)) : null);

/**
 * What the page an ability links to says under the heading that names something, such as its Talent.
 * @param {any} item
 * @param {string} name
 * @returns {string|null} null when the page has no such heading
 */
export function noteUnder(item, name) {
  const page = pageOf(item);
  if (!page?.text?.content || !page.testUserPermission(game.user, "OBSERVER")) return null;
  const box = document.createElement("div");
  box.innerHTML = String(page.text.content);
  const head = [...box.children].find((el) => /^H\d$/u.test(el.tagName) && el.textContent.toLowerCase().includes(name.toLowerCase()));
  if (!head) return null;
  const under = [];
  for (let el = head.nextElementSibling; el && !/^H\d$/u.test(el.tagName); el = el.nextElementSibling) under.push(el.outerHTML);
  return under.length ? excerpt(under.join(""), String(page.name)) : null;
}

/**
 * Links every hero ability that has a key and no page it can reach to the
 * imported page of its key. Run by the GM's load, by each import and for a ready-made hero dragged in.
 * @param {any[]} [actors] the world's, unless it says
 */
export async function linkNotes(actors = game.actors?.contents ?? []) {
  if (!game.user?.isGM) return;
  const pages = notePages();
  if (!pages.size) return;
  for (const actor of actors) {
    const changes = /** @type {any[]} */ (actor.items.contents)
      .filter((i) => (i.type === "investigativeAbility" || i.type === "generalAbility") && !pageOf(i) && pages.has(i.getFlag(MODULE_ID, "key")))
      .map((i) => ({ _id: i.id, [`flags.${MODULE_ID}.ref`]: pages.get(i.getFlag(MODULE_ID, "key")) }));
    if (changes.length) await actor.updateEmbeddedDocuments("Item", changes);
  }
}
