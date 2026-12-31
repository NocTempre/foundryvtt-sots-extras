/**
 * What a console may say, both Foundry's own, and shown in every report. Nothing
 * else is ever added here without the owner's word.
 *
 * After a press: the error a player's button to highlight matches in Foundry's
 * text editor brings, by writing a setting only the GM may (owner, 2026-12-30).
 *
 * In a test that detached a window: that a font did not load. Foundry has four
 * families twice, in its stylesheet and in its list of fonts, and asks whether
 * one is ready while the stylesheet's copy is not. The letters show either way.
 * (Owner, 2026-12-31.)
 */

/** The button it comes from, by its action, and the setting it writes. */
export const KNOWN = { action: "toggle-matches", setting: "core.pmHighlightDocumentMatches" };

/** The four, and nothing after the sentence: a font that broke has its error there. */
const FONT = /^warning: Font family "(?:Amiri|Bruno Ace|Modesto Condensed|Signika)" failed to load\.$/u;
/** Whether a line, without its seat's name, is Foundry's own about a font. It is known only where a window was detached. */
export const isFontLine = (/** @type {string} */ line) => FONT.test(line);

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
