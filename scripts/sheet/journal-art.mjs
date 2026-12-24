/**
 * Imported journals wear the book's own art: the adventure's title ribbon as
 * the head of its journal, and handouts framed in the city's umber. A journal
 * made an adventure by hand wears the pictures the GM picks for it the same
 * way; no other journal is touched.
 */
import { MODULE_ID } from "./pack.mjs";
import { pickJournalArt } from "./art-picker.mjs";
import { sceneOfPicture } from "../adventure/handouts.mjs";

/**
 * @param {any} app a journal entry's sheet
 * @param {HTMLElement} element
 */
function dress(app, element) {
  const entry = app.document;
  if (!entry?.getFlag(MODULE_ID, "import") && !entry?.getFlag(MODULE_ID, "adventure")) return;
  element.classList.add("sots-extras-journal", "sots-journal");
  const ribbon = String(entry.getFlag(MODULE_ID, "ribbon") ?? "");
  const header = element.querySelector(".journal-header");
  if (ribbon && header) {
    const img = header.querySelector(".sots-journal-ribbon") ?? header.insertBefore(Object.assign(document.createElement("img"), { className: "sots-journal-ribbon", alt: "" }), header.firstChild);
    if (img.getAttribute("src") !== ribbon) img.setAttribute("src", ribbon);
  }
  // the GM picks the header
  if (game.user?.isGM && header && !header.querySelector(".sots-journal-pick")) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "sots-journal-pick";
    button.innerHTML = `<i class="fa-solid fa-image"></i> ${game.i18n?.localize("SOTS-EXTRAS.Picker.Slot.Journal")}`;
    button.addEventListener("click", () => {
      void pickJournalArt(entry);
    });
    header.append(button);
  }
  for (const page of entry.pages.contents) {
    if (page.getFlag(MODULE_ID, "handout") || sceneOfPicture(page)) element.querySelector(`.journal-entry-page[data-page-id="${page.id}"]`)?.classList.add("sots-handout");
  }
}

export function registerJournalArt() {
  Hooks.on("renderJournalEntrySheet", (/** @type {any} */ app, /** @type {HTMLElement} */ element) => {
    dress(app, element);
  });
}
