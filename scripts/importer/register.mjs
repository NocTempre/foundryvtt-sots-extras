/**
 * The register's ops over a page's text runs. Pure: the runs come in already
 * read from the user's PDF, so the unit tests feed made-up runs and no book
 * text is needed.
 *
 * A register is `register/<book>.json`, one a book: where on which page the
 * importer reads, never what it reads. Its keys, for every kind of entry, are
 * held by tools/lint-register.mjs, and no string runs over 60 characters.
 * - `schema`: the op set below, frozen per version.
 * - `pdfjs`: the pdf.js the boxes were measured with, Foundry's own. Another
 *   version is refused with a message.
 * - `book`: its id, label and page count, and `probe`, a short title read off
 *   one page to tell it is the right PDF.
 * - `layouts`: a form printed on many pages, such as a hero's sheet. Where its
 *   `anchor` label stands on a page moves every box by the same amount.
 * - `entries`: by neutral key (`foe1`), the `kind` of document each becomes and
 *   an op for every field it takes.
 *
 * An op reads the runs inside its box, in points from the page's top left:
 * - `text`: the box's text, one line a row.
 * - `value`: the number `pattern`'s first group matches.
 * - `flag`: whether `pattern` matches.
 * - `words`: the words `pattern`'s first group matches, or with `keys` the module's own key for them; words with no key are a blank.
 * - `mark`: the number printed nearest a drawn mark, `text`, on its line.
 * - `bullets`: a list read across `boxes` in order, an item a bullet.
 * - `dots`: the filled dots, read off a picture of the page.
 * A miss never writes a default: the field stays blank and the import says so.
 */

export const SCHEMA = "sots-register/1";

/** @typedef {{x: number, y: number, w: number, h: number, str: string}} Run a text run, in points from the page's top left; y is the baseline */
/** @typedef {{x0: number, y0: number, x1: number, y1: number}} Box */
/** @typedef {{op: "text", box: Box, part?: "label"|"rest"} | {op: "dots", box: Box} | {op: "value"|"flag"|"words", box: Box, pattern: string, words?: Record<string, number>, keys?: Record<string, string>} | {op: "mark", box: Box, text: string} | {op: "bullets", boxes: Box[]}} Op */
/** @typedef {{width: number, height: number, data: Uint8ClampedArray, scale: number}} Picture a page drawn at `scale` pixels a point, RGBA */

/** A pixel this dark in every channel is ink: a filled dot, not a red outline or the paper. */
const INK = 90;
/** The narrowest dark span, in points, that is a filled dot and not a line or a letter stroke. */
const DOT = 4;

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
    .filter((r, i, all) => all.findIndex((o) => o.str === r.str && Math.abs(o.x - r.x) < 0.5 && Math.abs(o.y - r.y) < 0.5) === i)
    .sort((a, b) => a.y - b.y || a.x - b.x);
  // a small number beside the text is a footnote's mark, not part of what it says
  const tallest = Math.max(...inside.map((r) => r.h));
  const isMark = (/** @type {Run} */ r) => r.h < tallest * 0.7 && /^\d+$/.test(r.str.trim());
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
    line += (line && run.x - end > 0.5 ? " " : "") + run.str;
    end = run.x + run.w;
  }
  return line.replace(/\s+/g, " ").replace(/ ([:;,.)])/g, "$1").trim();
}

/** A run that is a list's bullet: one character, not a letter or a digit. */
export const isBullet = (/** @type {Run} */ r) => r.str.trim().length === 1 && !/[\p{L}\p{N}]/u.test(r.str.trim());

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
      else if (items.length && line) items[items.length - 1].push(line);
    }
  }
  return items.map((lines) => lines.join("\n").replace(/-\n/g, "-").replace(/\n/g, " ").replace(/ ([:;,.)])/g, "$1"));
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
    for (let y = y0; y <= y1 && x <= x1; y++) {
      const i = (y * width + x) * 4;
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
  const numbers = inside.filter((r) => /^-?\d+$/.test(r.str.trim()));
  if (!numbers.length) return null;
  const near = numbers.reduce((a, b) => (Math.abs(centre(b) - centre(mark)) < Math.abs(centre(a) - centre(mark)) ? b : a));
  return Number(near.str.trim());
}

/**
 * Runs one op over a page's runs, and its picture for the ops that look at
 * ink. A miss is `null`, never a default.
 * @param {Op} op
 * @param {Run[]} runs
 * @param {Picture} [picture] needed by `dots` only
 * @returns {string|number|boolean|string[]|null}
 */
export function runOp(op, runs, picture) {
  if (op.op === "bullets") {
    const items = bulletsIn(runs, op.boxes);
    return items.length ? items : null;
  }
  if (op.op === "dots") return picture ? countDots(picture, op.box) : null;
  if (op.op === "mark") return marked(runs, op.box, op.text);
  const lines = linesIn(runs, op.box);
  if (op.op === "text") {
    const said = lines.join("\n");
    // a paragraph that opens with its own name and a colon: the name, or what follows it
    const colon = said.indexOf(":");
    return (op.part && colon > 0 ? (op.part === "label" ? said.slice(0, colon) : said.slice(colon + 1)).trim() : said) || null;
  }
  const match = lines.join(" ").match(new RegExp(/** @type {{pattern: string}} */ (op).pattern));
  if (op.op === "flag") return Boolean(match);
  if (!match) return null;
  // words: the pattern's first group as printed, such as a name inside a sentence
  if (op.op === "words") {
    const said = String(match[1]).trim();
    return (op.keys ? op.keys[said] : said) || null;
  }
  // a number printed as a word ("half") reads through the op's own table
  const words = /** @type {{words?: Record<string, number>}} */ (op).words;
  const n = words && String(match[1]).toLowerCase() in words ? words[String(match[1]).toLowerCase()] : Number(match[1]);
  return Number.isFinite(n) ? n : null;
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
