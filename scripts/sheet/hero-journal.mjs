/**
 * The first two pages of a hero's journal, which the sheet's Journal tab shows
 * as boxes of their own: a description, and what internalized Corruption did
 * to the hero, a line each. The pages are the only home of both, each known by
 * a flag, so renaming or reordering them in Foundry's journal loses nothing.
 */
import { bodyOf } from "../html.mjs";
import { MODULE_ID } from "./pack.mjs";
import { inTurn } from "./writes.mjs";

/** @typedef {"description"|"corruption"} HeroPage */

/** The flag on a page that says which of the two it is. */
const FLAG = "heroPage";

/**
 * The two, in the order they stand.
 * @type {HeroPage[]}
 */
const KINDS = ["description", "corruption"];

/**
 * Which of the two a page is, or "".
 * @param {any} page
 * @returns {string}
 */
export const heroPage = (page) => String(page.getFlag(MODULE_ID, FLAG) ?? "");

/**
 * @param {any} entry
 * @param {HeroPage} kind
 */
const pageOf = (entry, kind) => entry.pages.contents.find((/** @type {any} */ p) => heroPage(p) === kind) ?? null;

/**
 * What a new page of either kind starts as.
 * @param {HeroPage} kind
 * @param {number} sort
 */
const blank = (kind, sort) => ({ name: game.i18n?.localize(`SOTS-EXTRAS.Sheet.Journal.Page.${kind}`), type: "text", sort, text: { content: "" }, flags: { [MODULE_ID]: { [FLAG]: kind } } });

/**
 * A new journal for a hero, owned as the hero is, with its two pages, linked to the sheet.
 * @param {any} actor
 * @returns {Promise<any>}
 */
export async function makeJournal(actor) {
  const density = /** @type {any} */ (CONST).SORT_INTEGER_DENSITY;
  const entry = await /** @type {any} */ (foundry.documents.JournalEntry).create({
    name: actor.name,
    ownership: foundry.utils.deepClone(actor.ownership),
    pages: KINDS.map((kind, i) => blank(kind, (i + 1) * density)),
  });
  if (entry) await actor.setFlag(MODULE_ID, "journal", entry.uuid);
  return entry ?? null;
}

/**
 * The hero's journal; one who has none, or whose journal was deleted, gets one where this user may make it.
 * @param {any} actor
 */
async function journalFor(actor) {
  const uuid = String(actor.getFlag(MODULE_ID, "journal") ?? "");
  const entry = uuid ? await /** @type {any} */ (foundry.utils.fromUuid(uuid)) : null;
  if (entry) return entry;
  return /** @type {any} */ (game.user)?.can("JOURNAL_CREATE") ? await makeJournal(actor) : null;
}

/**
 * The hero's journal page of a kind, for writing: a hero without a journal
 * gets one, and a journal without the two pages gets them ahead of its others.
 * @param {any} actor
 * @param {HeroPage} kind
 */
async function pageFor(actor, kind) {
  const entry = await journalFor(actor);
  if (!entry?.isOwner) return null;
  if (!pageOf(entry, kind)) {
    const missing = KINDS.filter((k) => !pageOf(entry, k));
    const density = /** @type {any} */ (CONST).SORT_INTEGER_DENSITY;
    const sorts = entry.pages.contents.map((/** @type {any} */ p) => p.sort);
    const after = missing.includes("description") ? null : pageOf(entry, "description").sort;
    const next = after === null ? Math.min(density, ...sorts) : Math.min(after + density, ...sorts.filter((/** @type {number} */ s) => s > after));
    const from = after ?? next - density * (missing.length + 1);
    await entry.createEmbeddedDocuments("JournalEntryPage", missing.map((k, i) => blank(k, Math.round(from + ((next - from) * (i + 1)) / (missing.length + 1)))));
  }
  return pageOf(entry, kind);
}

/**
 * Changes a page's text, after any change before it is saved.
 * @param {any} actor
 * @param {HeroPage} kind
 * @param {(html: string) => string} change
 */
export const changePage = (actor, kind, change) =>
  inTurn(actor, async () => {
    const page = await pageFor(actor, kind);
    await page?.update({ "text.content": change(String(page.text.content ?? "")) });
  });

/** The flag that marks the page of what a hero was given; it is an ordinary page of the journal, made with its first line. */
const GRANTED = "granted";

const grantedPage = (/** @type {any} */ entry) => entry?.pages.contents.find((/** @type {any} */ p) => p.getFlag(MODULE_ID, GRANTED)) ?? null;

/**
 * Notes in a hero's journal what the hero was given: the day, why, and what.
 * A hero without a journal gets one where this user may make it.
 * @param {any} actor
 * @param {{why?: string, what: string[]}} grant in the words the page shows; what: one entry a thing
 * @returns {Promise<string>} the line's id, for `ungranted`; "" where nothing was written
 */
export function granted(actor, { why = "", what }) {
  return inTurn(actor, async () => {
    if (!what.length) return "";
    const entry = await journalFor(actor);
    if (!entry?.isOwner) return "";
    const id = foundry.utils.randomID();
    const day = new Date().toLocaleDateString(game.i18n?.lang, { day: "numeric", month: "long", year: "numeric" });
    const page = grantedPage(entry);
    const body = bodyOf(String(page?.text.content ?? ""));
    const list = [...body.querySelectorAll(":scope > ul")].at(-1) ?? body.appendChild(document.createElement("ul"));
    const li = document.createElement("li");
    const head = document.createElement("strong");
    li.dataset.grant = id;
    head.textContent = [day, why.trim()].filter(Boolean).join(", ");
    li.append(head, document.createElement("br"), what.join("; "));
    list.append(li);
    const text = { content: body.innerHTML };
    if (page) await page.update({ text });
    else await entry.createEmbeddedDocuments("JournalEntryPage", [{ name: game.i18n?.localize("SOTS-EXTRAS.Sheet.Journal.Page.granted"), type: "text", sort: Math.max(0, ...entry.pages.contents.map((/** @type {any} */ p) => p.sort)) + /** @type {any} */ (CONST).SORT_INTEGER_DENSITY, text, flags: { [MODULE_ID]: { [GRANTED]: true } } }]);
    return id;
  });
}

/**
 * Takes a line `granted` wrote out again, when what it says is undone.
 * @param {any} actor
 * @param {string} id
 */
export function ungranted(actor, id) {
  return inTurn(actor, async () => {
    const page = grantedPage(await /** @type {any} */ (foundry.utils.fromUuid(String(actor.getFlag(MODULE_ID, "journal") ?? ""))));
    if (!page?.isOwner) return;
    const body = bodyOf(String(page.text.content ?? ""));
    body.querySelector(`li[data-grant="${CSS.escape(id)}"]`)?.remove();
    await page.update({ "text.content": body.innerHTML });
  });
}

/**
 * A list item's own words, without a list inside it.
 * @param {Element} li
 */
function words(li) {
  const own = /** @type {Element} */ (li.cloneNode(true));
  for (const inner of own.querySelectorAll("ul, ol")) inner.remove();
  return (own.textContent).replaceAll(/\s+/gu, " ").trim();
}

/**
 * The lines of a page: its list items, in order.
 * @param {string} html
 * @returns {string[]}
 */
export const linesOf = (html) => [...bodyOf(html).querySelectorAll("li")].map(words);

/**
 * The page with one more blank line, at the end of its last list.
 * @param {string} html
 */
export function addLine(html) {
  const body = bodyOf(html);
  const list = [...body.querySelectorAll(":scope > ul, :scope > ol")].at(-1) ?? body.appendChild(document.createElement("ul"));
  list.append(document.createElement("li"));
  return body.innerHTML;
}

/**
 * The page with one line's words changed; the rest of it stands as written.
 * @param {string} html
 * @param {number} n
 * @param {string} text
 */
export function setLine(html, n, text) {
  const body = bodyOf(html);
  const li = [...body.querySelectorAll("li")].find((_, i) => i === n);
  li?.replaceChildren(text.replaceAll(/\s+/gu, " ").trim(), ...li.querySelectorAll(":scope > ul, :scope > ol"));
  return body.innerHTML;
}

/**
 * The page without one line; lines listed under it stay.
 * @param {string} html
 * @param {number} n
 */
export function removeLine(html, n) {
  const body = bodyOf(html);
  const li = [...body.querySelectorAll("li")].find((_, i) => i === n);
  const list = li?.parentElement;
  li?.replaceWith(...[...li.querySelectorAll(":scope > ul, :scope > ol")].flatMap((l) => [...l.children]));
  if (list && !list.children.length) list.remove();
  return body.innerHTML;
}
