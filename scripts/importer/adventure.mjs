/**
 * What a register's `adventure` entry becomes: the book's adventure text as
 * GM journal pages, one a chapter, and the scenes' lead-ins and lead-outs as
 * a scene map. Pure, so the unit tests check it without Foundry.
 */

import { byLine, isBullet, lineOf, stands } from "./register.mjs";
import { escPlain } from "../text.mjs";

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
/** @typedef {{n: number, title: string, ins: number[], outs: number[], leads: boolean, kind?: string, starts?: string}} Scene starts: what starts a scene no lead goes to */
/** @typedef {{from: number, to: number, style: "solid"|"faded"|"dashed", check: boolean}} Edge */

/** Runs whose baselines are this close (in points) sit on one line. */
const SAME_LINE = 2;
/** A line this far right of its column's left edge starts a paragraph. */
const INDENT = 8;
/** A line ending this close to its column's right edge ran full width, so the paragraph goes on. */
const FULL = 25;
/** A gap between lines this many times the usual leading starts a paragraph. */
const GAP = 1.6;

/** A labelled line wraps onto lines set in by no more than this; further in after a full stop, or back out, a paragraph starts. */
const HANG = 12;

/** Where a sentence may end: a paragraph that stops without one runs on at the top of the next column. */
/** Where a line of runs ends. */
const endOf = (/** @type {{x: number, w: number}[]} */ row) => {
  const last = row.at(-1);
  return last ? last.x + last.w : 0;
};
const ENDS = /[.!?:;\])\u{201D}"]$/u;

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
    if (x >= split && x <= split + 40) starts.set(x, (starts.get(x) ?? 0) + 1);
  }
  // the leftmost place several lines start: the column's bullets, or its text where it has none
  const best = [...starts].filter(([, n]) => n >= 3).sort((a, b) => a[0] - b[0])[0];
  if (!best) return split;
  // a page with only a bullet or two in that column: one opens its line, not a dash inside another's
  const bullets = runs.filter((r) => isBullet(r) && r.x >= split && r.x < best[0] && !runs.some((o) => o !== r && Math.abs(o.y - r.y) <= SAME_LINE && o.x < r.x && r.x - (o.x + o.w) < INDENT));
  return Math.min(best[0], ...bullets.map((r) => r.x)) - 6;
}

/**
 * A page's runs with each raised ordinal ending ("nd" after a 2), and each
 * raised footnote number, on the line of what it follows, which would
 * otherwise read as a line above it.
 * @param {Run[]} runs
 */
const settled = (runs) =>
  runs.map((r) => {
    const mark = /^\d$/u.test(r.str.trim()) && r.h < 7;
    if (!mark && !/^(?:st|nd|rd|th)$/u.test(r.str.trim())) return r;
    const number = runs.find((o) => (mark ? o !== r : /\d$/u.test(o.str)) && o.h > r.h && Math.abs(o.x + o.w - r.x) < 1.5 && Math.abs(o.y - r.y) < o.h);
    return number ? { ...r, y: number.y, ...(mark ? { str: "\u{2070}\u{B9}\u{B2}\u{B3}\u{2074}\u{2075}\u{2076}\u{2077}\u{2078}\u{2079}"[Number(r.str)] } : {}) } : r;
  });

/** A row's height, by its text: some books print a bullet as tall as a heading. */
const heightOf = (/** @type {Run[]} */ row) => {
  const text = row.filter((r) => !isBullet(r));
  return Math.max(...(text.length ? text : row).map((r) => r.h));
};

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
      const i = right.findIndex((r) => r.y >= title.y - 8);
      const first = right[i];
      if (i < 1 || first.y > title.y + SAME_LINE || first.y - right[i - 1].y < 24 || levelOf(first.h)) return [];
      return runs.some((r) => r.x < gutter && r.y < first.y && r.y > first.y - 10) ? [] : [first.y];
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
  const under = (/** @type {number} */ y) => lines.some((o) => y - o > SAME_LINE && y - o <= rowAt(y)[0].h * 1.3);
  const across = lines.filter((y) => !under(y)).filter((y) => Math.min(...rowAt(y).map((r) => r.x)) < gutter - 20 && Math.max(...rowAt(y).map((r) => r.x + r.w)) > gutter + 20);
  const cuts = [...across, ...storiesOf(runs, gutter, levelOf)].sort((a, b) => a - b);
  const place = (/** @type {Run} */ r) => cuts.filter((y) => r.y >= y - SAME_LINE).length;
  return Array.from({ length: cuts.length + 1 }, (_, i) => ({ runs: runs.filter((r) => place(r) === i), title: across.includes(cuts[i - 1]) ? large.filter((r) => r.y >= cuts[i - 1] - SAME_LINE && r.y - cuts[i - 1] <= r.h * 1.3) : [] })).filter((slice) => slice.runs.length);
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
    if (box && new Set(apart.map((r) => Math.round(r.y))).size < 3) box.push(line);
    else boxes.push([line]);
  }
  return boxes.filter((box) => new Set(box.map((r) => Math.round(r.y))).size >= 3);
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
  /** @type {Block[]} */
  const blocks = [];
  /** @type {{level: number, y: number}|null} */
  let last = null;
  /** where the text of the bullet item being read starts, so its wrapped lines join it */
  let hang = -1;
  /** the paragraph a column left unfinished, which the next column's first lines carry on */
  /** @type {Block|null} */
  let open = null;
  /** one that a sidebar or a page of its own kept from being finished, for a line the register says runs on */
  /** @type {Block|null} */
  let owed = null;
  /** the block the last line went to: not the last one written, where a column carries on past a sidebar */
  /** @type {Block|undefined} */
  let current;
  const start = (/** @type {Block} */ block) => blocks.push((current = block));
  /** whether the paragraph being read opened with a label */
  let labelled = false;
  /** whether the line before was a list item's first */
  let first = false;
  const levelOf = (/** @type {number} */ h) => {
    // a chapter's opening page prints its titles a little smaller
    const i = flow.headings.findIndex((height, at) => Math.abs(height - h) < (at ? 0.6 : 2.1));
    return i === -1 ? 0 : i + 1;
  };
  for (let n = flow.pages[0]; n <= flow.pages[1]; n++) {
    if (flow.omit?.includes(n)) continue;
    // lettering larger than the largest heading, or of no heading's size, is a title drawn as art, not text to read
    const art = flow.headings[0] + 2;
    const drawn = (/** @type {Run} */ r) => r.h > art || (r.h > flow.headings[1] + 2 && !levelOf(r.h));
    const body = settled(pages[n] ?? []).filter((r) => r.str.trim() && !drawn(r) && r.y > flow.top && r.y < flow.bottom && r.x >= (flow.left ?? -Infinity) && r.x < (flow.right ?? Infinity));
    // the gutter is the whole page's, a left-out box's lines with it
    const gutter = gutterOf(body, flow.split);
    const asides = (flow.asides ?? []).filter((b) => b.page === n);
    // a footnote's number stands raised at its first line's start
    const note = (/** @type {Run} */ r) => flow.notes !== undefined && (Math.abs(r.h - flow.notes) < 0.6 || (r.h < 7 && body.some((o) => o !== r && Math.abs(o.h - Number(flow.notes)) < 0.6 && o.x - (r.x + r.w) < 6 && o.x > r.x && Math.abs(o.y - r.y) < 5)));
    const left = body.filter((r) => (skip[n] ?? []).every((b) => !inside(r, b)));
    const apart = [...asides.map((b) => left.filter((r) => inside(r, b))), ...[(/** @type {Run} */ r) => r.x < gutter, (/** @type {Run} */ r) => r.x >= gutter].map((side) => left.filter((r) => side(r) && note(r) && asides.every((b) => !inside(r, b))))].filter((runs) => runs.length);
    const printed = left.filter((r) => apart.every((runs) => !runs.includes(r)));
    const slices = slicesOf(printed, gutter, levelOf);
    for (const { runs, title: opener, aside } of [...slices.map((x) => ({ ...x, aside: false })), ...apart.map((lines) => ({ runs: lines, title: /** @type {Run[]} */ ([]), aside: true }))]) {
      // a box across both columns (a sidebar) is read after them, so the columns' text runs on past it
      // body lines across the gutter make a box; a heading alone across it is a title in the flow
      const crosses = (/** @type {Run} */ r) => r.x < gutter - 20 && r.x + r.w > gutter + 20;
      const lines = runs.filter((r) => crosses(r) && levelOf(r.h) === 0);
      const bands = aside ? [{ top: 0, bottom: Infinity }] : boxesOf(lines, runs, gutter).map((across) => {
        const highest = Math.min(...across.map((r) => r.y));
        // the box's own heading sits just above its first line
        const above = runs.filter((r) => levelOf(r.h) > 0 && !isBullet(r) && r.y < highest && r.y > highest - 40);
        const title = above.filter((r) => crosses(r) || above.some((o) => joined(r, o) && crosses({ ...r, x: Math.min(r.x, o.x), w: Math.max(r.x + r.w, o.x + o.w) - Math.min(r.x, o.x) })));
        const top = Math.min(highest, ...title.map((r) => r.y)) - SAME_LINE;
        let bottom = Math.max(...across.map((r) => r.y)) + SAME_LINE;
        // the box's last line can be short: it starts where one of the box's lines does, one line below
        for (const r of [...runs].sort((p, q) => p.y - q.y)) {
          if (r.y > bottom && r.y - bottom <= 16 && across.some((l) => Math.abs(r.x - l.x) <= 2)) bottom = r.y + SAME_LINE;
        }
        return { top, bottom };
      });
      const bandOf = (/** @type {Run} */ r) => bands.findIndex((b) => r.y >= b.top && r.y <= b.bottom);
      for (const part of ["left", "right", ...bands.keys()]) {
        const column = runs
          .filter((r) => (typeof part === "number" ? bandOf(r) === part : bandOf(r) < 0 && (part === "left" ? r.x < gutter || opener.includes(r) : r.x >= gutter && !opener.includes(r))))
          .sort((a, b) => a.y - b.y || a.x - b.x);
        const rows = byLine(column);
        const plain = rows.filter((row) => levelOf(heightOf(row)) === 0);
        const edge = plain.length ? Math.min(...plain.map((row) => row[0].x)) : 0;
        const right = plain.length ? Math.max(...plain.map(endOf)) : 0;
        /** where the line before started and ended: a line that ran to the column's edge carries on below */
        let before = { x: -1, end: -1 };
        const leading = median(plain.slice(1).map((row, i) => row[0].y - plain[i][0].y).filter((d) => d > 0)) || 13;
        for (const row of rows) {
          const level = levelOf(heightOf(row));
          const bullet = isBullet(row[0]);
          const text = lineOf(bullet ? row.slice(1) : row);
          if (!text) continue;
          const prev = current;
          const gap = last ? row[0].y - last.y : Infinity;
          const x = bullet ? (row[1]?.x ?? row[0].x) : row[0].x;
          // the first line of a column finishing the sentence the last column left open
          if (owed && last === null && flow.joins?.some((spot) => stands({ page: n, x: row[0].x, y: row[0].y }, spot))) open = owed;
          if (!level && !bullet && last === null && typeof part === "string" && open && !flow.breaks?.some((spot) => stands({ page: n, x: row[0].x, y: row[0].y }, spot))) {
            current = open;
            open.text = open.text.endsWith("-") ? open.text + text : `${open.text} ${text}`;
            hang = x;
            before = { x, end: endOf(row) };
            last = { level, y: row[0].y };
            open = null;
            continue;
          }
          if (level) {
            // a heading the page wrapped onto a second line is one heading
            const height = Math.max(...row.map((r) => r.h));
            if (prev?.level === level && /** @type {{level: number}|null} */ (last)?.level === level && gap > 0 && gap <= height * 1.3) prev.text += ` ${text}`;
            else start({ level, text, page: n, x: row[0].x, y: row[0].y });
            hang = -1;
            labelled = false;
          } else {
            const wide = last !== null && gap > leading * (flow.gap ?? GAP);
            const label = Boolean(flow.labels?.some((spot) => stands({ page: n, x: row[0].x, y: row[0].y }, spot)));
            const breaks = Boolean(flow.breaks?.some((spot) => stands({ page: n, x: row[0].x, y: row[0].y }, spot)));
            const joins = Boolean(flow.joins?.some((spot) => stands({ page: n, x: row[0].x, y: row[0].y }, spot)));
            const wraps = joins || (!wide && !bullet && !label && !breaks && ((labelled && x - before.x > -INDENT && (x - before.x <= HANG || !ENDS.test(prev?.text ?? ""))) || (hang >= 0 && Math.abs(x - hang) <= 2) || (!bullet && prev?.level === 0 && /** @type {{level: number}|null} */ (last)?.level === 0 && Math.abs(x - before.x) <= 1.5 && before.end >= right - FULL)));
            // text back out at the margin, under a list item's own wrapped lines or past a gap, is not the item's
            const out = hang >= 0 && x < hang - INDENT && !/^\p{Ll}/u.test(text) && ((Math.abs(before.x - hang) <= 2 && !first) || gap > leading * 1.2);
            const starts = !wraps && (bullet || label || breaks || out || (labelled && x - before.x <= -INDENT) || (last === null && (opener.length > 0 || typeof part === "number")) || x - (before.x >= 0 ? before.x : edge) > INDENT || !prev || prev.level > 0 || wide);
            if (starts) start({ level: 0, text, page: n, x: row[0].x, y: row[0].y, ...(bullet ? { bullet: row[0].str.trim() } : {}) });
            else if (prev) prev.text = prev.text.endsWith("-") ? prev.text + text : `${prev.text} ${text}`;
            first = Boolean(bullet);
            if (bullet || joins) hang = x;
            else if (!wraps) hang = -1;
            if (starts || !wraps) labelled = label;
            before = { x, end: endOf(row) };
          }
          last = { level, y: row[0].y };
        }
        // a new column starts with no gap to measure, and no bullet above its first line
        last = null;
        if (!rows.length) continue;
        hang = -1;
        if (typeof part === "string") {
          const end = current;
          owed = open ?? owed;
          open = end?.level === 0 && !ENDS.test(end.text) ? end : null;
        }
      }
    }
  }
  return blocks;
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

/**
 * The scene map's arrows. Both ends naming a link draws it solid; one end
 * only, faded. A scene with no lead lines is linked in book order and
 * flagged for the GM to check. Not read yet: a lead that holds only under a
 * condition, which would be dashed, and the book's own plot map beside this one.
 * @param {Scene[]} scenes
 * @returns {Edge[]}
 */
export function edgesOf(scenes) {
  const by = new Map(scenes.map((s) => [s.n, s]));
  /** @type {Map<string, Edge>} */
  const edges = new Map();
  const put = (/** @type {Edge} */ e) => {
    const key = `${e.from}>${e.to}`;
    if (!edges.has(key) && by.has(e.from) && by.has(e.to) && e.from !== e.to) edges.set(key, e);
  };
  for (const s of scenes) {
    for (const to of s.outs) put({ from: s.n, to, style: by.get(to)?.ins.includes(s.n) ? "solid" : "faded", check: false });
    for (const from of s.ins) put({ from, to: s.n, style: by.get(from)?.outs.includes(s.n) ? "solid" : "faded", check: false });
  }
  scenes.forEach((s, i) => {
    if (s.leads || s.starts || i === 0) return;
    put({ from: scenes[i - 1].n, to: s.n, style: "dashed", check: true });
  });
  return [...edges.values()];
}

/**
 * The scene map as an SVG drawing in the books' plot-map style: pale scene
 * boxes on a dark panel joined by thick square paths, read top to bottom,
 * with no arrowheads. Scenes that lead to each other in any order share a row
 * on one corridor, save a hub: its spokes sit in the row under it, each on a
 * path of its own; a path skipping rows runs down a lane at the side. A path
 * one end names is faded, one assumed from book order is dashed, and a scene
 * with no lead lines is ringed for the GM to check. A scene that something
 * else starts, and no lead goes to, stands under the others with what starts it.
 * @param {Scene[]} all
 * @param {Edge[]} links
 * @param {{solid: string, faded: string, dashed: string, waiting?: string, starts?: string}} [legend] what each kind of path means, drawn under the map; waiting: the heading over the scenes no lead goes to; starts: the words before what starts one
 * @param {string} [title] the banner over the map
 * @returns {string}
 */
export function mapSvg(all, links, legend, title) {
  const waiting = all.filter((s) => s.starts && !links.some((e) => e.to === s.n));
  const scenes = all.filter((s) => !waiting.includes(s));
  const edges = links.filter((e) => !waiting.some((s) => s.n === e.from));
  const PALE = "var(--sots-extras-c-map)";
  const PANEL = "var(--sots-extras-c-map-panel)";
  const FRAME = "var(--sots-extras-c-map-frame)";
  const AMBER = "var(--sots-extras-c-doubt)";
  const INK = "var(--sots-extras-c-desk-text)";
  const BW = 176;
  const BH = 60;
  const CP = 204;
  const RP = 94;
  const PATH = 10;
  const ns = scenes.map((x) => x.n);
  // strongly connected groups: scenes that lead to each other share a row
  const comps = groupsOf(ns, edges);
  /** @type {Map<number, number>} */
  const compOf = new Map();
  comps.forEach((c, i) => {
    c.forEach((n) => compOf.set(n, i));
  });
  const rank = comps.map(() => 0);
  comps.forEach(() => {
    for (const e of edges) {
      const a = compOf.get(e.from) ?? 0;
      const b = compOf.get(e.to) ?? 0;
      if (a !== b && rank[b] < rank[a] + 1) rank[b] = rank[a] + 1;
    }
  });
  // a hub: a group of three or more where one scene links with every other, as a point crawl's;
  // its spokes take the row under it, so each way out and back reads on its own path
  const touches = (/** @type {number} */ a, /** @type {number} */ b) => edges.some((e) => (e.from === a && e.to === b) || (e.from === b && e.to === a));
  // a ring, where the others also touch one another, keeps its corridor
  const isHub = (/** @type {number[]} */ c, /** @type {number} */ h) => c.every((n) => n === h || touches(h, n)) && c.some((x) => x !== h && c.some((y) => y !== h && y !== x && !touches(x, y)));
  const hub = comps.map((c) => (c.length < 3 ? null : (c.find((h) => isHub(c, h)) ?? null)));
  const levels = [...new Set(rank)].sort((a, b) => a - b);
  /** @type {Map<number, number>} */
  const rowAt = new Map();
  let next = 0;
  for (const level of levels) {
    rowAt.set(level, next);
    next += comps.some((_, i) => rank[i] === level && hub[i] !== null) ? 2 : 1;
  }
  const rowOf = (/** @type {number} */ n) => {
    const c = compOf.get(n) ?? 0;
    return (rowAt.get(rank[c]) ?? 0) + (hub[c] !== null && hub[c] !== n ? 1 : 0);
  };
  /** @type {Map<number, number[]>} */
  const rows = new Map();
  [...ns].sort((a, b) => a - b).forEach((n) => rows.set(rowOf(n), [...(rows.get(rowOf(n)) ?? []), n]));
  const cols = Math.max(3, ...[...rows.values()].map((r) => r.length));
  const stagger = [0, 1, 2, 1];
  /** @type {Map<number, [number, number]>} */
  const pos = new Map();
  for (const [r, members] of rows) {
    members.sort((a, b) => a - b);
    const start = members.length === 1 && !hub.includes(members[0]) ? (stagger[r % 4] * (cols - 1)) / 2 : (cols - members.length) / 2;
    members.forEach((n, j) => pos.set(n, [(start + j) * CP, r * RP]));
  }
  const pad = 44;
  const top = title ? 40 : 0;
  const lastRow = Math.max(0, ...rows.keys());
  const panelH = (lastRow + 1) * RP - (RP - BH) + 2 * pad;
  const ox = pad + 40;
  const oy = top + pad;
  const at = (/** @type {number} */ n) => {
    const [x, y] = pos.get(n) ?? [0, 0];
    return [ox + x, oy + y];
  };
  const styleOf = (/** @type {Edge} */ e) => (e.style === "dashed" ? ' stroke-dasharray="22 10" stroke-opacity="0.45"' : e.style === "faded" ? ' stroke-opacity="0.6"' : "");
  /** @type {string[]} */
  const paths = [];
  for (const c of comps) {
    if (c.length < 2 || hub[comps.indexOf(c)] !== null) continue;
    const xs = c.map((n) => at(n)[0]);
    const y = at(c[0])[1] + BH / 2;
    paths.push(`<path d="M${Math.min(...xs) + BW / 2},${y}H${Math.max(...xs) + BW / 2}" stroke="${PALE}" stroke-width="${PATH}" fill="none"/>`);
  }
  /** @type {{side: string, lo: number, hi: number}[]} */
  const lanes = [];
  let wide = 0;
  for (const e of [...edges].sort((x, y) => x.from - y.from || x.to - y.to)) {
    const ca = compOf.get(e.from) ?? 0;
    const cb = compOf.get(e.to) ?? 0;
    if (ca === cb && hub[ca] === null) continue;
    // a hub's way out and back is one path, drawn down from the hub
    const back = ca === cb ? edges.find((x) => x.from === e.to && x.to === e.from) : undefined;
    if (back && rowOf(e.from) > rowOf(e.to)) continue;
    const strength = (/** @type {Edge} */ x) => ({ solid: 2, faded: 1 })[x.style] ?? 0;
    const drawn = back && strength(back) > strength(e) ? back : e;
    const ra = rowOf(e.from);
    const rb = rowOf(e.to);
    const [ax, ay] = at(e.from);
    const [bx, by] = at(e.to);
    let d;
    if (rb === ra + 1) {
      const ym = ay + BH + (RP - BH) / 2;
      d = `M${ax + BW / 2},${ay + BH}V${ym}H${bx + BW / 2}V${by}`;
    } else {
      const lo = Math.min(ra, rb);
      const hi = Math.max(ra, rb);
      const busy = (/** @type {string} */ side) => lanes.filter((l) => l.side === side && !(l.hi < lo || l.lo > hi)).length;
      const pref = (ax + bx) / 2 >= ox + ((cols - 1) * CP) / 2 ? "r" : "l";
      const other = pref === "r" ? "l" : "r";
      const side = busy(pref) <= busy(other) ? pref : other;
      const k = busy(side);
      lanes.push({ side, lo, hi });
      wide = Math.max(wide, k + 1);
      if (side === "r") {
        const lx = ox + (cols - 1) * CP + BW + 24 + 20 * k;
        d = `M${ax + BW},${ay + BH / 2}H${lx}V${by + BH / 2}H${bx + BW}`;
      } else {
        const lx = ox - 24 - 20 * k;
        d = `M${ax},${ay + BH / 2}H${lx}V${by + BH / 2}H${bx}`;
      }
    }
    paths.push(`<path d="${d}" stroke="${PALE}" stroke-width="${PATH}" fill="none" stroke-linejoin="miter"${styleOf(drawn)}/>`);
  }
  const width = (cols - 1) * CP + BW + 2 * pad + 80 + 18 * wide;
  const boxes = scenes.map((s) => {
    const [x, y] = at(s.n);
    const name = s.title.replace(/^[^:]*:\s*/u, "");
    const lines = wrapLine(name, 19);
    const ty = y + BH / 2 - (lines.length - 1) * 8 + 5;
    const text = lines.map((l, i) => `<tspan x="${x + BW / 2}" dy="${i ? 16 : 0}">${escPlain(l)}</tspan>`).join("");
    const ring = s.leads ? "" : ` stroke="${AMBER}" stroke-width="3" stroke-dasharray="6 4"`;
    const kind = s.kind ? `<text x="${x + BW - 6}" y="${y + BH - 5}" text-anchor="end" font-family="var(--sots-extras-serif, serif)" font-size="10.5" font-style="italic" fill="var(--sots-extras-c-map-quiet)">${escPlain(s.kind)}</text>` : "";
    return `<g data-sots-scene="${s.n}"><rect x="${x}" y="${y}" width="${BW}" height="${BH}" fill="${PALE}"${ring}/><text x="${x + 6}" y="${y + 13}" font-family="var(--sots-extras-serif, serif)" font-size="10.5" font-style="italic" fill="var(--sots-extras-c-map-quiet)">${s.n}</text><text y="${ty}" text-anchor="middle" font-family="var(--sots-extras-serif, serif)" font-size="14.5" font-weight="700" fill="${INK}">${text}</text>${kind}</g>`;
  });
  const cut = 18;
  const W = width;
  const below = waitingBand(waiting, links, { x: pad, y: top + panelH - pad / 2, width: W - 2 * pad, heading: legend?.waiting ?? "", starts: legend?.starts ?? "", pale: PALE, ink: INK });
  const H = panelH + below.height;
  const frame = `<g transform="translate(0,${top})"><polygon points="${cut},0 ${W - cut},0 ${W},${cut} ${W},${H - cut} ${W - cut},${H} ${cut},${H} 0,${H - cut} 0,${cut}" fill="${FRAME}"/><polygon points="${cut + 6},10 ${W - cut - 6},10 ${W - 10},${cut + 6} ${W - 10},${H - cut - 6} ${W - cut - 6},${H - 10} ${cut + 6},${H - 10} 10,${H - cut - 6} 10,${cut + 6}" fill="${PANEL}"/></g>`;
  const banner = title
    ? `<path d="M0,4 H${W} V32 H0 Z" fill="var(--sots-extras-c-slate)"/><path d="M14,8 l-8,10 l8,10 M${W - 14},8 l8,10 l-8,10" stroke="var(--sots-extras-c-on-night)" stroke-width="3" fill="none"/><text x="${W / 2}" y="24" text-anchor="middle" font-family="var(--sots-extras-serif, serif)" font-size="15" fill="var(--sots-extras-c-on-night)">${escPlain(title)}</text>`
    : "";
  const keyY = top + H + 22;
  const key = legend
    ? `<rect x="0" y="${top + H + 4}" width="${W}" height="34" fill="var(--sots-extras-c-desk)"/>${[["solid", ""], ["faded", ' stroke-opacity="0.6"'], ["dashed", ' stroke-dasharray="22 10" stroke-opacity="0.45"']]
      .map(([kind, style], i) => {
        const x = 10 + i * Math.max(220, (W - 20) / 3);
        return `<path d="M${x},${keyY} h40" stroke="${FRAME}" stroke-width="${PATH}"${style}/><text x="${x + 48}" y="${keyY + 4}" font-family="var(--sots-extras-serif, serif)" font-size="12" fill="var(--sots-extras-c-desk-text)">${escPlain(legend[/** @type {"solid"|"faded"|"dashed"} */ (kind)])}</text>`;
      })
      .join("")}`
    : "";
  const height = top + H + (legend ? 40 : 0);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${height}" viewBox="0 0 ${W} ${height}">${banner}${frame}${paths.join("")}${boxes.join("")}${below.svg}${key}</svg>`;
}

/**
 * The scenes no lead goes to, side by side under the map: what starts each, and where it leads.
 * @param {Scene[]} scenes
 * @param {Edge[]} edges
 * @param {{x: number, y: number, width: number, heading: string, starts: string, pale: string, ink: string}} at
 */
function waitingBand(scenes, edges, { x, y, width, heading, starts, pale, ink }) {
  if (!scenes.length) return { svg: "", height: 0 };
  const GAP_X = 16;
  const across = Math.min(scenes.length, Math.max(1, Math.floor((width + GAP_X) / 236)));
  const w = (width - GAP_X * (across - 1)) / across;
  const words = (/** @type {string} */ s, /** @type {number} */ size) => wrapLine(s, Math.floor((w - 20) / (size * 0.46)));
  const font = 'font-family="var(--sots-extras-serif, serif)"';
  let [svg, at] = [`<text x="${x}" y="${y + 14}" ${font} font-size="15" font-weight="700" fill="${pale}">${escPlain(heading)}</text>`, y + 26];
  for (let i = 0; i < scenes.length; i += across) {
    const row = scenes.slice(i, i + across).map((s) => ({ s, title: words(s.title.replace(/^[^:]*:\s*/u, ""), 14.5), when: words([starts, String(s.starts)].filter(Boolean).join(": "), 12.5), to: edges.filter((e) => e.from === s.n).map((e) => e.to) }));
    const high = 26 + Math.max(...row.map((r) => r.title.length * 16 + r.when.length * 15 + (r.to.length ? 15 : 0)));
    const top = at;
    for (const [k, { s, title, when, to }] of row.entries()) {
      const left = x + k * (w + GAP_X);
      const line = (/** @type {string} */ text, /** @type {number} */ ty, /** @type {string} */ as) => `<text x="${left + w / 2}" y="${ty}" text-anchor="middle" ${font} fill="${ink}" ${as}>${escPlain(text)}</text>`;
      const from = top + 26 + title.length * 16;
      svg += `<g data-sots-scene="${s.n}"><rect x="${left}" y="${top}" width="${w}" height="${high}" fill="${pale}" stroke="${ink}" stroke-width="2" stroke-dasharray="2 3"/><text x="${left + 6}" y="${top + 13}" ${font} font-size="10.5" font-style="italic" fill="${ink}">${s.n}</text>${title.map((l, n) => line(l, top + 22 + n * 16, 'font-size="14.5" font-weight="700"')).join("")}${when.map((l, n) => line(l, from + n * 15, 'font-size="12.5" font-style="italic"')).join("")}${to.length ? line(`\u2192 ${to.join(", ")}`, from + when.length * 15, 'font-size="12.5"') : ""}</g>`;
    }
    at += high + 12;
  }
  return { svg, height: at - y };
}

/**
 * The strongly connected groups of scenes, each sorted, in discovery order.
 * @param {number[]} nodes
 * @param {Edge[]} edges
 * @returns {number[][]}
 */
function groupsOf(nodes, edges) {
  /** @type {Map<number, number>} */
  const index = new Map();
  /** @type {Map<number, number>} */
  const low = new Map();
  /** @type {number[]} */
  const stack = [];
  const on = new Set();
  /** @type {number[][]} */
  const out = [];
  let count = 0;
  const go = (/** @type {number} */ v) => {
    index.set(v, count);
    low.set(v, count);
    count++;
    stack.push(v);
    on.add(v);
    for (const e of edges) {
      if (e.from !== v || !nodes.includes(e.to)) continue;
      const w = e.to;
      if (!index.has(w)) {
        go(w);
        low.set(v, Math.min(low.get(v) ?? 0, low.get(w) ?? 0));
      } else if (on.has(w)) low.set(v, Math.min(low.get(v) ?? 0, index.get(w) ?? 0));
    }
    if (low.get(v) === index.get(v)) {
      /** @type {number[]} */
      const comp = [];
      for (;;) {
        const w = /** @type {number} */ (stack.pop());
        on.delete(w);
        comp.push(w);
        if (w === v) break;
      }
      out.push(comp.toSorted((a, b) => a - b));
    }
  };
  for (const n of nodes) if (!index.has(n)) go(n);
  return out;
}

/**
 * A scene's name in at most two lines of about `n` letters, the second cut short.
 * @param {string} text
 * @param {number} n
 * @returns {string[]}
 */
function wrapLine(text, n) {
  /** @type {string[]} */
  const lines = [];
  let cur = "";
  for (const w of text.split(/\s+/u)) {
    if (cur && cur.length + 1 + w.length > n) {
      lines.push(cur);
      cur = w;
    } else cur = `${cur} ${w}`.trim();
  }
  lines.push(cur);
  return lines.length > 2 ? [lines[0], `${lines.slice(1).join(" ").slice(0, n - 1)}\u{2026}`] : lines;
}
