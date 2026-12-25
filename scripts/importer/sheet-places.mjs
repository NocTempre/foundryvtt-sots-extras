/**
 * The official character sheets as places: where each layout of the sheet
 * keeps every box and circle (sheets/places.json), so a hero can be written
 * onto the user's own blank and a filled one read back. Pure: the page comes
 * in as text runs and a picture. Nothing is found by its words.
 *
 * A layout's `marks` are where five of its printed labels stand; a page is
 * that layout when all five hold after one shift. Its `fields` are, in points
 * from the page's top left:
 * - `box`: text, on so many `lines`; `tick`: a box to cross; `picture`: the portrait.
 * - `dots`: a row of circles, as many filled as the ranks.
 * - `track`: a value for each circle or cell from `from` up, the hero's ringed.
 * - `loop`: a printed word, ringed for yes; `clear` when nothing is printed beside it.
 */
import { linesIn } from "./register.mjs";

export const SCHEMA = "sots-sheets/1";
/** What the module's own form fields are named by, before the place's key: `sots.name`, `sots.ability.charm.3`. */
export const PREFIX = "sots.";

/** @typedef {[number, number]} Point */
/** @typedef {[number, number, number, number]} Rect left, top, right, bottom */
/** @typedef {{box?: Rect, lines?: number, tick?: boolean, picture?: boolean, dots?: {at: Point[], r: number}, track?: {from: number, at: Point[], r: number}, loop?: Rect, clear?: boolean}} Place */
/** @typedef {{id: string, marks: Point[], fields: Record<string, Place>}} Layout */
/** @typedef {{x: number, y: number}} Shift */
/** @typedef {string|number|boolean|null} Value */
/** @typedef {{values: Record<string, Value>, unsure: Record<string, number[]>}} Reading unsure: the numbers a place may mean, where it says more than one */

/** How far a label may stand from its mark, in points. */
const NEAR = 1.2;
/** How far a sheet may sit from where it was measured: the bleed of the print files. */
const MOST = 40;

/**
 * Which layout a page is, and how far it sits from where that was measured.
 * @param {Layout[]} layouts
 * @param {import("./register.mjs").Run[]} runs
 * @returns {{layout: Layout, shift: Shift}|null}
 */
export function findLayout(layouts, runs) {
  for (const layout of layouts) {
    const [first, ...rest] = layout.marks;
    for (const run of runs) {
      const shift = { x: run.x - first[0], y: run.y - first[1] };
      if (Math.abs(shift.x) > MOST || Math.abs(shift.y) > MOST) continue;
      if (rest.every(([x, y]) => runs.some((r) => Math.abs(r.x - shift.x - x) < NEAR && Math.abs(r.y - shift.y - y) < NEAR))) return { layout, shift };
    }
  }
  return null;
}

/** A pixel at most this bright, of 255, is a pen's: darker than any circle or shade the sheets print in colour. */
const PEN = 140;
/** The part of a circle's middle that is ink when it is filled. */
const FILLED = 0.5;
/** The part that is ink when it may be: a light pencil's, a tick's, or a mark that misses the middle. An empty one has none. */
const FAINT = 0.15;
/** The part of a box to cross that is ink when it is crossed. */
const CROSSED = 0.05;
/** How much more ink than its row a ringed number has round it, as a part of the ring. */
const RINGED = 0.065;
/** How many ways out from a number are looked along for a ring, and the part of them a ring closes. */
const WAYS = 24;
const CLOSED = 0.85;
/** Where a ring round a number may run, for its circle's radius: from what is looked at for ink and for its sides, out to where both end. */
const RING_INK = 0.53;
const RING_SIDES = 0.65;
const RING_OUT = 1.5;
/** The part of a circle's radius that is its middle. */
const MIDDLE = 0.6;
/** In points: how far inside a word's box a ring's line runs, how wide a look is taken at it, there and past the word's ends, and a crossed box's own frame. */
const INSET = 0.4;
const LOOK = 1.2;
const LOOK_PAST = 2.5;
const FRAME = 1.5;
/** A pixel's numbers: red, green, blue and how solid it is; and how bright the eye finds the first three. */
const RGBA = 4;
const RED = 0.3;
const GREEN = 0.59;
const BLUE = 0.11;

const isInk = (/** @type {import("./register.mjs").Picture["data"]} */ data, /** @type {number} */ i) => RED * data[i] + GREEN * data[i + 1] + BLUE * data[i + 2] < PEN;
/** The part of the paper over and under a word that is ink when it is ringed. */
const LOOPED = 0.15;

/**
 * The part of the pixels between two radii that are ink.
 * @param {import("./register.mjs").Picture} picture
 * @param {Point} at
 * @param {number} inner
 * @param {number} outer
 */
function inkIn({ width, height, data, scale }, [cx, cy], inner, outer) {
  let [all, ink] = [0, 0];
  for (let y = Math.floor((cy - outer) * scale); y <= (cy + outer) * scale; y++) {
    for (let x = Math.floor((cx - outer) * scale); x <= (cx + outer) * scale; x++) {
      const far = Math.hypot(x / scale - cx, y / scale - cy);
      if (far < inner || far > outer || x < 0 || y < 0 || x >= width || y >= height) continue;
      const i = (y * width + x) * RGBA;
      all++;
      if (isInk(data, i)) ink++;
    }
  }
  return all ? ink / all : 0;
}

/**
 * The part of the ways out from a number that meet ink between two radii: a
 * ring closes most of them, the number's own wide figures only a few.
 * @param {import("./register.mjs").Picture} picture
 * @param {Point} at
 * @param {number} inner
 * @param {number} outer
 */
function closedIn({ width, height, data, scale }, [cx, cy], inner, outer) {
  let met = 0;
  for (let way = 0; way < WAYS; way++) {
    const turn = (way / WAYS) * 2 * Math.PI;
    for (let far = inner; far <= outer; far += 1 / (2 * scale)) {
      const [x, y] = [Math.floor((cx + far * Math.cos(turn)) * scale), Math.floor((cy + far * Math.sin(turn)) * scale)];
      const i = (y * width + x) * RGBA;
      if (x < 0 || y < 0 || x >= width || y >= height || !isInk(data, i)) continue;
      met++;
      break;
    }
  }
  return met / WAYS;
}

/**
 * The values ringed on a track: the ones with clearly more ink round them than the rest, on nearly every side.
 * @param {import("./register.mjs").Picture} picture
 * @param {{from: number, at: Point[], r: number}} track already shifted
 */
function ringed(picture, { from, at, r }) {
  const ink = at.map((p) => inkIn(picture, p, r * RING_INK, r * RING_OUT));
  const usual = [...ink].sort((a, b) => a - b)[Math.floor(ink.length / 2)] ?? 0;
  return ink.flatMap((n, i) => (n > usual + RINGED && closedIn(picture, at[i], r * RING_SIDES, r * RING_OUT) > CLOSED ? [{ value: from + i, n }] : [])).sort((a, b) => b.n - a.n).map((v) => v.value);
}

/**
 * What a filled sheet says, read by place: its text from the runs, its circles from the picture.
 * @param {Layout} layout
 * @param {Shift} shift
 * @param {import("./register.mjs").Run[]} runs
 * @param {import("./register.mjs").Picture} picture
 * @returns {Reading}
 */
export function readPlaces(layout, shift, runs, picture) {
  /** @type {Reading} */
  const out = { values: {}, unsure: {} };
  const moved = (/** @type {Point} */ [x, y]) => /** @type {Point} */ ([x + shift.x, y + shift.y]);
  for (const [key, place] of Object.entries(layout.fields)) {
    if (place.dots) {
      const { at, r } = place.dots;
      const ink = at.map((p) => inkIn(picture, moved(p), 0, r * MIDDLE));
      const reach = (/** @type {number} */ least) => ink.flatMap((n, i) => (n >= least ? [i + 1] : []));
      Object.assign(out, note(out, key, reach(FILLED), reach(FAINT)));
    } else if (place.track) {
      const found = ringed(picture, { ...place.track, at: place.track.at.map(moved) });
      out.values[key] = found[0] ?? null;
      if (found.length > 1) out.unsure[key] = found;
    } else if (place.loop) {
      const [x0, y0, x1, y1] = place.loop;
      // a ring passes over and under the word, and past its ends where nothing is printed there
      const y = (y0 + y1) / 2;
      const over = [y0 + INSET, y1 - INSET].every((at) => inkIn(picture, moved([(x0 + x1) / 2, at]), 0, LOOK) > LOOPED);
      const past = [x0 - 1, x1 + 1].every((at) => inkIn(picture, moved([at, y]), 0, LOOK_PAST) > LOOPED);
      out.values[key] = over || Boolean(place.clear && past);
    } else if (place.box && !place.picture) {
      const [x0, y0] = moved([place.box[0], place.box[1]]);
      const [x1, y1] = moved([place.box[2], place.box[3]]);
      if (place.tick) out.values[key] = inkIn(picture, [(x0 + x1) / 2, (y0 + y1) / 2], 0, (y1 - y0) / 2 - FRAME) > CROSSED;
      else out.values[key] = linesIn(runs, { x0: x0 - 1, y0, x1, y1: y1 + 2 }).join("\n").replace(/_{3,}/gu, "").trim() || null; // a printed line to write on is no text
    }
  }
  return out;
}

/**
 * Ranks from the circles that are filled: how many they reach to. A row with a
 * gap may mean that, or how many there are.
 * @param {Reading} out
 * @param {string} key
 * @param {number[]} filled the circles, counted from 1
 * @param {number[]} [maybe] those and the ones that may be
 */
function note(out, key, filled, maybe = filled) {
  const top = Math.max(0, ...filled);
  const may = [...new Set([top, filled.length, Math.max(0, ...maybe)])];
  return { values: { ...out.values, [key]: top }, unsure: may.length === 1 ? out.unsure : { ...out.unsure, [key]: may } };
}

const typed = (/** @type {unknown} */ value) => (typeof value === "string" ? value : "").replace(/\r\n?/gu, "\n").trim() || null;

/**
 * What the module's own form fields say, whatever program filled them in.
 * @param {Layout} layout
 * @param {{name: string, value: unknown}[]} fields each form field's name, and its value: text, a track's number, or on or off
 * @returns {Reading|null} null when the PDF has none of them
 */
export function readFields(layout, fields) {
  const said = new Map(fields.filter((f) => f.name.startsWith(PREFIX)).map((f) => [f.name.slice(PREFIX.length), f.value]));
  if (!said.size) return null;
  /** @type {Reading} */
  let out = { values: {}, unsure: {} };
  for (const [key, place] of Object.entries(layout.fields)) {
    if (place.picture) continue;
    if (place.dots) out = note(out, key, place.dots.at.flatMap((_, i) => (said.get(`${key}.${i + 1}`) ? [i + 1] : [])));
    else if (place.track) {
      const n = Number.parseInt(typed(said.get(key)) ?? "", 10);
      out.values[key] = Number.isFinite(n) ? n : null;
    } else if (place.tick || place.loop) out.values[key] = Boolean(said.get(key));
    else out.values[key] = typed(said.get(key));
  }
  // the page after the sheet, and what is kept out of sight
  for (const [key, value] of said) if (key.startsWith("more.") || key.startsWith("kept.")) out.values[key] = typed(value);
  return out;
}

/** A letter's width for its height, on average, in the plain face PDFs type in; and a line's height for its letters'. */
const WIDE = 0.52;
const LINE = 1.35;
/** The smallest letters that can be read, how much smaller each try is, and what a field keeps clear at its sides, in points. */
const LEAST = 4;
const STEP = 0.5;
const SIDES = 4;

/**
 * The largest letters, by half points, a box's text fits in.
 * @param {string} text
 * @param {number} width
 * @param {number} height
 * @param {boolean} many whether it wraps
 * @param {number} most
 * @returns {number} never under 4
 */
export function typeSize(text, width, height, many, most) {
  const lines = text.split("\n");
  for (let size = most; size > LEAST; size -= STEP) {
    const letters = Math.max(1, Math.floor((width - SIDES) / (size * WIDE)));
    const rows = lines.reduce((n, l) => n + Math.max(1, Math.ceil(l.length / letters)), 0);
    if (many ? rows * size * LINE <= height - 2 : rows <= lines.length && size + 2 <= height) return size;
  }
  return LEAST;
}
