/**
 * A hero out of the shared character keeper, a spreadsheet with a tab a hero,
 * as the places of an official sheet, so it goes through the same check onto
 * the hero. Every value is read by its cell, named as the spreadsheet names
 * it; which cells are filled whoever the hero is tells whether a tab is laid
 * out as known here. Pure.
 */
import { GENERAL, INVESTIGATIVE, keyOf } from "../sheet/layout.mjs";

/** @typedef {import("./sheet-places.mjs").Value} Value */

const TRACKS = ["Health", "Morale"];
const investigative = (/** @type {string} */ group) => (INVESTIGATIVE.find((g) => g.group === group)?.abilities ?? []).map((a) => `ability.${keyOf(a)}`);

/** The rows of each run of points, and the places that stand there one under another. */
const POINTS = /** @type {[string, string[]][]} */ ([
  ["2:3", TRACKS.map(keyOf)],
  ["7:14", investigative("Social")],
  ["17:20", investigative("Sentinel")],
  ["22:25", investigative("Sorcerer")],
  ["27:30", investigative("Thief")],
  ["32:35", investigative("Warrior")],
  ["38:45", GENERAL.map((a) => `ability.${keyOf(a.name)}`)],
]);
/** The columns of an ability's name, its rating and its pool. */
const [NAME, RATING, POOL] = ["I", "J", "K"];
const CELLS = { name: "B1", profession: "B2", adjectives: "B3", hitThreshold: "B10", armor: "D10", moraleThreshold: "B11", grit: "D11", wealth: "B17", lifestyle: "B18" };
/** The cells of what may stand in either of two. */
const ADVANCE = ["B19", "C19"];
const BEST = "C5:C7";
const GEAR = "B21:B28";
const [SPHERES, AIM] = ["B29", "B30"];
/** The names on each side, and the ranks beside them. */
const SIDES = [{ side: "Ally", names: "A34:A38", ranks: "B34:B38" }, { side: "Enemy", names: "A40:A47", ranks: "B40:B47" }];
/** The stretches that hold headings alone, and the rows in them that have one. */
const HEADINGS = /** @type {[string, string][]} */ ([
  ["A1:A33", "1 2 3 5 10 11 13 14 15 17 18 19 21 29 32 33"],
  ["A39:A39", "39"],
  ["H1:H46", "1 5 6 16 21 26 31 37"],
]);

/** A copied cell in quotes: only one that has a line break, a tab or a doubled quote is, so quotes round anything else are its own. */
const QUOTED = /^"(?=[^"\n\t]*(?:[\n\t]|""))(?:[^"]|"")*"(?=[\t\r\n]|$)/u;

/**
 * Text copied or saved out of a spreadsheet, as its rows of cells.
 * @param {string} text parted by tabs, as copied, or by commas, as saved
 */
export function cellsOf(text) {
  const parted = text.includes("\t") ? "\t" : ",";
  const rows = [[""]];
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const row = rows[rows.length - 1];
    const last = row.length - 1;
    if (quoted) {
      if (c !== "\"") row[last] += c;
      else if (text[i + 1] === "\"") row[last] += text[++i];
      else quoted = false;
    } else if (c === "\"" && !row[last] && (parted === "," || QUOTED.test(text.slice(i)))) quoted = true;
    else if (c === parted) row.push("");
    else if (c === "\n") rows.push([""]);
    else if (c !== "\r") row[last] += c;
  }
  return rows.map((row) => row.map((cell) => cell.trim()));
}

/** A cell's whole number, or null. */
const numberOf = (/** @type {string} */ cell) => (/^-?\d+$/u.test(cell) ? Number(cell) : null);

/**
 * The cells of a stretch down one column, by the names a spreadsheet gives them.
 * @param {string[][]} rows
 * @param {string} at one cell, "B1", or the first and the last, "B1:B9"
 */
function cellsAt(rows, at) {
  const [from, to = from] = at.split(":");
  const column = from.charCodeAt(0) - "A".charCodeAt(0);
  const [first, last] = [from, to].map((name) => Number(name.slice(1)));
  return Array.from({ length: last - first + 1 }, (_, i) => rows[first - 1 + i]?.[column] ?? "");
}

/** Whether a tab is laid out as known here: headed where it should be and nowhere else, with a name by every ability's points. */
function known(/** @type {string[][]} */ rows) {
  const headed = HEADINGS.every(([at, has]) => {
    const first = Number(at.slice(1, at.indexOf(":")));
    return cellsAt(rows, at).flatMap((c, i) => (c ? [first + i] : [])).join(" ") === has;
  });
  return headed && POINTS.every(([at]) => cellsAt(rows, down(NAME, at)).every(Boolean));
}

/** A column's cells in some rows: "I" and "2:3" are "I2:I3". */
const down = (/** @type {string} */ column, /** @type {string} */ rows) => rows.split(":").map((row) => `${column}${row}`).join(":");

/**
 * @param {string[][]} rows a hero's tab
 * @returns {Record<string, Value>|null} the values by place; null for anything but a whole tab
 */
export function readKeeper(rows) {
  if (!known(rows)) return null;
  const all = (/** @type {string} */ at) => cellsAt(rows, at).filter(Boolean);
  const one = (/** @type {string} */ at) => cellsAt(rows, at)[0];
  /** @type {Record<string, Value>} */
  const values = { ...Object.fromEntries(Object.entries(CELLS).map(([place, at]) => [place, one(at)])), "kept.points": "now" };
  for (const [at, places] of POINTS) {
    const [ratings, pools] = [RATING, POOL].map((column) => cellsAt(rows, down(column, at)).map(numberOf));
    for (const [i, place] of places.entries()) {
      const rating = Math.max(0, ratings[i] ?? 0);
      const pool = pools[i] ?? rating;
      if (place.startsWith("ability.")) Object.assign(values, { [place]: rating, [place.replace("ability", "pool")]: String(pool) });
      else Object.assign(values, { [place]: pool, [`kept.${place}`]: String(rating) });
    }
  }
  values.ap = ADVANCE.map(one).find(Boolean) ?? "";
  values["more.best"] = all(BEST).join("\n");
  values.gear = all(GEAR).join("; ");
  values.spheres = one(SPHERES).split(",").map((s) => s.trim()).filter(Boolean).join("\n");
  // a pick of one of the two tracks, by its name
  const aim = TRACKS.find((track) => one(AIM).endsWith(track));
  if (aim) for (const track of TRACKS) values[`spheres${track}`] = track === aim;
  values["more.allegiances"] = SIDES.flatMap(({ side, names, ranks }) => {
    const rated = cellsAt(rows, ranks).map(numberOf);
    return cellsAt(rows, names).flatMap((name, i) => (name ? [`${side}: ${name} ${Math.max(0, rated[i] ?? 0)}`] : []));
  }).join("\n");
  return values;
}
