/**
 * A chapter of the book kept as a journal, and the plot hooks in it as clues.
 * Pure, so the unit tests check it without Foundry.
 */

/** @typedef {import("./adventure.mjs").Block} Block */
/** @typedef {import("./register.mjs").Box & {page: number, spread?: boolean}} Picture a part of a page kept as a picture; a spread runs on over the next page */
/** @typedef {{place: string, text: string, page: number}} Hook */

/**
 * The plot hooks a chapter lists: each bulleted paragraph straight under a
 * heading the pattern matches, with the place that heading names.
 * @param {Block[]} blocks
 * @param {string} pattern the heading, the place in group 1
 * @returns {Hook[]}
 */
export function hooksOf(blocks, pattern) {
  const heading = new RegExp(pattern);
  /** @type {Hook[]} */
  const out = [];
  let place = "";
  for (const b of blocks) {
    if (b.level) place = b.text.match(heading)?.[1]?.trim() ?? "";
    else if (place && b.bullet) out.push({ place, text: b.text, page: b.page ?? 0 });
  }
  return out;
}
