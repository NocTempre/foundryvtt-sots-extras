/**
 * What each ability does, as the GM keeps it: the pages of the imported
 * abilities journals (importer.mjs writes them from the user's own book),
 * by the key of the ability a page names. A page the GM edits shows edited.
 */
import { MODULE_ID } from "./pack.mjs";

/**
 * @returns {Map<string, string>} ability key to the page's HTML, for the journals this user can read
 */
export function abilityNotes() {
  /** @type {Map<string, string>} */
  const notes = new Map();
  for (const journal of /** @type {any[]} */ ([...(game.journal ?? [])])) {
    if (!journal.getFlag(MODULE_ID, "abilities") || !journal.testUserPermission(game.user, "OBSERVER")) continue;
    for (const page of /** @type {any[]} */ ([...journal.pages])) {
      const key = page.getFlag(MODULE_ID, "ability");
      if (key && page.text?.content && !notes.has(key)) notes.set(String(key), String(page.text.content));
    }
  }
  return notes;
}
