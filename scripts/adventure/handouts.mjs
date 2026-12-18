/**
 * A scene's pictures: image pages of the adventure's journal that name the
 * scene's own page in a flag (`follows`), never by their title. The importer
 * sets it on each handout; the GM picks it on any image page's sheet.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { sceneDocs } from "./scenes.mjs";

const FOLLOWS = "follows";

/**
 * @param {string} key
 * @param {Record<string, string>} [data]
 */
const t = (key, data) => (data ? game.i18n?.format(`SOTS-EXTRAS.Handout.${key}`, data) : game.i18n?.localize(`SOTS-EXTRAS.Handout.${key}`)) ?? key;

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
 * The pages an adventure's scenes open on, for a picker.
 * @param {any} journal
 * @returns {{id: string, name: string}[]}
 */
function scenePages(journal) {
  return sceneDocs(journal)
    .map((s) => journal.pages.get(String(s.getFlag(MODULE_ID, "adventure")?.page ?? "")))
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
  const esc = (/** @type {string} */ s) => foundry.utils.escapeHTML(String(s ?? ""));
  const now = String(page.getFlag(MODULE_ID, FOLLOWS) ?? "");
  const options = [{ id: "", name: t("None") }, ...pages].map((p) => `<option value="${esc(p.id)}" ${p.id === now ? "selected" : ""}>${esc(p.name)}</option>`).join("");
  const group = document.createElement("div");
  group.className = "form-group sots-extras sots-handout-scene";
  group.innerHTML = `<label>${esc(t("Scene"))}</label><div class="form-fields"><select name="flags.${MODULE_ID}.${FOLLOWS}">${options}</select></div><p class="hint">${esc(t("Hint"))}</p>`;
  (form.querySelector("fieldset") ?? form.querySelector(".form-group")?.parentElement ?? form).append(group);
}

/**
 * Pictures an older import named after their scene ("Scene: Handout") are
 * given that scene's page, once, on the GM's load.
 */
async function linkOld() {
  if (!game.user?.isGM) return;
  for (const journal of /** @type {any[]} */ (game.journal?.contents ?? [])) {
    if (!journal.getFlag(MODULE_ID, "adventure")) continue;
    const texts = /** @type {any[]} */ (journal.pages.contents).filter((p) => p.type === "text");
    const changes = /** @type {any[]} */ (journal.pages.contents)
      .filter((p) => p.type === "image" && p.getFlag(MODULE_ID, FOLLOWS) === undefined)
      .map((p) => ({ p, of: texts.find((x) => p.name.startsWith(`${x.name}:`)) }))
      .filter((c) => c.of)
      .map((c) => ({ _id: c.p.id, [`flags.${MODULE_ID}.${FOLLOWS}`]: c.of.id }));
    if (changes.length) await journal.updateEmbeddedDocuments("JournalEntryPage", changes);
  }
}

/**
 * Sets each imported handout's scene page, by the chapter the import read it under.
 * @param {any} journal
 * @param {{name: string, chapter: string}[]} handouts each handout page's name and its chapter page's name
 */
export async function linkHandouts(journal, handouts) {
  const byName = new Map(/** @type {any[]} */ (journal.pages.contents).map((p) => [String(p.name), p]));
  const changes = handouts
    .map((h) => ({ page: byName.get(h.name), of: byName.get(h.chapter) }))
    .filter((c) => c.page && c.of)
    .map((c) => ({ _id: c.page.id, [`flags.${MODULE_ID}.${FOLLOWS}`]: c.of.id }));
  if (changes.length) await journal.updateEmbeddedDocuments("JournalEntryPage", changes);
}

export function registerHandouts() {
  Hooks.on("renderJournalEntryPageSheet", (/** @type {any} */ app, /** @type {HTMLElement} */ element) => sceneField(app, element));
  Hooks.once("ready", () => void linkOld());
}
