/**
 * Puts a text in a field as a paste does, in place of what is there: Playwright's
 * own `fill` says that it was typed, which some windows wait on.
 * @param {import("@playwright/test").Locator} field
 * @param {string} text
 */
export const paste = (field, text) => field.evaluate((el, words) => {
  /** @type {HTMLTextAreaElement} */ (el).value = words;
  el.dispatchEvent(new InputEvent("input", { bubbles: true, inputType: "insertFromPaste" }));
}, text);
