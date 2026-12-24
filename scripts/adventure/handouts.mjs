/**
 * A scene's pictures: image pages of the adventure's journal that name the
 * scene's own page in a flag (`follows`), never by their title. The importer
 * sets it on each handout; the GM picks it on any image page's sheet.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { fieldsOf, Keeper } from "../importer/keep.mjs";
import { sceneDocs } from "./scenes.mjs";
import { esc, words } from "../text.mjs";

const FOLLOWS = "follows";

const t = words("Handout");

/**
 * Whether an image page is shown with the scene whose page has this id.
 * @param {any} page
 * @param {string} scenePage
 */
export const shownWith = (page, scenePage) => page.type === "image" && Boolean(scenePage) && page.getFlag(MODULE_ID, FOLLOWS) === scenePage;

/**
 * The scene page an image page is shown with, if any.
 * @param {any} page
 * @returns {any}
 */
export const sceneOfPicture = (page) => page.parent?.pages.get(page.getFlag(MODULE_ID, FOLLOWS) ?? "") ?? null;

/**
 * A handout as its journal page has it now: the stage keeps only which page
 * it is, so an edit to the page shows on every seat. Null once the page is gone.
 * @param {string} uuid
 * @returns {{uuid: string, title: string, img: string, text: string}|null}
 */
export function handoutOf(uuid) {
  const page = uuid ? /** @type {any} */ (foundry.utils).fromUuidSync(uuid) : null;
  if (!page) return null;
  // a scene's picture is titled after its scene's page: "Scene 2: Handout" shows as "Handout"
  // whichever scene it is shown with now
  const of = [sceneOfPicture(page), ...(page.parent?.pages.contents ?? [])].map((p) => String(p?.name ?? "")).find((name) => name && page.name.startsWith(`${name}:`));
  const title = of ? page.name.slice(of.length + 1).trim() : page.name;
  return { uuid, title, img: String(page.src ?? ""), text: String(page.image?.caption ?? "") };
}

/**
 * The pages an adventure's scenes open on, for a picker.
 * @param {any} journal
 * @returns {{id: string, name: string}[]}
 */
function scenePages(journal) {
  return sceneDocs(journal)
    // the Scene's own journal page, which its settings choose; the import sets both
    .map((s) => journal.pages.get(String(s.journalEntryPage || s.getFlag(MODULE_ID, "adventure")?.page || "")))
    .filter(Boolean)
    .map((/** @type {any} */ p) => ({ id: String(p.id), name: String(p.name) }));
}

/**
 * An image page's sheet, in an adventure's journal, picks the scene it is shown with.
 * @param {any} app
 * @param {HTMLElement} element
 */
function sceneField(app, element) {
  const page = app.document;
  if (page?.type !== "image" || !app.isEditable || element.querySelector(".sots-handout-scene")) return;
  const pages = scenePages(page.parent);
  const form = element.matches("form") ? element : element.querySelector("form");
  if (!pages.length || !form) return;
  const now = String(page.getFlag(MODULE_ID, FOLLOWS) ?? "");
  const options = [{ id: "", name: t("None") }, ...pages].map((p) => `<option value="${esc(p.id)}" ${p.id === now ? "selected" : ""}>${esc(p.name)}</option>`).join("");
  const group = document.createElement("div");
  group.className = "form-group sots-extras sots-handout-scene";
  group.innerHTML = `<label>${esc(t("Scene"))}</label><div class="form-fields"><select name="flags.${MODULE_ID}.${FOLLOWS}">${options}</select></div><p class="hint">${esc(t("Hint"))}</p>`;
  (form.querySelector("fieldset") ?? form.querySelector(".form-group")?.parentElement ?? form).append(group);
}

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

export function registerHandouts() {
  Hooks.on("renderJournalEntryPageSheet", (/** @type {any} */ app, /** @type {HTMLElement} */ element) => {
    sceneField(app, element);
  });
}
