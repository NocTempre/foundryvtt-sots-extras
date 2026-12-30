/** The words of a hero's journal, as the official sheet takes them. */
import { MODULE_ID } from "./pack.mjs";

/**
 * The words of the hero's journal, a page after the other.
 * @param {any} actor
 * @returns {Promise<string>}
 */
export async function journalOf(actor) {
  const uuid = String(actor.getFlag(MODULE_ID, "journal") ?? "");
  const entry = uuid ? await /** @type {any} */ (foundry.utils.fromUuid(uuid)) : null;
  if (!entry?.isOwner) return "";
  return entry.pages.contents.map((/** @type {any} */ page) => {
    const { body } = new DOMParser().parseFromString(String(page.text?.content ?? "").replaceAll(/<\/(?:p|li|h\d|div)>|<br\s*\/?>/gu, "$&\n"), "text/html");
    const text = body.textContent.replaceAll(/\s*\n\s*/gu, "\n").trim();
    return text && `${page.name}\n${text}`;
  }).filter(Boolean).join("\n");
}
