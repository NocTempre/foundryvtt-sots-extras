/**
 * Imported journals wear the book's own art: the adventure's title ribbon as
 * the head of its journal, and handouts framed in the city's umber. Only
 * journals an import wrote are touched; the art comes from the user's import.
 */
import { MODULE_ID } from "./pack.mjs";

/**
 * @param {any} app a journal entry's sheet
 * @param {HTMLElement} element
 */
function dress(app, element) {
  const entry = app.document;
  if (!entry?.getFlag(MODULE_ID, "import")) return;
  element.classList.add("sots-extras", "sots-journal");
  const ribbon = String(entry.getFlag(MODULE_ID, "ribbon") ?? "");
  const header = element.querySelector(".journal-header");
  if (ribbon && header && !header.querySelector(".sots-journal-ribbon")) {
    const img = document.createElement("img");
    img.className = "sots-journal-ribbon";
    img.src = ribbon;
    img.alt = "";
    header.prepend(img);
  }
  for (const page of entry.pages.contents) {
    if (page.getFlag(MODULE_ID, "handout")) element.querySelector(`.journal-entry-page[data-page-id="${page.id}"]`)?.classList.add("sots-handout");
  }
}

export function registerJournalArt() {
  Hooks.on("renderJournalEntrySheet", (/** @type {any} */ app, /** @type {HTMLElement} */ element) => dress(app, element));
}
