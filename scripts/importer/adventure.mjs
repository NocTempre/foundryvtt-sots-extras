/**
 * What a register's `adventure` entry becomes: the book's adventure text as
 * GM journal pages, one a chapter. Pure, so the unit tests check it without Foundry.
 */

import { isBullet, lineOf, stands } from "./register.mjs";
import { INDENT, SAME_HEIGHT, WRAPPED, columnsIn } from "./page-columns.mjs";
import { escPlain } from "../text.mjs";
import { mayHold } from "../find.mjs";

/** @typedef {import("./register.mjs").Run} Run */
/** @typedef {import("./register.mjs").Box} Box */
/**
 * @typedef {object} Flow how the adventure's pages are laid out
 * @property {[number, number]} pages the first and last page
 * @property {number} split the x that divides a page's two columns
 * @property {number} top body text starts below this y (the running header sits above)
 * @property {number} bottom and ends above this one
 * @property {number[]} headings run heights of the heading levels, largest first
 * @property {number} [left] a side tab stands before this x
 * @property {number} [right] a side tab stands after this one
 * @property {number[]} [omit] pages with no prose to read, such as a map's
 * @property {import("./register.mjs").Spot[]} [labels] where the labelled lines start over an entry's text, each a paragraph of its own with the lines it wraps onto
 * @property {import("./register.mjs").Spot[]} [breaks] where a paragraph starts that is set as if it ran on from the one before
 * @property {import("./register.mjs").Spot[]} [joins] where a line runs on that is set as if it started a paragraph, as in a list with its numbers in the margin or beside a picture, or past a page set apart
 * @property {({page: number} & Box)[]} [asides] sidebars set inside one column: read after the page's columns, whose text runs on past them
 * @property {number} [notes] the height of a footnote's text, read after the page's columns
 * @property {number} [gap] a space this many times the usual leading starts a paragraph, where it is not the usual one
 */
/** @typedef {{level: number, text: string, page?: number, x?: number, y?: number, bullet?: string}} Block a heading (level 1 up) or a paragraph (level 0), the page it starts on and where on it its first run starts, and the glyph of a bulleted one */

/** A line ending this close to its column's right edge ran full width, so the paragraph goes on. */
const FULL = 25;
/** A gap between lines this many times the usual leading starts a paragraph. */
const GAP = 1.6;
/** And this many times it ends a list item, where the line under it stands back out. */
const ITEM_GAP = 1.2;
/** The usual leading of a column too short to tell. */
const LEADING = 13;
/** A labelled line wraps onto lines set in by no more than this; further in after a full stop, or back out, a paragraph starts. */
const HANG = 12;
/** Lines whose starts are this close stand under each other: in a list item, and in a paragraph. */
const ALIKE = { item: 2, text: 1.5 };
/** A chapter's opening page prints its titles this much smaller, at most. */
const SMALLER = 2.1;
/** Where a sentence may end: a paragraph that stops without one runs on at the top of the next column. */
const ENDS = /[.!?:;\])\u{201D}"]$/u;

/** Where a line of runs ends. */
const endOf = (/** @type {{x: number, w: number}[]} */ row) => {
  const last = row.at(-1);
  return last ? last.x + last.w : 0;
};

/** A row's height, by its text: some books print a bullet as tall as a heading. */
const heightOf = (/** @type {Run[]} */ row) => {
  const text = row.filter((r) => !isBullet(r));
  return Math.max(...(text.length ? text : row).map((r) => r.h));
};

/** A text with what follows it: a word broken at the line's end is made whole. */
const runOn = (/** @type {string} */ text, /** @type {string} */ more) => (text.endsWith("-") ? text + more : `${text} ${more}`);

/**
 * @typedef {object} Line a line as it is read
 * @property {Run[]} row its runs, from the left
 * @property {string} text without its bullet
 * @property {number} level its heading level, 0 for the body's
 * @property {boolean} bullet whether it opens with one
 * @property {number} x where its text starts
 * @property {{page: number, x: number, y: number}} spot where its first run stands
 * @property {number} gap to the line above it, infinite at a column's top
 */
/** @typedef {{edge: number, right: number, leading: number, titled: boolean, box: boolean}} Measure a column's left and right edge and its usual leading */

/** Reads columns one after another into headings and paragraphs, and remembers what the last ones left unfinished. */
class Reader {
  /** @type {Block[]} */
  blocks = [];
  #flow;
  #levelOf;
  /** @type {{level: number, y: number}|null} the line before, none at a column's top */
  #last = null;
  /** where the text of the bullet item being read starts, so its wrapped lines join it */
  #hang = -1;
  /** @type {Block|null} the paragraph a column left unfinished, which the next column's first lines carry on */
  #open = null;
  /** @type {Block|null} one that a sidebar or a page of its own kept from being finished, for a line the register says runs on */
  #owed = null;
  /** @type {Block|undefined} the block the last line went to: not the last one written, where a column carries on past a sidebar */
  #current;
  /** whether the paragraph being read opened with a label */
  #labelled = false;
  /** whether the line before was a list item's first */
  #first = false;
  /** where the line before started and ended: a line that ran to the column's edge carries on below */
  #before = { x: -1, end: -1 };

  /**
   * @param {Flow} flow
   * @param {import("./page-columns.mjs").LevelOf} levelOf
   */
  constructor(flow, levelOf) {
    this.#flow = flow;
    this.#levelOf = levelOf;
  }

  /**
   * Reads a column.
   * @param {import("./page-columns.mjs").Column} column
   * @param {number} page
   */
  read({ rows, titled, box }, page) {
    const plain = rows.filter((row) => this.#levelOf(heightOf(row)) === 0);
    /** @type {Measure} */
    const measure = {
      edge: plain.length ? Math.min(...plain.map((row) => row[0].x)) : 0,
      right: plain.length ? Math.max(...plain.map(endOf)) : 0,
      leading: median(plain.slice(1).map((row, i) => row[0].y - plain[i][0].y).filter((d) => d > 0)) || LEADING,
      titled,
      box,
    };
    this.#before = { x: -1, end: -1 };
    for (const row of rows) this.#line(row, page, measure);
    // a new column starts with no gap to measure, and no bullet above its first line
    this.#last = null;
    if (!rows.length) return;
    this.#hang = -1;
    if (box) return;
    const end = this.#current;
    this.#owed = this.#open ?? this.#owed;
    this.#open = end?.level === 0 && !ENDS.test(end.text) ? end : null;
  }

  /** Whether one of a list's places in the register is where a line stands. */
  #at(/** @type {import("./register.mjs").Spot[]|undefined} */ list, /** @type {Line} */ { spot }) {
    return Boolean(list?.some((x) => stands(spot, x)));
  }

  /**
   * @param {Run[]} row
   * @param {number} page
   * @param {Measure} measure
   */
  #line(row, page, measure) {
    const bullet = isBullet(row[0]);
    const text = lineOf(bullet ? row.slice(1) : row);
    if (!text) return;
    const [{ x, y }] = row;
    /** @type {Line} */
    const line = { row, text, level: this.#levelOf(heightOf(row)), bullet, x: bullet ? (row.at(1)?.x ?? x) : x, spot: { page, x, y }, gap: this.#last ? y - this.#last.y : Infinity };
    // the first line of a column finishing the sentence the last column left open
    if (this.#owed && !this.#last && this.#at(this.#flow.joins, line)) this.#open = this.#owed;
    if (this.#open && this.#carriesOn(line, measure)) this.#carry(this.#open, line);
    else if (line.level) this.#heading(line);
    else this.#body(line, measure);
    this.#last = { level: line.level, y };
  }

  /** Whether a column's first line goes on with what the last column left open. */
  #carriesOn(/** @type {Line} */ line, /** @type {Measure} */ { box }) {
    return !line.level && !line.bullet && !this.#last && !box && !this.#at(this.#flow.breaks, line);
  }

  #carry(/** @type {Block} */ open, /** @type {Line} */ { text, x, row }) {
    this.#current = open;
    open.text = runOn(open.text, text);
    this.#hang = x;
    this.#before = { x, end: endOf(row) };
    this.#open = null;
  }

  #start(/** @type {Block} */ block) {
    this.#current = block;
    this.blocks.push(block);
  }

  #heading(/** @type {Line} */ { row, text, level, spot, gap }) {
    const prev = this.#current;
    // a heading the page wrapped onto a second line is one heading
    const height = Math.max(...row.map((r) => r.h));
    if (prev?.level === level && this.#last?.level === level && gap > 0 && gap <= height * WRAPPED) prev.text += ` ${text}`;
    else this.#start({ level, text, ...spot });
    this.#hang = -1;
    this.#labelled = false;
  }

  /** Whether a line with nothing of its own to start a paragraph goes on with the one above it. */
  #wraps(/** @type {Line} */ { x }, /** @type {Measure} */ { right }) {
    const { level, text } = this.#current ?? { level: -1, text: "" };
    const { x: above, end } = this.#before;
    const inBy = x - above;
    if (this.#labelled && inBy > -INDENT && (inBy <= HANG || !ENDS.test(text))) return true;
    if (this.#hang >= 0 && Math.abs(x - this.#hang) <= ALIKE.item) return true;
    return level === 0 && this.#last?.level === 0 && Math.abs(inBy) <= ALIKE.text && end >= right - FULL;
  }

  /** Whether a line stands back out at the margin, under a list item's own wrapped lines or past a gap: it is not the item's. */
  #standsOut(/** @type {Line} */ { x, text, gap }, /** @type {Measure} */ { leading }) {
    if (this.#hang < 0 || x >= this.#hang - INDENT || /^\p{Ll}/u.test(text)) return false;
    return (Math.abs(this.#before.x - this.#hang) <= ALIKE.item && !this.#first) || gap > leading * ITEM_GAP;
  }

  /** Whether a line that does not wrap starts a paragraph by where it stands. */
  #startsBy(/** @type {Line} */ line, /** @type {Measure} */ measure) {
    const { x } = line;
    const above = this.#before.x;
    if (this.#standsOut(line, measure)) return true;
    if (this.#labelled && x - above <= -INDENT) return true;
    if (!this.#last && (measure.titled || measure.box)) return true;
    return x - (above >= 0 ? above : measure.edge) > INDENT || !this.#current || this.#current.level > 0;
  }

  #body(/** @type {Line} */ line, /** @type {Measure} */ measure) {
    const { text, bullet, x, spot, row } = line;
    const wide = this.#last !== null && line.gap > measure.leading * (this.#flow.gap ?? GAP);
    const label = this.#at(this.#flow.labels, line);
    const joins = this.#at(this.#flow.joins, line);
    const opens = bullet || label || wide || this.#at(this.#flow.breaks, line);
    const wraps = joins || (!opens && this.#wraps(line, measure));
    const starts = !wraps && (opens || this.#startsBy(line, measure));
    if (starts) this.#start({ level: 0, text, ...spot, ...(bullet ? { bullet: row[0].str.trim() } : {}) });
    else if (this.#current) this.#current.text = runOn(this.#current.text, text);
    this.#first = bullet;
    if (bullet || joins) this.#hang = x;
    else if (!wraps) this.#hang = -1;
    if (!wraps) this.#labelled = label;
    this.#before = { x, end: endOf(row) };
  }
}

/**
 * The adventure's text in reading order (each page's left column, then its
 * right), as headings and paragraphs. A paragraph runs on across columns and
 * pages until a heading, an indent, a bullet or a wide gap starts the next.
 * @param {Record<number, Run[]>} pages each page's runs, by page number
 * @param {Flow} flow
 * @param {Record<number, Box[]>} [skip] boxes to leave out, by page (statblocks the importer writes as actors)
 * @returns {Block[]}
 */
export function flowOf(pages, flow, skip = {}) {
  const levelOf = (/** @type {number} */ h) => flow.headings.findIndex((height, at) => Math.abs(height - h) < (at ? SAME_HEIGHT : SMALLER)) + 1;
  const reader = new Reader(flow, levelOf);
  const [first, last] = flow.pages;
  for (let n = first; n <= last; n++) {
    if (flow.omit?.includes(n)) continue;
    for (const column of columnsIn(mayHold(pages, n) ?? [], n, flow, mayHold(skip, n) ?? [], levelOf)) reader.read(column, n);
  }
  return reader.blocks;
}

/**
 * @param {number[]} values
 * @returns {number}
 */
function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

/**
 * The blocks as journal pages, one a chapter (a level-1 heading). Text before
 * the first chapter heading opens a page of its own.
 * A heading that names an imported document gets a link to it after it.
 * @param {Block[]} blocks
 * @param {string} first the name of a page with no heading of its own
 * @param {(import("./register.mjs").Spot & {uuid?: string, name?: string, html?: string})[]} [links] where a heading stands that names an imported document, or that a printed table (html) or a table to roll on (name) stands under
 * @returns {{name: string, html: string, page: number}[]} each with the page it starts on
 */
export function chaptersOf(blocks, first, links = []) {
  /** @type {{name: string, html: string, page: number}[]} */
  const out = [];
  for (const b of blocks) {
    if (b.level === 1) {
      out.push({ name: b.text, html: "", page: b.page ?? 0 });
      continue;
    }
    const page = out.at(-1) ?? { name: first, html: "", page: b.page ?? 0 };
    if (!out.length) out.push(page);
    const mark = b.bullet ? `${b.bullet === "\u{BB}" ? "\u{BB}" : "\u{2022}"} ` : "";
    page.html += b.level ? `<h${b.level}>${escPlain(b.text)}</h${b.level}>` : `<p>${mark}${escPlain(b.text)}</p>`;
    const under = b.level ? links.filter((spot) => stands(b, spot)) : [];
    page.html += under.map((x) => x.html ?? `<p>@UUID[${x.uuid}]{${escPlain(x.name ?? b.text)}}</p>`).join("");
  }
  return out;
}
