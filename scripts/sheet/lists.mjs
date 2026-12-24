/**
 * The sheets' repeating boxes as lists that start empty and grow and shrink:
 * What is Best in Life?, Allegiances, Sorcerous Spheres, languages, the pools of
 * tokens (the party's, a foe's, a hero's own buckets), each named by whoever
 * keeps it, the Advancement points a hero has spent, and what Corruption changed.
 *
 * An entry may point at a document (`uuid`), dropped in from a compendium or
 * the sidebar; its name is still typed text, so hand entry always works.
 *
 * Pure functions: the sheet stores what they return in its flags.
 */
import { whole } from "../numbers.mjs";

const text = (/** @type {unknown} */ v) => (typeof v === "string" ? v : "");

/** @typedef {{id: string, text: string, mark: boolean}} Best */
/** @typedef {{id: string, name: string, uuid: string, side: "for"|"against", rating: number, pool: number, unranked: number}} Allegiance */
/** @typedef {{id: string, name: string, uuid: string, health: boolean, morale: boolean}} Sphere */
/** @typedef {{id: string, name: string, uuid: string}} Language */
/** @typedef {{id: string, name: string, uuid: string}} Faction */
/** @typedef {{id: string, name: string, value: number, max: number, key?: string, held?: number, ended?: boolean}} Pool held: Refresh tokens that wait for the end of a chase; ended: their scene is over, and the GM has yet to say what becomes of them */
/** @typedef {{id: string, text: string, cost: number}} Advance */
/** @typedef {{id: string, name: string, group: string, ranks: number, each?: boolean, good?: string}} Temporary an ability for one adventure: its group, or General, and the ranks the party shares; each: every hero got that many; good: what they are for */
/** @typedef {{id: string, text: string}} Line */

/**
 * The tracks a hero's Spheres are marked with, each once.
 * @param {Sphere[]} spheres
 * @returns {("health"|"morale")[]}
 */
export const marked = (spheres) => /** @type {("health"|"morale")[]} */ (["health", "morale"]).filter((track) => spheres.some((s) => s[track]));

/**
 * How many of a list's lines have a name, beside how many the hero may have.
 * @param {{name: string}[]} list
 * @param {number|null} of null while the rules do not say
 * @returns {{have: number, of: number|null, over: boolean, shown: boolean}} shown: there is something to count
 */
export function counted(list, of) {
  const have = list.filter((e) => e.name.trim()).length;
  return { have, of, over: of !== null && have > of, shown: of !== null && (of > 0 || have > 0) };
}

/** Each list's entry, made whole from whatever was stored. */
export const SHAPES = {
  best: (/** @type {any} */ e, /** @type {string} */ id) => ({ id, text: text(e?.text), mark: Boolean(e?.mark) }),
  allegiances: (/** @type {any} */ e, /** @type {string} */ id) => {
    const rating = whole(e?.rating);
    return {
      id,
      name: text(e?.name),
      uuid: text(e?.uuid),
      side: e?.side === "against" ? /** @type {const} */ ("against") : /** @type {const} */ ("for"),
      rating,
      pool: Math.min(whole(e?.pool), rating),
      // Favor (an Ally) or Grudge (an Enemy): points with this faction that come with no rank
      unranked: whole(e?.unranked),
    };
  },
  spheres: (/** @type {any} */ e, /** @type {string} */ id) => ({ id, name: text(e?.name), uuid: text(e?.uuid), health: Boolean(e?.health), morale: Boolean(e?.morale) }),
  languages: (/** @type {any} */ e, /** @type {string} */ id) => ({ id, name: text(e?.name), uuid: text(e?.uuid) }),
  // the factions of one adventure, on its journal
  factions: (/** @type {any} */ e, /** @type {string} */ id) => ({ id, name: text(e?.name), uuid: text(e?.uuid) }),
  // a pool of tokens; max 0 means no limit
  // a pool may stand for a General ability, by its key: a foe's ranked Burglary, say
  pools: (/** @type {any} */ e, /** @type {string} */ id) => ({ id, name: text(e?.name), value: whole(e?.value), max: whole(e?.max), ...(text(e?.key) ? { key: text(e?.key) } : {}), ...(whole(e?.held) ? { held: whole(e?.held) } : {}), ...(e?.ended ? { ended: true } : {}) }),
  // a hero's own bucket of tokens: a pool, never past its most (0 means no limit)
  buckets: (/** @type {any} */ e, /** @type {string} */ id) => {
    const max = whole(e?.max);
    return { id, name: text(e?.name), value: max ? Math.min(whole(e?.value), max) : whole(e?.value), max };
  },
  // an Advancement point spend: what it bought and what it cost, both typed
  advances: (/** @type {any} */ e, /** @type {string} */ id) => ({ id, text: text(e?.text), cost: whole(e?.cost) }),
  // an ability the GM adds for one adventure, on the Party
  temporary: (/** @type {any} */ e, /** @type {string} */ id) => ({ id, name: text(e?.name), group: text(e?.group) || "General", ranks: whole(e?.ranks), ...(e?.each ? { each: true } : {}), ...(text(e?.good) ? { good: text(e?.good) } : {}) }),
  // a lasting change Corruption made, in the player's words
  changes: (/** @type {any} */ e, /** @type {string} */ id) => ({ id, text: text(e?.text) }),
};

/**
 * Advancement points not yet spent: those earned, less every spend's cost; never below 0.
 * @param {unknown} earned
 * @param {unknown} advances as stored
 */
export const unspent = (earned, advances) => Math.max(0, whole(earned) - read("advances", advances).reduce((sum, e) => sum + e.cost, 0));

/** Whether `list` names one of the lists. */
export const isList = (/** @type {unknown} */ list) => typeof list === "string" && Object.hasOwn(SHAPES, list);

/** @typedef {keyof typeof SHAPES} ListName */

/**
 * The list as stored, every entry made whole; nothing stored is an empty list.
 * @param {ListName} list
 * @param {unknown} stored
 * @returns {any[]}
 */
export function read(list, stored) {
  if (!Array.isArray(stored)) return [];
  return stored.map((e, i) => SHAPES[list](e, text(e?.id) || `entry${i}`));
}

/**
 * Adds an entry at the end.
 * @param {ListName} list
 * @param {unknown} stored
 * @param {string} id a new id
 * @param {object} [fields]
 */
export function add(list, stored, id, fields = {}) {
  return [...read(list, stored), SHAPES[list](fields, id)];
}

/**
 * Removes an entry.
 * @param {ListName} list
 * @param {unknown} stored
 * @param {string} id
 */
export function remove(list, stored, id) {
  return read(list, stored).filter((e) => e.id !== id);
}

/**
 * Changes fields of one entry; the shape keeps them in range.
 * @param {ListName} list
 * @param {unknown} stored
 * @param {string} id
 * @param {object} change
 */
export function update(list, stored, id, change) {
  return read(list, stored).map((e) => (e.id === id ? SHAPES[list]({ ...e, ...change }, id) : e));
}

/**
 * Allegiances with a faction's Favor or Grudge points added, which come with no rank, or ranks that last: to the line
 * the hero has with that faction on that side, or to a new one.
 * @param {unknown} stored
 * @param {string} id a new line's id
 * @param {{name: string, side: "for"|"against", points: number, ranks?: boolean, uuid?: string}} owed ranks: the points are ranks, each with its pool point
 * @param {(name: string) => string} key what makes two names one faction
 */
export function owe(stored, id, { name, side, points, ranks = false, uuid = "" }, key) {
  const has = read("allegiances", stored).find((a) => a.side === side && key(a.name) === key(name));
  const line = has ?? { rating: 0, pool: 0, unranked: 0 };
  const more = ranks ? { rating: line.rating + points, pool: line.pool + points } : { unranked: line.unranked + points };
  return has ? update("allegiances", stored, has.id, more) : add("allegiances", stored, id, { name, side, uuid, ...more });
}

/**
 * Moves an entry to where another one is: before it when moving up, after it
 * when moving down, as a dragged row lands where it is dropped.
 * @param {ListName} list
 * @param {unknown} stored
 * @param {string} id the entry dragged
 * @param {string} target the entry it was dropped on
 */
export function move(list, stored, id, target) {
  const entries = read(list, stored);
  const from = entries.findIndex((e) => e.id === id);
  const to = entries.findIndex((e) => e.id === target);
  if (from === -1 || to === -1 || from === to) return entries;
  const [entry] = entries.splice(from, 1);
  entries.splice(to, 0, entry);
  return entries;
}
