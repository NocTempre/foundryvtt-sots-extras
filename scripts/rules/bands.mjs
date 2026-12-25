/**
 * Health and Morale bands, as pure math over a track's band table (tables/healthBands.mjs, moraleBands.mjs):
 * which band a track's value sits in, the bands a fall enters, and how much
 * the bands raise a hero's General test Difficulties. Band 0 is unharmed,
 * 1 and 2 call for a test on entry, 3 is out of the scene.
 */
import { textOf } from "../text.mjs";

/** @typedef {"health"|"morale"} Track */

/** The last band: out of the scene. */
export const OUT = 3;

/**
 * The band edges of a track's table, or null while any is unset: where the
 * second, third and last bands start.
 * @param {{edge?: unknown}[]|undefined} rows the track's band rows, unharmed first
 */
export function edgesOf(rows) {
  const [hurt, wounded, out] = [1, 2, OUT].map((b) => rows?.at(b)?.edge);
  return typeof hurt === "number" && typeof wounded === "number" && typeof out === "number" ? { hurt, wounded, out } : null;
}

/**
 * The band a value sits in: 0 at or above the first band's start, then 1, 2,
 * and 3 below the last edge.
 * @param {number} value
 * @param {{hurt: number, wounded: number, out: number}} edges magnitudes below 0
 */
export function bandOf(value, { hurt, wounded, out }) {
  if (value > -hurt) return 0;
  if (value > -wounded) return 1;
  if (value >= -out) return 2;
  return OUT;
}

/**
 * The band that counts: whoever was in the second stays there until the track is back at 0 (core pp. 78 and 82).
 * @param {number} band the one the value sits in
 * @param {number} had the one that counted until now
 */
export const heldBand = (band, had) => (band === 1 && had > 1 ? 2 : band);

/**
 * The bands a change newly enters, in order; none when the value rises.
 * @param {number} from
 * @param {number} to
 * @param {{hurt: number, wounded: number, out: number}} edges
 */
export function bandsEntered(from, to, edges) {
  const a = bandOf(from, edges);
  const b = bandOf(to, edges);
  /** @type {number[]} */
  const out = [];
  for (let n = a + 1; n <= b; n++) out.push(n);
  return out;
}

/**
 * How much a band raises General test Difficulties: its row's, else nothing.
 * @param {number} band
 * @param {{penalty?: unknown}[]|undefined} rows the track's band rows
 */
export function bandPenalty(band, rows) {
  const n = rows?.at(band)?.penalty;
  return typeof n === "number" ? n : 0;
}

/**
 * Each band with the values it covers, for a reader: the first has no low end
 * given (`from` null), the last no low end at all (`to` null, `from` the value
 * it starts under). None while an edge is unset.
 * @param {{name?: unknown, edge?: unknown}[]} rows the track's band rows, unharmed first
 * @returns {{name: string, from: number|null, to: number|null}[]}
 */
export function bandColumns(rows) {
  const edges = edgesOf(rows);
  if (!edges) return [];
  const { hurt, wounded, out } = edges;
  const spans = /** @type {[number|null, number|null][]} */ ([[null, 1 - hurt], [-hurt, 1 - wounded], [-wounded, -out], [-out, null]]);
  return spans.map(([from, to], i) => ({ name: textOf(rows[i]?.name), from, to }));
}
