/**
 * The words and text every screen and chat card needs: a subsystem's strings
 * from its lang file, and any value made safe to put in HTML.
 */

/**
 * The words of one subsystem: a function that gives the string under its
 * part of the lang files, with any `{name}` in it filled in.
 * @param {string} part the keys' first part, such as "Beat"
 * @returns {(key: string, data?: Record<string, any>) => string}
 */
export const words = (part) => (key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.${part}.${key}`, data) ?? key;

/**
 * A value as text: a list's parts with commas between them, and nothing for what has no words of its own.
 * @param {unknown} value
 * @returns {string}
 */
export const textOf = (value) => {
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(textOf).join(",");
  return typeof value === "number" || typeof value === "boolean" ? String(value) : "";
};

/**
 * A value as text safe to put in HTML; nothing gives an empty string.
 * @param {unknown} value
 */
export const esc = (value) => foundry.utils.escapeHTML(textOf(value));

/**
 * The same for text made where Foundry may not be running, as the importer's
 * and the unit tests' is.
 * @param {string} text
 */
export const escPlain = (text) => text.replaceAll(/[&<>"']/gu, (c) => `&#${c.charCodeAt(0)};`);

/** A length of time in the reader's language, such as "10 minutes". */
export const minutesSaid = (/** @type {number} */ n) => new Intl.NumberFormat(game.i18n?.lang, { style: "unit", unit: "minute", unitDisplay: "long" }).format(n);

/** What was typed, without the space around it; anything but text gives an empty string. */
export const trimmed = (/** @type {unknown} */ value) => (typeof value === "string" ? value.trim() : "");

/**
 * Several names as a sentence has them: a, b and c.
 * @param {string[]} names
 * @param {"conjunction"|"disjunction"} [type] disjunction: a, b or c
 * @returns {string}
 */
export const listOf = (names, type = "conjunction") => /** @type {any} */ (game.i18n).getListFormatter({ type }).format(names);

/**
 * The start of a longer text, ending on a whole word.
 * @param {string} text
 * @param {number} most how many letters, at most
 */
export const startOf = (text, most) => (text.length > most ? `${text.slice(0, most).replace(/\s+\S*$/u, "")}…` : text);

/**
 * A choice of a select.
 * @param {string} value
 * @param {string} label
 * @param {string|undefined} now the value picked
 */
export const optionHtml = (value, label, now) => `<option value="${esc(value)}" ${value === now ? "selected" : ""}>${esc(label)}</option>`;
