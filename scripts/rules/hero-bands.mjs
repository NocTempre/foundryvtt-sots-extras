/** The Health and Morale bands a hero stands in, as stored on the hero, and what they add. */
import { getTable } from "./table-store.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { inBody } from "./fate.mjs";
import { OUT, bandPenalty } from "./bands.mjs";
import { isTraitor } from "./last-band.mjs";
import { int } from "../numbers.mjs";
import { exposureOf } from "./exposure.mjs";
import { words } from "../text.mjs";

/** @typedef {import("./band-watch.mjs").Band} Band */
/** @typedef {import("./bands.mjs").Track} Track */

const t = words("Band");

export const TRACKS = /** @type {const} */ (["health", "morale"]);

/**
 * A track's band rows, unharmed first.
 * @param {Track} track
 */
export const bandRows = (track) => getTable(`${track}Bands`);

/**
 * A band's name: its row's, else its number.
 * @param {Track} track
 * @param {number} band
 */
export function bandName(track, band) {
  return String(bandRows(track)[band]?.name ?? "") || t("Numbered", { n: band });
}

/**
 * A hero's bands, as stored on the hero (docs/TABLES.md: sheets read stored
 * values only).
 * @param {any} actor
 * @returns {Band[]}
 */
export function heroBands(actor) {
  const stored = actor?.getFlag?.(MODULE_ID, "bands");
  return Array.isArray(stored) ? stored : [];
}

/** Whether a hero is past a track's last band, and in no body but their own: they act no more until the scene ends (core pp. 79 and 83), unless they turned traitor at the end of their Morale (core p. 82). */
export const isPastLast = (/** @type {any} */ actor) => !inBody(actor) && heroBands(actor).some((b) => b.band >= OUT && !(b.track === "morale" && isTraitor(actor)));

/**
 * What the bands of both tracks add, as a pick.
 * @returns {import("../pick-math.mjs").Entry[]}
 */
export const bandEntries = () => TRACKS.flatMap((track) => bandRows(track).map((_, band) => ({ id: `${track}:${band}`, name: bandName(track, band), n: bandPenalty(band, bandRows(track)) }))).filter((e) => e.n > 0);

/**
 * How much the hero's bands raise a General test's Difficulty, and why: the
 * worse of the two tracks, which do not add up (core book p. 78), nor does
 * heat or cold, which counts as a band. Being Dazed comes on top.
 * @param {any} actor
 * @returns {import("../sheet/how-math.mjs").Row[]}
 */
export function heroPenalty(actor) {
  /** @type {{n: number, why: string}[]} */
  const rises = [];
  const bands = heroBands(actor);
  const lasting = /** @type {Record<string, number>} */ (actor?.getFlag?.(MODULE_ID, "lasting") ?? {});
  // a track's lasting rise is what remains once its band's own rise is gone
  for (const track of TRACKS) {
    const b = bands.find((x) => x.track === track);
    const n = int(lasting[track]);
    if (b?.penalty && b.penalty >= n) {
      rises.push({ n: b.penalty, why: `${b.name} +${b.penalty}` });
    } else if (n > 0) {
      rises.push({ n, why: t("Lasting", { track: t(track), n }) });
    }
  }
  const { climate, dazed } = exposureOf(actor);
  if (climate) rises.push(climate);
  const worst = rises.reduce((/** @type {typeof rises[number]|null} */ most, r) => (!most || r.n > most.n ? r : most), null);
  return [worst, dazed].filter((x) => x !== null).map((x) => ({ key: x === dazed ? "dazed" : "band", n: x.n, text: x.why }));
}
