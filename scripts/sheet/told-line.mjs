/** The line of a chat card that says what a roll was for, and the blank for it. */
import { esc, words } from "../text.mjs";
import { MODULE_ID } from "./pack.mjs";

const t = words("Told");

/** The line of a chat card that says it, with the page the ability is on. */
export const toldHtml = (/** @type {string} */ told, page = "") => (told ? `<p class="sots-told">${esc(told)}${page ? ` <small>${esc(page)}</small>` : ""}</p>` : "");

/**
 * A blank on a card already posted, for its author; filled in, everyone reads it.
 * @param {any} message
 */
export function toldBlank(message) {
  const input = document.createElement("input");
  Object.assign(input, { type: "text", placeholder: t("Hint"), ariaLabel: t("Does") });
  input.addEventListener("change", () => {
    if (input.value.trim()) void message.setFlag(MODULE_ID, "told.text", input.value.trim());
  });
  return input;
}
