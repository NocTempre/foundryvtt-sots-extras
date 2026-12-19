/**
 * A chapter that describes one thing after another under headings (a book's
 * abilities, its factions) cut into those things, for an entry that reads the
 * text in full. Pure, so the unit tests check it without Foundry.
 */
import { chaptersOf, flowOf } from "./adventure.mjs";

/** @typedef {import("./register.mjs").Run} Run */
/** @typedef {import("./register.mjs").Box} Box */
/** @typedef {import("./adventure.mjs").Block} Block */
/**
 * @typedef {object} Sections how the chapter marks its things
 * @property {import("./adventure.mjs").Flow} flow how its pages are laid out
 * @property {string} [opens] the heading that stands straight under a thing's name, where the names are not known
 * @property {string} [ends] a pattern for headings that end a thing without starting one, such as a group's
 * @property {({page: number, section?: number} & Box)[]} [boxes] text set apart in a box: left out, or read at the end of the section it belongs to
 */

/**
 * The text as sections, each a name and the HTML under it, with the page it starts on.
 * @param {Record<number, Run[]>} pages
 * @param {Sections} at
 * @param {(name: string) => boolean} [isName] whether a heading names a thing, where the names are known
 * @returns {{name: string, html: string, page: number}[]}
 */
export function sectionsOf(pages, at, isName = () => false) {
  /** @type {Record<number, Box[]>} */
  const skip = {};
  for (const { page, x0, y0, x1, y1 } of at.boxes ?? []) (skip[page] ??= []).push({ x0, y0, x1, y1 });
  const ends = at.ends ? new RegExp(at.ends) : null;
  /** @type {Block[][]} */
  const out = [];
  let open = false;
  const blocks = flowOf(pages, at.flow, skip);
  blocks.forEach((b, i) => {
    const next = blocks[i + 1];
    if (b.level && (at.opens ? Boolean(next?.level) && next.text === at.opens : isName(b.text))) {
      out.push([{ ...b, level: 1 }]);
      open = true;
    } else if (b.level === 1 || (b.level && ends?.test(b.text))) open = false;
    // a heading inside a section stands under its name, whatever its size in the book
    else if (open) out[out.length - 1].push(b.level ? { ...b, level: 2 } : b);
  });
  for (const { page, section, x0, y0, x1, y1 } of at.boxes ?? []) {
    if (section === undefined) continue;
    const runs = (pages[page] ?? []).filter((r) => r.x >= x0 && r.x < x1 && r.y >= y0 && r.y <= y1);
    // a box is one column of its own, wherever it stands on the page
    const own = flowOf({ [page]: runs }, { ...at.flow, pages: [page, page], split: x1, omit: [] });
    out[section]?.push(...own.map((b) => (b.level ? { ...b, level: 3 } : b)));
  }
  return out.flatMap((section) => chaptersOf(section, "")).filter((s) => s.html);
}
