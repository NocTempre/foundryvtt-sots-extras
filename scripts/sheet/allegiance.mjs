/**
 * Allegiances: a hero's points with up to twelve factions, kept by neutral
 * slot (faction1 to faction12, docs/IP.md) and side, each side a rating and a
 * pool, plus Favors and Grudges per slot. The sheet's five printed lines are a
 * view: each line names one slot and one side. Faction names are a world
 * setting the GM types, or the import writes.
 *
 * Stored on the actor as flags.sots-extras.allegiance:
 *   { lines: [{slot, side}] x5, slots: { faction3: { ally: {rating, pool}, enemy: {rating, pool}, favors, grudges } } }
 */
import { CIRCLES } from "./layout.mjs";

export const FACTION_SLOTS = Array.from({ length: 12 }, (_, i) => `faction${i + 1}`);
export const SIDES = /** @type {const} */ (["ally", "enemy"]);

/** @typedef {{rating: number, pool: number}} Points */
/** @typedef {{ally: Points, enemy: Points, favors: number, grudges: number}} SlotData */
/** @typedef {{lines: {slot: string, side: "ally"|"enemy"}[], slots: Record<string, SlotData>}} Allegiance */

const nat = (/** @type {unknown} */ v) => Math.max(0, Math.trunc(Number(v) || 0));
const points = (/** @type {any} */ p) => ({ rating: nat(p?.rating), pool: Math.min(nat(p?.pool), nat(p?.rating)) });

/**
 * The stored value, made whole: five lines, known slots only, pools within ratings.
 * @param {unknown} raw
 * @returns {Allegiance}
 */
export function normalize(raw) {
  const r = /** @type {any} */ (raw ?? {});
  const lines = Array.from({ length: CIRCLES.allegianceLines }, (_, i) => {
    const l = r.lines?.[i] ?? {};
    return { slot: FACTION_SLOTS.includes(l.slot) ? l.slot : "", side: l.side === "enemy" ? /** @type {const} */ ("enemy") : /** @type {const} */ ("ally") };
  });
  /** @type {Record<string, SlotData>} */
  const slots = {};
  for (const slot of FACTION_SLOTS) {
    const d = r.slots?.[slot];
    if (d) slots[slot] = { ally: points(d.ally), enemy: points(d.enemy), favors: nat(d.favors), grudges: nat(d.grudges) };
  }
  return { lines, slots };
}

/**
 * The five lines as the sheet shows them.
 * @param {unknown} raw
 * @param {Record<string, string>} names
 */
export function allegianceLines(raw, names) {
  const a = normalize(raw);
  return a.lines.map(({ slot, side }, i) => {
    const d = slot ? a.slots[slot] : undefined;
    const p = d?.[side] ?? { rating: 0, pool: 0 };
    return { i, slot, side, name: names[slot] ?? "", rating: p.rating, pool: p.pool, favors: d?.favors ?? 0, grudges: d?.grudges ?? 0 };
  });
}

/**
 * A change through one line: `slot` and `side` re-point the line; `rating`,
 * `pool`, `favors`, `grudges` write the slot the line shows.
 * @param {unknown} raw
 * @param {number} line
 * @param {{slot?: string, side?: string, rating?: number, pool?: number, favors?: number, grudges?: number}} change
 * @returns {Allegiance}
 */
export function setAllegiance(raw, line, change) {
  const a = normalize(raw);
  const l = a.lines[line];
  if (!l) return a;
  if (change.slot !== undefined) l.slot = FACTION_SLOTS.includes(change.slot) ? change.slot : "";
  if (change.side !== undefined) l.side = change.side === "enemy" ? "enemy" : "ally";
  if (!l.slot) return a;
  const d = (a.slots[l.slot] ??= { ally: { rating: 0, pool: 0 }, enemy: { rating: 0, pool: 0 }, favors: 0, grudges: 0 });
  if (change.rating !== undefined) d[l.side].rating = nat(change.rating);
  if (change.pool !== undefined) d[l.side].pool = nat(change.pool);
  d[l.side].pool = Math.min(d[l.side].pool, d[l.side].rating);
  if (change.favors !== undefined) d.favors = nat(change.favors);
  if (change.grudges !== undefined) d.grudges = nat(change.grudges);
  return a;
}

/** @returns {Record<string, string>} the world's faction names by slot */
export function factionNames() {
  try {
    return /** @type {Record<string, string>} */ (game.settings?.get("sots-extras", /** @type {any} */ ("factions")) ?? {});
  } catch {
    return {};
  }
}
