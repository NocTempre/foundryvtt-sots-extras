/**
 * A page's text cut into the columns it is read in: where its gutter runs,
 * which of its lines stand in a box across both columns, and which in a
 * sidebar or a footnote. Pure, so the unit tests check it without Foundry.
 */

import { byLine, isBullet } from "./register.mjs";

/** @typedef {import("./register.mjs").Run} Run */
/** @typedef {import("./register.mjs").Box} Box */
/** @typedef {import("./adventure.mjs").Flow} Flow */
/** @typedef {(h: number) => number} LevelOf the heading level text of a height has, 0 for the body's */
/** @typedef {{runs: Run[], title: Run[], aside: boolean}} Slice a part of a page read before the next, with the title it opens with; aside: a sidebar or a footnote */
/** @typedef {{rows: Run[][], titled: boolean, box: boolean}} Column its lines from the top down, whether a title opens its slice, and whether it is a box set apart and no column of the page */

/** Runs whose baselines are this close (in points) sit on one line. */
export const SAME_LINE = 2;
/** A line this far right of its column's left edge starts a paragraph. */
export const INDENT = 8;
/** A heading's next line stands within this many times its height below it. */
export const WRAPPED = 1.3;
/** Two heights this close are the same. */
export const SAME_HEIGHT = 0.6;

/** How far past the split the right column may start, how many lines there make it a column (or lines a box), and how far left of it the gutter runs. */
const REACH = 40;
const SEVERAL = 3;
const BESIDE = 6;
/** Text lower than this may be a raised number, and stands this close to what it follows. */
const RAISED = 7;
const TOUCHING = 1.5;
/** How far beside and above its text a footnote's number stands. */
const NOTE = { beside: 6, above: 5 };
/** Two stories one under another: how near level their columns start, the gap over the lower one, and the room clear above it. */
const LEVEL = 8;
const STORY_GAP = 24;
const CLEAR = 10;
/** A line this far past the gutter on both sides runs across it. */
const ACROSS = 20;
/** How far above a box its heading stands, and how far under it its short last line. */
const HEADING = 40;
const LAST_LINE = 16;
/** Lettering this much larger than a heading is drawn, not set. */
const DRAWN = 2;

/**
 * A page's gutter: books alternate their margins, so the right column starts
 * at the leftmost place several runs past the register's split start, and the
 * gutter is just left of it.
 * @param {Run[]} runs
 * @param {number} split
 */
function gutterOf(runs, split) {
  /** @type {Map<number, number>} */
  const starts = new Map();
  for (const r of runs) {
    const x = Math.round(r.x);
    if (x >= split && x <= split + REACH) starts.set(x, (starts.get(x) ?? 0) + 1);
  }
  // the leftmost place several lines start: the column's bullets, or its text where it has none
  const best = [...starts].filter(([, n]) => n >= SEVERAL).sort((a, b) => a[0] - b[0]).at(0);
  if (!best) return split;
  // a page with only a bullet or two in that column: one opens its line, not a dash inside another's
  const bullets = runs.filter((r) => isBullet(r) && r.x >= split && r.x < best[0] && !runs.some((o) => o !== r && Math.abs(o.y - r.y) <= SAME_LINE && o.x < r.x && r.x - (o.x + o.w) < INDENT));
  return Math.min(best[0], ...bullets.map((r) => r.x)) - BESIDE;
}

/**
 * A page's runs with each raised ordinal ending ("nd" after a 2), and each
 * raised footnote number, on the line of what it follows, which would
 * otherwise read as a line above it.
 * @param {Run[]} runs
 */
const settled = (runs) =>
  runs.map((r) => {
    const mark = /^\d$/u.test(r.str.trim()) && r.h < RAISED;
    if (!mark && !/^(?:st|nd|rd|th)$/u.test(r.str.trim())) return r;
    const number = runs.find((o) => (mark ? o !== r : /\d$/u.test(o.str)) && o.h > r.h && Math.abs(o.x + o.w - r.x) < TOUCHING && Math.abs(o.y - r.y) < o.h);
    return number ? { ...r, y: number.y, ...(mark ? { str: "\u{2070}\u{B9}\u{B2}\u{B3}\u{2074}\u{2075}\u{2076}\u{2077}\u{2078}\u{2079}"[Number(r.str)] } : {}) } : r;
  });

/**
 * Whether a run sits inside a box.
 * @param {Run} r
 * @param {Box} b
 */
const inside = (r, b) => r.x >= b.x0 && r.x < b.x1 && r.y >= b.y0 && r.y <= b.y1;

/**
 * Where a page sets one story under another, each in both columns: the lower
 * one's title stands on the left, and level with it the right column starts
 * afresh after a gap.
 * @param {Run[]} runs
 * @param {number} gutter
 * @param {(h: number) => number} levelOf
 * @returns {number[]} the y of each such start
 */
function storiesOf(runs, gutter, levelOf) {
  const right = runs.filter((r) => r.x >= gutter).sort((a, b) => a.y - b.y);
  return runs
    .filter((r) => r.x < gutter && levelOf(r.h) === 2 && !isBullet(r))
    .flatMap((title) => {
      const i = right.findIndex((r) => r.y >= title.y - LEVEL);
      const first = right[i];
      if (i < 1 || first.y > title.y + SAME_LINE || first.y - right[i - 1].y < STORY_GAP || levelOf(first.h)) return [];
      return runs.some((r) => r.x < gutter && r.y < first.y && r.y > first.y - CLEAR) ? [] : [first.y];
    });
}

/**
 * A page cut at the titles that run across its columns, and between stories
 * set one under another: what stands above a cut is read, both columns,
 * before what stands below it.
 * @param {Run[]} runs
 * @param {number} gutter
 * @param {(h: number) => number} levelOf
 * @returns {{runs: Run[], title: Run[]}[]} each with the title it opens with
 */
function slicesOf(runs, gutter, levelOf) {
  const large = runs.filter((r) => levelOf(r.h) === 1);
  const rowAt = (/** @type {number} */ y) => large.filter((r) => Math.abs(r.y - y) <= SAME_LINE);
  const lines = [...new Set(large.map((r) => r.y))];
  // a title's second line belongs to its first
  const under = (/** @type {number} */ y) => lines.some((o) => y - o > SAME_LINE && y - o <= rowAt(y)[0].h * WRAPPED);
  const across = lines.filter((y) => !under(y)).filter((y) => Math.min(...rowAt(y).map((r) => r.x)) < gutter - ACROSS && Math.max(...rowAt(y).map((r) => r.x + r.w)) > gutter + ACROSS);
  const cuts = [...across, ...storiesOf(runs, gutter, levelOf)].sort((a, b) => a - b);
  const place = (/** @type {Run} */ r) => cuts.filter((y) => r.y >= y - SAME_LINE).length;
  return Array.from({ length: cuts.length + 1 }, (_, i) => ({ runs: runs.filter((r) => place(r) === i), title: across.includes(cuts[i - 1]) ? large.filter((r) => r.y >= cuts[i - 1] - SAME_LINE && r.y - cuts[i - 1] <= r.h * WRAPPED) : [] })).filter((slice) => slice.runs.length);
}

/**
 * Whether two runs are parts of one line, with no more than a space between.
 * @param {Run} a
 * @param {Run} b
 */
const joined = (a, b) => a !== b && Math.abs(a.y - b.y) <= SAME_LINE && Math.max(a.x, b.x) - Math.min(a.x + a.w, b.x + b.w) < INDENT;

/**
 * The boxes a page sets across both its columns, each by the body lines that
 * cross the gutter: text in two columns between two lines ends one box, and a
 * lone line or two is no box.
 * @param {Run[]} lines the body runs that cross the gutter
 * @param {Run[]} runs
 * @param {number} gutter
 * @returns {Run[][]}
 */
function boxesOf(lines, runs, gutter) {
  // a right column's line: it starts past the gutter, and not where another run on its line left off
  const beside = runs.filter((r) => r.x >= gutter && runs.every((o) => !(o !== r && Math.abs(o.y - r.y) <= SAME_LINE && o.x < r.x && r.x - (o.x + o.w) < INDENT)));
  /** @type {Run[][]} */
  const boxes = [];
  for (const line of [...lines].sort((a, b) => a.y - b.y)) {
    const box = boxes.at(-1);
    const from = box?.at(-1)?.y ?? 0;
    const apart = beside.filter((r) => r.y > from + SAME_LINE && r.y < line.y - SAME_LINE);
    if (box && new Set(apart.map((r) => Math.round(r.y))).size < SEVERAL) box.push(line);
    else boxes.push([line]);
  }
  return boxes.filter((box) => new Set(box.map((r) => Math.round(r.y))).size >= SEVERAL);
}

/**
 * What a page sets apart from its columns: each sidebar, then the footnotes under either column.
 * @param {Run[]} runs
 * @param {Run[]} body the whole page's, left-out boxes with it
 * @param {number} gutter
 * @param {{asides: Box[], notes: number|undefined}} by the sidebars, and the height of a footnote's text
 * @returns {Run[][]}
 */
function apartOf(runs, body, gutter, { asides, notes }) {
  // a footnote's number stands raised at its first line's start
  const opens = (/** @type {Run} */ r, /** @type {number} */ height) => r.h < RAISED && body.some((o) => o !== r && Math.abs(o.h - height) < SAME_HEIGHT && o.x - (r.x + r.w) < NOTE.beside && o.x > r.x && Math.abs(o.y - r.y) < NOTE.above);
  const isNote = (/** @type {Run} */ r) => notes !== undefined && (Math.abs(r.h - notes) < SAME_HEIGHT || opens(r, notes));
  const under = runs.filter((r) => isNote(r) && asides.every((b) => !inside(r, b)));
  return [...asides.map((b) => runs.filter((r) => inside(r, b))), under.filter((r) => r.x < gutter), under.filter((r) => r.x >= gutter)].filter((some) => some.length);
}

/**
 * Where a box across both columns starts and ends on its page.
 * @param {Run[]} across its body lines that cross the gutter
 * @param {Run[]} runs
 * @param {(r: Run) => boolean} crosses
 * @param {LevelOf} levelOf
 */
function bandOf(across, runs, crosses, levelOf) {
  const highest = Math.min(...across.map((r) => r.y));
  // the box's own heading sits just above its first line
  const above = runs.filter((r) => levelOf(r.h) > 0 && !isBullet(r) && r.y < highest && r.y > highest - HEADING);
  const title = above.filter((r) => crosses(r) || above.some((o) => joined(r, o) && crosses({ ...r, x: Math.min(r.x, o.x), w: Math.max(r.x + r.w, o.x + o.w) - Math.min(r.x, o.x) })));
  const top = Math.min(highest, ...title.map((r) => r.y)) - SAME_LINE;
  let bottom = Math.max(...across.map((r) => r.y)) + SAME_LINE;
  // the box's last line can be short: it starts where one of the box's lines does, one line below
  for (const r of [...runs].sort((p, q) => p.y - q.y)) {
    if (r.y > bottom && r.y - bottom <= LAST_LINE && across.some((l) => Math.abs(r.x - l.x) <= SAME_LINE)) bottom = r.y + SAME_LINE;
  }
  return { top, bottom };
}

/**
 * A slice's columns in reading order: the left one, the right one, then each
 * box across both, so the columns' text runs on past it.
 * @param {Slice} slice
 * @param {number} gutter
 * @param {LevelOf} levelOf
 * @returns {Column[]}
 */
function columnsOf({ runs, title, aside }, gutter, levelOf) {
  const crosses = (/** @type {Run} */ r) => r.x < gutter - ACROSS && r.x + r.w > gutter + ACROSS;
  // body lines across the gutter make a box; a heading alone across it is a title in the flow
  const lines = runs.filter((r) => crosses(r) && levelOf(r.h) === 0);
  const bands = aside ? [{ top: 0, bottom: Infinity }] : boxesOf(lines, runs, gutter).map((across) => bandOf(across, runs, crosses, levelOf));
  const placeOf = (/** @type {Run} */ r) => bands.findIndex((b) => r.y >= b.top && r.y <= b.bottom);
  const free = runs.filter((r) => placeOf(r) < 0);
  const isLeft = (/** @type {Run} */ r) => r.x < gutter || title.includes(r);
  const column = (/** @type {Run[]} */ some, /** @type {boolean} */ box) => ({ rows: byLine(some.toSorted((a, b) => a.y - b.y || a.x - b.x)), titled: title.length > 0, box });
  return [
    column(free.filter(isLeft), false),
    column(free.filter((r) => !isLeft(r)), false),
    ...bands.map((_, i) => column(runs.filter((r) => placeOf(r) === i), true)),
  ];
}

/**
 * A page's columns in reading order.
 * @param {Run[]} runs the page's
 * @param {number} n the page
 * @param {Flow} flow
 * @param {Box[]} skip boxes to leave out
 * @param {LevelOf} levelOf
 * @returns {Column[]}
 */
export function columnsIn(runs, n, flow, skip, levelOf) {
  const [largest, second] = flow.headings;
  // lettering larger than the largest heading, or of no heading's size, is a title drawn as art, not text to read
  const drawn = (/** @type {Run} */ r) => r.h > largest + DRAWN || (r.h > second + DRAWN && !levelOf(r.h));
  const { left = -Infinity, right = Infinity } = flow;
  const body = settled(runs).filter((r) => r.str.trim() && !drawn(r) && r.y > flow.top && r.y < flow.bottom && r.x >= left && r.x < right);
  // the gutter is the whole page's, a left-out box's lines with it
  const gutter = gutterOf(body, flow.split);
  const read = body.filter((r) => skip.every((b) => !inside(r, b)));
  const apart = apartOf(read, body, gutter, { asides: (flow.asides ?? []).filter((b) => b.page === n), notes: flow.notes });
  const printed = read.filter((r) => apart.every((some) => !some.includes(r)));
  const slices = [...slicesOf(printed, gutter, levelOf).map((x) => ({ ...x, aside: false })), ...apart.map((some) => ({ runs: some, title: [], aside: true }))];
  return slices.flatMap((slice) => columnsOf(slice, gutter, levelOf));
}
