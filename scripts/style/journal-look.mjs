/**
 * Foundry's journal in the module's look: its frame, paper and letters, over
 * the window Foundry makes and runs (styles/journal.css). The Style window
 * says which journals wear it. One linked on a hero's sheet takes the heroes'
 * colour; what it holds is untouched.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { lowerTitle, raiseTitle } from "../bar.mjs";
import { openWithin } from "../window-size.mjs";
import { STYLE_HOOK, styleOf } from "./style.mjs";

/** A journal that wears the look; the first is how every rule for the module's own windows finds it. */
const LOOK = ["sots-extras", "sots-dressed"];

/** Whether a hero's sheet has this journal, or a page of it, as their own. */
const isHeroes = (/** @type {any} */ entry) => /** @type {any} */ (game.actors).some((/** @type {any} */ actor) => String(actor.getFlag(MODULE_ID, "journal") ?? "").startsWith(entry.uuid));

/** Whether a book, an adventure or a hero brought it. */
const isOurs = (/** @type {any} */ entry) => ["import", "adventure"].some((flag) => entry.getFlag(MODULE_ID, flag)) || isHeroes(entry);

/** Puts the look on an open journal, or takes it off. */
function dress(/** @type {any} */ app) {
  const { document: entry, element } = app;
  const { journals } = styleOf();
  const wears = journals === "every" || (journals === "module" && isOurs(entry));
  if (wears) openWithin(app);
  for (const name of LOOK) element.classList.toggle(name, wears);
  element.classList.toggle("is-heroes", wears && isHeroes(entry));
  if (wears) raiseTitle(app, element);
  else lowerTitle(element);
}

/** Dresses each journal as it opens, and the open ones when the style changes. */
export function registerJournalLook() {
  Hooks.on("renderJournalEntrySheet", dress);
  Hooks.on(/** @type {any} */ (STYLE_HOOK), () => {
    for (const app of foundry.applications.instances.values()) if (app instanceof foundry.applications.sheets.journal.JournalEntrySheet) dress(app);
  });
}
