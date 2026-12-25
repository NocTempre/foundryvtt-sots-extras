/**
 * The register's ops over a page's text runs. Pure: the runs come in already
 * read from the user's PDF, so the unit tests feed made-up runs and no book
 * text is needed. docs/REGISTER.md says what a register holds and what each op
 * gives; tools/lint-register.mjs holds every register to it. Everything is
 * found by its place on the page, never by what it says.
 */

import { CIRCLES } from "../sheet/layout.mjs";

/** Two runs this close, in points, stand in the same place, or touch. */
const SAME_PLACE = 0.5;
/** A figure smaller than this share of the text beside it is a footnote's mark. */
const MARK = 0.7;
/** The numbers a pixel has. */
const RGBA = 4;

export const SCHEMA = "sots-register/2";

/** @typedef {{x: number, y: number, w: number, h: number, str: string}} Run a text run, in points from the page's top left; y is the baseline */
/** @typedef {{x0: number, y0: number, x1: number, y1: number}} Box */
/** @typedef {number|[number, number]|[number, number][]} Words which words of a place, from 0: one, the first and last of a stretch, or several stretches; -1 is the last */
/** @typedef {{op: "text"|"name"|"number"|"flag"|"pick"|"mark"|"bullets"|"dots"|"rings"|"ring", page?: number, box?: Box, boxes?: (Box & {page?: number})[], word?: Words, signed?: boolean, minutes?: boolean, whole?: boolean, split?: boolean, key?: string|number, text?: string, of?: number}} Op of: how many rings stand in the box, side by side; whole: a hyphen that ends a line is the page's, not the word's, as in a narrow column; split: a long dash, a slash or a number's stop parts two words, as in "3\u2014guards" and "1.Gate" */
/** @typedef {{page: number, x?: number, y?: number}} Spot where the first run of a heading or paragraph starts */
/** @typedef {{width: number, height: number, data: Uint8ClampedArray, scale: number}} Picture a page drawn at `scale` pixels a point, RGBA */

/** A pixel this dark in every channel is ink: a filled dot, not a red outline or the paper. */
const INK = 90;
/** The narrowest dark span, in points, that is a filled dot and not a line or a letter stroke. */
const DOT = 4;

/** A pixel this dark in every channel is a pencil's or a brush's shade. */
const SHADE = 110;
/** The share of a ring's own part of the row that is shaded once it is filled in by hand; a ring left open is its outline alone. */
const FILLED = 0.22;

/** How far a run may stand from where it was measured, in points. */
const NEAR = 2;

/**
 * Whether something stands at a spot.
 * @param {{page?: number, x?: number, y?: number}} thing
 * @param {Spot} spot
 */
export const stands = (thing, spot) => thing.page === spot.page && Math.abs((thing.x ?? Infinity) - (spot.x ?? 0)) <= NEAR && Math.abs((thing.y ?? Infinity) - (spot.y ?? 0)) <= NEAR;

/** Runs whose baselines are this close (in points) sit on one line. */
const SAME_LINE = 2;

/**
 * The lines of text inside a box: runs grouped by baseline, read left to
 * right, a space where the runs do not touch, and no space before the
 * punctuation that follows a word.
 * @param {Run[]} runs
 * @param {Box} box
 * @returns {string[]}
 */
export function linesIn(runs, box) {
  return rowsIn(runs, box).map(lineOf);
}

/**
 * The runs inside a box, grouped into rows by baseline, top to bottom, each
 * row left to right.
 * @param {Run[]} runs
 * @param {Box} box
 * @returns {Run[][]}
 */
export function rowsIn(runs, box) {
  const inside = runs
    .filter((r) => r.str.trim() && r.x >= box.x0 && r.x < box.x1 && r.y >= box.y0 && r.y <= box.y1)
    // a faux-bold run is printed twice in the same place: read it once
    .filter((r, i, all) => all.findIndex((o) => o.str === r.str && Math.abs(o.x - r.x) < SAME_PLACE && Math.abs(o.y - r.y) < SAME_PLACE) === i)
    .sort((a, b) => a.y - b.y || a.x - b.x);
  // a small number beside the text is a footnote's mark, not part of what it says
  const tallest = Math.max(...inside.map((r) => r.h));
  const isMark = (/** @type {Run} */ r) => r.h < tallest * MARK && /^\d+$/u.test(r.str.trim());
  return byLine(inside.filter((r) => !isMark(r)));
}

/**
 * Runs, from the top down, gathered into the lines they stand on, each read from the left.
 * @param {Run[]} runs
 * @returns {Run[][]}
 */
export function byLine(runs) {
  /** @type {Run[][]} */
  const rows = [];
  for (const run of runs) {
    const row = rows.at(-1);
    if (row && Math.abs(row[0].y - run.y) <= SAME_LINE) row.push(run);
    else rows.push([run]);
  }
  for (const row of rows) row.sort((a, b) => a.x - b.x);
  return rows;
}

/**
 * One row's runs as a line of text.
 * @param {Run[]} row
 */
export function lineOf(row) {
  let line = "";
  let end = -Infinity;
  for (const run of row) {
    line += (line && run.x - end > SAME_PLACE ? " " : "") + run.str;
    end = run.x + run.w;
  }
  // a glyph the PDF cannot name after a letter or a figure is a stop, as in "1.2" and "St."
  return line.replace(/(?<=[\p{L}\d])\ufffd/gu, ".").replace(/\s+/gu, " ").replace(/ (?<mark>[:;,.)])/gu, "$1").trim();
}

/** A run that is a list's bullet: one character, not a letter, a digit or what opens a quote or a remark. */
export const isBullet = (/** @type {Run} */ r) => r.str.trim().length === 1 && !/[\p{L}\p{N}("'\u2018\u201c]/u.test(r.str.trim());

/**
 * A bulleted list read across its boxes in order (a list that runs on into
 * the next column): one item a bullet, its wrapped lines joined, a word the
 * page broke with a hyphen whole again.
 * @param {Run[]} runs
 * @param {Box[]} boxes
 * @returns {string[]}
 */
export function bulletsIn(runs, boxes) {
  /** @type {string[][]} */
  const items = [];
  for (const box of boxes) {
    for (const row of rowsIn(runs, box)) {
      const bullet = isBullet(row[0]);
      const line = lineOf(bullet ? row.slice(1) : row);
      if (bullet) items.push([line]);
      else if (line) items.at(-1)?.push(line);
    }
  }
  return items.map((lines) => lines.join("\n").replaceAll("-\n", "-").replaceAll("\n", " ").replaceAll(/ (?<mark>[:;,.)])/gu, "$1"));
}

/**
 * The filled dots in a box: spans of ink across the box's height, read left
 * to right, each at least a dot wide.
 * @param {Picture} picture
 * @param {Box} box
 */
export function countDots(picture, box) {
  const { width, height, data, scale } = picture;
  const px = (/** @type {number} */ v, /** @type {number} */ most) => Math.max(0, Math.min(most - 1, Math.round(v * scale)));
  const [x0, x1, y0, y1] = [px(box.x0, width), px(box.x1, width), px(box.y0, height), px(box.y1, height)];
  let dots = 0;
  let run = 0;
  for (let x = x0; x <= x1 + 1; x++) {
    let ink = false;
    // one column past the box, with no ink, ends its last dot
    const last = x <= x1 ? y1 : y0 - 1;
    for (let y = y0; y <= last; y++) {
      const i = (y * width + x) * RGBA;
      if (data[i] < INK && data[i + 1] < INK && data[i + 2] < INK) {
        ink = true;
        break;
      }
    }
    if (ink) run++;
    else {
      if (run >= DOT * scale) dots++;
      run = 0;
    }
  }
  return dots;
}

/**
 * How much of each ring in a row is shaded: the box cut in as many equal parts as it holds rings.
 * @param {Picture} picture
 * @param {Box} box
 * @param {number} of how many rings
 * @returns {number[]} a share of each part, from 0 to 1
 */
export function shades({ width, height, data, scale }, box, of) {
  const px = (/** @type {number} */ v, /** @type {number} */ most) => Math.max(0, Math.min(most, Math.round(v * scale)));
  const [y0, y1] = [px(box.y0, height), px(box.y1, height)];
  const edge = (/** @type {number} */ i) => px(box.x0 + ((box.x1 - box.x0) * i) / of, width);
  return Array.from({ length: of }, (_, n) => {
    const [x0, x1] = [edge(n), edge(n + 1)];
    let dark = 0;
    for (let y = y0; y < y1; y++) {
      for (let x = x0; x < x1; x++) {
        const i = (y * width + x) * RGBA;
        if (data[i] < SHADE && data[i + 1] < SHADE && data[i + 2] < SHADE) dark++;
      }
    }
    return dark / Math.max(1, (x1 - x0) * (y1 - y0));
  });
}

/**
 * Where a track is marked, from its lowest number: the ring shaded the most; none where no ring is filled.
 * @param {number[]} rings
 */
function markedRing(rings) {
  const most = Math.max(...rings);
  return most > FILLED ? CIRCLES.trackMin + rings.indexOf(most) : null;
}

/**
 * The number printed nearest a mark (a ring drawn round a track's value, read
 * as text), on the mark's own line.
 * @param {Run[]} runs
 * @param {Box} box
 * @param {string} text the mark
 */
function marked(runs, box, text) {
  const inside = runs.filter((r) => r.x >= box.x0 && r.x < box.x1 && r.y >= box.y0 && r.y <= box.y1);
  const mark = inside.find((r) => r.str.trim() === text);
  if (!mark) return null;
  const centre = (/** @type {Run} */ r) => r.x + r.w / 2;
  const numbers = inside.filter((r) => /^-?\d+$/u.test(r.str.trim()));
  if (!numbers.length) return null;
  const near = numbers.reduce((a, b) => (Math.abs(centre(b) - centre(mark)) < Math.abs(centre(a) - centre(mark)) ? b : a), numbers[0]);
  return Number(near.str.trim());
}

/** Numbers a book writes as words, in no book's own wording. */
const NUMBER_WORDS = /** @type {Partial<Record<string, number>>} */ ({ no: 0, none: 0, zero: 0, a: 1, an: 1, another: 1, one: 1, once: 1, pair: 2, extra: 1, two: 2, twice: 2, second: 2, half: 2, halves: 2, doubled: 2, three: 3, thrice: 3, third: 3, tripled: 3, four: 4, quarter: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, dozen: 12 });

/**
 * Lines as one text: a word the page broke at its hyphen is whole again.
 * @param {string[]} lines
 */
export const joined = (lines) => lines.join("\n").replace(/-\n/gu, "-").replace(/\s+/gu, " ").trim();

/**
 * The words of a text, two numbers a dash joins counted as two.
 * @param {string} text
 * @param {boolean} [split] whether a long dash, a slash or a number's stop parts words as a space does
 */
export const wordsIn = (text, split = false) => text.split(split ? /[\s\u2014/]+|(?<=\d)[–−-](?=\d)|(?<=\d\.)(?=\p{L})/u : /\s+|(?<=\d)[–−-](?=\d)/u).filter(Boolean);

/**
 * The words a place names, as stretches of the text.
 * @param {string} text
 * @param {Words|undefined} word
 * @param {boolean} [split] whether a long dash or a slash parts words
 * @returns {string}
 */
function wordsAt(text, word, split = false) {
  if (word === undefined) return text;
  let end = 0;
  const all = wordsIn(text, split).map((w) => ({ from: (end = text.indexOf(w, end)), to: (end += w.length) }));
  const whichStretches = () => {
    if (typeof word === "number") return [[word, word]];
    return /** @type {[number, number][]} */ (Array.isArray(word[0]) ? word : [word]);
  };
  const stretches = whichStretches();
  // cut from the text itself, so the dash between two numbers stays
  const cuts = stretches.map(([from, to]) => ({ from: (from < 0 ? all.at(-1) : all[from])?.from ?? text.length, to: (to < 0 ? all.at(-1) : (all[to] ?? all.at(-1)))?.to ?? 0 })).filter((c) => c.from < c.to);
  // a note in brackets left out between two stretches leaves the comma or stop after it
  return cuts.map((c, i) => (i ? `${/[\])](?<mark>[.,;:])\s*$/u.exec(text.slice(cuts[i - 1].to, c.from))?.[1] ?? ""} ` : "") + text.slice(c.from, c.to)).join("");
}

/** What joins a text to what stands before or after it, at its ends. */
const JOINTS = /^[\s,;:]+|[\s,;:]+$/gu;

/**
 * A text without a bracket or quote at one end that has no partner in it.
 * @param {string} text
 */
function paired(text) {
  let out = text;
  for (const [open, close] of ["()", "[]", "“”"]) {
    if (out.startsWith(open) && !out.includes(close)) out = out.slice(1);
    if (/** @type {string} */ (out).endsWith(close) && !out.includes(open)) out = out.slice(0, -1);
  }
  return out;
}

/** A name without the punctuation, brackets or quotes round it. */
const nameIn = (/** @type {string} */ text) => text.replace(/^[^\p{L}\p{N}+−–-]+|[^\p{L}\p{N}]+$/gu, "");

/**
 * The first number a text holds, in figures, or as a word where it has no figures.
 * @param {string} text
 * @param {boolean} [signed] whether its sign counts
 * @returns {number|null}
 */
export function numberIn(text, signed = false) {
  const words = wordsIn(text);
  const figures = words.map((w) => /(?<sign>[+−–-]?)(?<figure>\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)/u.exec(w)).find(Boolean);
  if (figures) return Number(figures[2].replaceAll(",", "")) * (signed && /[−–-]/u.test(figures[1]) ? -1 : 1);
  const said = words.map((w) => nameIn(w).toLowerCase());
  const at = said.findIndex((w) => NUMBER_WORDS[w] !== undefined);
  const n = NUMBER_WORDS[said[at] ?? ""] ?? null;
  // "two dozen" is one number
  return n !== null && said[at + 1] === "dozen" ? n * Number(NUMBER_WORDS.dozen) : n;
}

/** Units of time in minutes, and the parts of one a book writes as words, in no book's own wording. */
const UNITS = /** @type {Partial<Record<string, number>>} */ ({ minute: 1, minutes: 1, hour: 60, hours: 60 });
const PARTS = /** @type {Partial<Record<string, number>>} */ ({ half: 0.5, quarter: 0.25 });

/**
 * The minutes a length of time comes to; null for a text that names no unit of it.
 * @param {string} text such as "10 minutes", "two hours" or "half an hour"
 */
export function minutesIn(text) {
  const said = wordsIn(text).flatMap((w) => nameIn(w).toLowerCase().split("-"));
  const [unit, part] = [UNITS, PARTS].map((of) => said.map((w) => of[w]).find(Boolean));
  return unit ? unit * (part ?? numberIn(text) ?? 1) : null;
}

/** What an op makes of a text it read; one with a key of its own gives that where there is any text. */
const READS = /** @type {Partial<Record<string, (said: string, op: Op) => string|number|boolean|null>>} */ ({
  text: (said, op) => (op.word === undefined ? said : paired(said.replace(JOINTS, ""))) || null,
  name: (said) => nameIn(said.replace(/\s+/gu, " ")) || null,
  number: (said, op) => (op.minutes ? minutesIn(said) : numberIn(said, op.signed)),
  flag: Boolean,
});

/**
 * What an op that looks at ink finds; undefined for any other.
 * @param {Op} op
 * @param {Picture|undefined} picture
 */
function inked(op, picture) {
  if (!["dots", "rings", "ring"].includes(op.op)) return undefined;
  if (!picture || !op.box) return null;
  if (op.op === "dots") return countDots(picture, op.box);
  if (!op.of) return null;
  const rings = shades(picture, op.box, op.of);
  return op.op === "ring" ? markedRing(rings) : rings.filter((x) => x > FILLED).length;
}

/**
 * Runs one op over a page's runs, and its picture for the ops that look at
 * ink. A miss is `null`, never a default.
 * @param {Op} op
 * @param {Run[]} runs
 * @param {Picture} [picture] needed by the ops that look at ink only
 * @param {string} [own] the text of the paragraph the op's row stands at, read where the op has no box
 * @param {(page: number) => Run[]} [pageOf] another page's runs, for a text that runs on over the page
 * @returns {string|number|boolean|string[]|null}
 */
export function runOp(op, runs, picture, own = "", pageOf = () => runs) {
  const boxes = /** @type {(Box & {page?: number})[]} */ (op.boxes ?? (op.box ? [op.box] : []));
  if (op.op === "bullets") {
    const items = bulletsIn(runs, boxes);
    return items.length ? items : null;
  }
  const ink = inked(op, picture);
  if (ink !== undefined) return ink;
  if (op.op === "mark") return op.box ? marked(runs, op.box, String(op.text)) : null;
  const lines = boxes.length ? boxes.flatMap((box) => linesIn(box.page === undefined ? runs : pageOf(box.page), box)) : [own];
  const text = op.whole ? lines.join("\n").replace(/(?<letter>\p{L})-\n(?=\p{Ll})/gu, "$1") : lines.join("\n");
  const said = op.word === undefined ? text : wordsAt(joined([text]), op.word, op.split);
  const read = Object.hasOwn(READS, op.op) ? READS[op.op] : null;
  if (read) return read(said, op);
  return said ? (op.key ?? null) : null;
}

/**
 * Whether a PDF is this register's book: its page count, and the short title
 * its probe box holds.
 * @param {{pages: number, probe: {page: number, box: Box, text: string}}} book
 * @param {number} pages the PDF's page count
 * @param {(page: number) => Promise<Run[]>} read the runs of one page
 */
export async function isBook(book, pages, read) {
  if (pages !== book.pages) return false;
  return linesIn(await read(book.probe.page), book.probe.box).join(" ") === book.probe.text;
}
