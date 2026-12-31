/**
 * A chapter that describes one thing after another under headings (a book's
 * abilities, its factions, its gear) cut into those things, each at the spot
 * its heading stands. Pure, so the unit tests check it without Foundry.
 */
import { chaptersOf, flowOf } from "./adventure.mjs";
import { joined, stands } from "./register.mjs";
import { wholeRow } from "../rules/ranks-math.mjs";
import { escPlain } from "../text.mjs";

/** @typedef {import("./register.mjs").Run} Run */
/** @typedef {import("./register.mjs").Box} Box */
/** @typedef {import("./register.mjs").Op} Op */
/** @typedef {import("./adventure.mjs").Block} Block */
/** @typedef {Op|0|(Op|0)[]} Value an op, or several whose words stand with commas between; 0 where one of a series says nothing */
/**
 * @typedef {object} Row a thing the chapter describes, from its heading to the next row's
 * @property {string} key neutral, one of a kind in its book
 * @property {number} page the page it is on
 * @property {number} [x] where its heading stands; none for a list's item, which has its fields alone
 * @property {number} [y] and how far down that page
 * @property {boolean} [end] it only ends the thing before it
 * @property {string} [ability] the sheet's own key for it
 * @property {string} [group] the sheet's own ability group for it
 * @property {{x: number, y: number, page?: number}[]} [labels] where its labelled lines start: read into fields, so not text
 * @property {Record<string, Value>} [fields] what it is, by its category's fields, or a list's item's name and text
 * @property {{label?: Op, text: Op}[]} [more] what a list's item goes on to say under it, such as a sample spend
 * @property {{modifier: Op, tags?: Record<string, Op>}} [weapon] an entry that is a weapon too
 * @property {{kind: import("../rules/ranks-math.mjs").Kind, from?: Op, to?: Op, n?: Op, what?: string, test?: string, low?: boolean}[]} [ranks] what it does beyond its numbers; what: the effect it puts on, or what it opens; test: the General ability tested first; low: its Repute is low
 */
/**
 * @typedef {object} Sections
 * @property {import("./adventure.mjs").Flow} flow how the chapter's pages are laid out
 * @property {({page: number, row?: string} & Box)[]} [boxes] text set apart in a box: left out, or read at the end of the row it names
 */
/** @typedef {{row: Row, name: string, page: number, html: string, text: string}} Section */

/**
 * Each row's name, as its heading prints it, and the text under it. A heading
 * that is no row's stands inside the text, under the name.
 * @param {Record<number, Run[]>} pages
 * @param {Sections} at
 * @param {Row[]} rows
 * @returns {Section[]} the rows whose heading stands where it was measured
 */
export function sectionsOf(pages, at, rows) {
  /** @type {Record<number, Box[]>} */
  const skip = {};
  for (const { page, ...box } of at.boxes ?? []) (skip[page] ??= []).push(box);
  const labels = rows.flatMap((r) => (r.labels ?? []).map((spot) => ({ page: r.page, ...spot })));
  /** @type {{row: Row, head: Block, blocks: Block[]}[]} */
  const out = [];
  for (const b of flowOf(pages, { ...at.flow, labels }, skip)) {
    if (labels.some((spot) => stands(b, spot))) continue;
    const row = b.level ? rows.find((r) => stands(b, r)) : undefined;
    if (row) out.push({ row, head: b, blocks: [] });
    else out.at(-1)?.blocks.push(b.level ? { ...b, level: 2 } : b);
  }
  for (const { page, row, ...box } of at.boxes ?? []) {
    const runs = (pages[page] ?? []).filter((r) => r.x >= box.x0 && r.x < box.x1 && r.y >= box.y0 && r.y <= box.y1);
    // a box is one column of its own, wherever it stands on the page
    const own = row ? flowOf({ [page]: runs }, { ...at.flow, pages: [page, page], split: box.x1, omit: [] }) : [];
    out.find((s) => s.row.key === row)?.blocks.push(...own.map((b) => (b.level ? { ...b, level: 3 } : b)));
  }
  return out
    .filter((s) => !s.row.end)
    .map(({ row, head, blocks }) => ({ row, name: head.text, page: row.page, html: chaptersOf(blocks, head.text)[0]?.html ?? "", text: blocks.map((b) => b.text).join("\n\n") }));
}

/**
 * An item of a printed list, told in a line or two rather than under a heading.
 * @param {Row} row
 * @param {(op: Op) => any} read
 * @returns {Section}
 */
export function listItem(row, read) {
  const said = (/** @type {Op|undefined} */ op) => joined([String((op && read(op)) ?? "")]);
  const parts = [{ label: "", text: said(/** @type {Op} */ (row.fields?.text)) }, ...(row.more ?? []).map((m) => ({ label: said(m.label), text: said(m.text) }))];
  return {
    row,
    name: said(/** @type {Op} */ (row.fields?.name)),
    page: row.page,
    html: parts.map((p) => `<p>${p.label ? `<strong>${escPlain(p.label)}:</strong> ` : ""}${escPlain(p.text)}</p>`).join(""),
    text: parts.map((p) => p.text).join("\n\n"),
  };
}

/**
 * A row's fields, and the names of those its places do not yield.
 * @param {Row} row
 * @param {(op: Op) => any} read
 * @returns {{fields: Record<string, string|number|boolean>, weapon?: {modifier: number, tags: string[]}, ranks?: import("../rules/ranks-math.mjs").Row[], misses: string[]}}
 */
export function valuesOf(row, read) {
  /** @type {Record<string, string|number|boolean>} */
  const fields = {};
  /** @type {string[]} */
  const misses = [];
  const got = (/** @type {string} */ field, /** @type {Op|0} */ op) => {
    const value = op === 0 ? 0 : read(op);
    if (value === null) misses.push(field);
    return typeof value === "string" ? joined([value]) : value;
  };
  // a list's item keeps its name and text beside its category's fields
  for (const [field, value] of Object.entries(row.fields ?? {}).filter(([part]) => Number.isFinite(row.x) || !["name", "text"].includes(part))) {
    const found = Array.isArray(value) ? value.map((op) => got(field, op)) : got(field, value);
    if (Array.isArray(found) ? !found.includes(null) : found !== null) fields[field] = Array.isArray(found) ? found.join(", ") : found;
  }
  const list = (row.ranks ?? []).map(({ kind, low, ...ops }) => ({ kind, low, ...Object.fromEntries(Object.entries(ops).map(([key, op]) => [key, typeof op === "string" ? op : got("ranks", op)])) }));
  // a row half read would do something the book does not say
  const whole = list.filter((r) => !(/** @type {unknown[]} */ (Object.values(r))).includes(null)).map(({ low, ...r }) => wholeRow(low ? { ...r, n: -Number(/** @type {any} */ (r).n) } : r));
  const ranks = whole.length ? { ranks: whole } : {};
  if (!row.weapon) return { fields, ...ranks, misses };
  const tags = Object.entries(row.weapon.tags ?? {}).flatMap(([tag, op]) => {
    const n = got(tag, op);
    return n === null ? [] : [n === true ? tag : `${tag} ${n}`];
  });
  return { fields, ...ranks, weapon: { modifier: Number(got("modifier", row.weapon.modifier) ?? 0), tags }, misses };
}
