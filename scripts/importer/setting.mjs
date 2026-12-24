/**
 * A chapter that describes a setting, cut into its places: a page for each
 * heading the register lists, found by where it stands on the page and never
 * by what it says, and the plot hooks printed under a place as that place's
 * own. Pure, so the unit tests check it without Foundry.
 */
import { chaptersOf } from "./adventure.mjs";

/** @typedef {import("./adventure.mjs").Block & {x?: number, y?: number}} Block a block and where its first line starts, in points from the page's top left */
/** @typedef {[number, number, number]} Pin the number printed on the map (0 for none), and where it stands on it */
/**
 * @typedef {object} Row a heading the register lists
 * @property {string} key neutral, and the same for every import
 * @property {number} page the page it is on, counted from 1
 * @property {number} x where its first run starts
 * @property {number} y the baseline of its first line
 * @property {string} [under] the row whose group this one belongs to
 * @property {string} [of] the heading opens the plot hooks of this row, and is no page of its own
 * @property {Pin[]} [pins] where the place is on the chapter's map
 */
/** @typedef {{key: string, group: string, name: string, page: number, html: string, pins: Pin[]}} Place group: the name its page is listed under */
/** @typedef {{key: string, of: string, text: string, page: number}} Hook of: the place it belongs to */

/** How far a heading may stand from where it was measured, in points. */
const NEAR = 2;

const stands = (/** @type {Block} */ b, /** @type {Row} */ r) => b.level > 0 && b.page === r.page && Math.abs((b.x ?? Infinity) - r.x) <= NEAR && Math.abs((b.y ?? Infinity) - r.y) <= NEAR;

/**
 * The name of the group a row's page is listed under: the highest row above
 * it that is not the chapter's own division, or its own where it heads one.
 * @param {Row} row
 * @param {Map<string, Row>} rows
 * @param {Map<string, string>} names
 */
function groupOf(row, rows, names) {
  const parent = row.under ? rows.get(row.under) : undefined;
  // a place under a district is listed with the district, which stands under the chapter's division
  const heads = [...rows.values()].some((r) => r.under === row.key);
  return names.get(parent && !heads ? parent.key : row.key) ?? "";
}

/**
 * The places of a chapter, in the book's order, and their plot hooks. Text
 * above the first heading is a page of the chapter's own name; what follows a
 * place's hooks, or a heading no row lists, stays on that place's page.
 * @param {Block[]} blocks
 * @param {Row[]} rows
 * @param {string} title the chapter's own name
 * @returns {{places: Place[], hooks: Hook[], misses: string[]}} misses: the rows whose heading is not where it was measured
 */
export function placesOf(blocks, rows, title) {
  const byKey = new Map(rows.map((r) => [r.key, r]));
  /** @type {{row: Row|null, name: string, page: number, blocks: Block[]}[]} */
  const cut = [];
  /** @type {Hook[]} */
  const hooks = [];
  /** @type {Set<string>} */
  const found = new Set();
  /** @type {Row|null} the list of hooks being read */
  let list = null;
  let many = 0;
  for (const b of blocks) {
    const row = b.level > 0 ? rows.find((r) => !found.has(r.key) && stands(b, r)) : undefined;
    if (row) found.add(row.key);
    if (row?.of) {
      list = row;
      many = 0;
      continue;
    }
    if (b.level > 0) list = null;
    if (row) {
      cut.push({ row, name: b.text, page: row.page, blocks: [] });
      continue;
    }
    if (list?.of && b.bullet) {
      hooks.push({ key: `${list.key}.${++many}`, of: list.of, text: b.text, page: b.page ?? list.page });
      continue;
    }
    if (!cut.length) cut.push({ row: null, name: title, page: b.page ?? 0, blocks: [] });
    cut[cut.length - 1].blocks.push(b.level === 1 ? { ...b, level: 2 } : b);
  }
  const names = new Map(cut.flatMap((c) => (c.row ? [[c.row.key, c.name]] : [])));
  return {
    places: cut.map(({ row, name, page, blocks: own }) => ({ key: row?.key ?? "intro", group: row ? groupOf(row, byKey, names) : title, name, page, html: chaptersOf(own, name)[0]?.html ?? "", pins: row?.pins ?? [] })),
    hooks,
    misses: rows.filter((r) => !found.has(r.key)).map((r) => r.key),
  };
}

/**
 * The pins of a map, each with a key of its own that stays the same for every
 * import, and its words: the number the map prints and the page's name.
 * @param {Place[]} places
 * @returns {{key: string, place: string, text: string, x: number, y: number}[]}
 */
export const pinsOf = (places) => places.flatMap((p) => p.pins.map(([n, x, y], i) => ({ key: `${p.key}.${i + 1}`, place: p.key, text: n ? `${n}. ${p.name}` : p.name, x, y })));
