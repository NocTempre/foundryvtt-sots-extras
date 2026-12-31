/**
 * The one thing a console may say after a press: an error of Foundry's own,
 * which a player's button to highlight matches in its text editor brings by
 * writing a setting only the GM may (owner, 2026-12-30: listed, in every report).
 * Nothing else is ever added here without the owner's word.
 */

/** The button it comes from, by its action, and the setting it writes. */
export const KNOWN = { action: "toggle-matches", setting: "core.pmHighlightDocumentMatches" };

/** Foundry logs the refusal once and throws it once. */
const REFUSED = ["error: SocketError", "pageerror"].map((kind) => new RegExp(String.raw`^player: ${kind}: User [^\n]+ lacks permission to update Setting \[(?<id>\w{16})\]\s`, "u"));

/**
 * Which setting a line says a player may not write, if it is said as Foundry says it.
 * @param {string} line
 */
const refusedOf = (line) => REFUSED.map((r) => r.exec(line)?.groups?.id).find(Boolean) ?? "";

/** The settings the lines name: whose key is needed to tell what is known. */
export const settingsIn = (/** @type {string[]} */ lines) => [...new Set(lines.map(refusedOf).filter(Boolean))];

/**
 * Parts what is Foundry's own from what was said after one press: each of its two lines, once.
 * @param {{action: string, how: string}} press
 * @param {string[]} lines each with its seat's name before it
 * @param {Record<string, string>} keys the settings' keys by id
 * @returns {{said: string[], known: string[]}}
 */
export function partKnown({ action, how }, lines, keys) {
  if (action !== KNOWN.action || how !== "left") return { said: lines, known: [] };
  const at = new Set(REFUSED.map((r) => lines.findIndex((line) => keys[r.exec(line)?.groups?.id ?? ""] === KNOWN.setting)));
  return { said: lines.filter((_, i) => !at.has(i)), known: lines.filter((_, i) => at.has(i)) };
}

/** What is left of all that was said once what is known is taken away, each line as often as it was known. */
export function without(/** @type {string[]} */ lines, /** @type {string[]} */ known) {
  const rest = [...known];
  return lines.filter((line) => {
    const i = rest.indexOf(line);
    if (i >= 0) rest.splice(i, 1);
    return i < 0;
  });
}
