/**
 * The sheets' repeating boxes as lists that start empty and grow and shrink:
 * What is Best in Life?, Allegiances, Sorcerous Spheres, the pools of
 * tokens (the party's, a foe's, a hero's own buckets), each named by whoever
 * keeps it, the Advancement points a hero has spent, and what Corruption changed.
 *
 * An entry may point at a document (`uuid`), dropped in from a compendium or
 * the sidebar; its name is still typed text, so hand entry always works.
 *
 * Pure functions: the sheet stores what they return in its flags.
 */


const nat = (/** @type {unknown} */ v) => Math.max(0, Math.trunc(Number(v) || 0));
const text = (/** @type {unknown} */ v) => (typeof v === "string" ? v : "");

/** @typedef {{id: string, text: string, mark: boolean}} Best */
/** @typedef {{id: string, name: string, uuid: string, side: "for"|"against", rating: number, pool: number, unranked: number}} Allegiance */
/** @typedef {{id: string, name: string, uuid: string, health: boolean, morale: boolean}} Sphere */
/** @typedef {{id: string, name: string, value: number, max: number}} Pool */
/** @typedef {{id: string, text: string, cost: number}} Advance */
/** @typedef {{id: string, text: string}} Line */

/** Each list's entry, made whole from whatever was stored. */
export const SHAPES = {
  best: (/** @type {any} */ e, /** @type {string} */ id) => ({ id, text: text(e?.text), mark: Boolean(e?.mark) }),
  allegiances: (/** @type {any} */ e, /** @type {string} */ id) => {
    const rating = nat(e?.rating);
    return {
      id,
      name: text(e?.name),
      uuid: text(e?.uuid),
      side: e?.side === "against" ? /** @type {const} */ ("against") : /** @type {const} */ ("for"),
      rating,
      pool: Math.min(nat(e?.pool), rating),
      // Favor (an Ally) or Grudge (an Enemy): points with this faction that come with no rank
      unranked: nat(e?.unranked),
    };
  },
  spheres: (/** @type {any} */ e, /** @type {string} */ id) => ({ id, name: text(e?.name), uuid: text(e?.uuid), health: Boolean(e?.health), morale: Boolean(e?.morale) }),
  // a pool of tokens; max 0 means no limit
  // a pool may stand for a General ability, by its key: a foe's ranked Burglary, say
  pools: (/** @type {any} */ e, /** @type {string} */ id) => ({ id, name: text(e?.name), value: nat(e?.value), max: nat(e?.max), ...(text(e?.key) ? { key: text(e?.key) } : {}) }),
  // a hero's own bucket of tokens: a pool, never past its most (0 means no limit)
  buckets: (/** @type {any} */ e, /** @type {string} */ id) => {
    const max = nat(e?.max);
    return { id, name: text(e?.name), value: max ? Math.min(nat(e?.value), max) : nat(e?.value), max };
  },
  // an Advancement point spend: what it bought and what it cost, both typed
  advances: (/** @type {any} */ e, /** @type {string} */ id) => ({ id, text: text(e?.text), cost: nat(e?.cost) }),
  // a lasting change Corruption made, in the player's words
  changes: (/** @type {any} */ e, /** @type {string} */ id) => ({ id, text: text(e?.text) }),
};

/**
 * Advancement points not yet spent: those earned, less every spend's cost; never below 0.
 * @param {unknown} earned
 * @param {unknown} advances as stored
 */
export const unspent = (earned, advances) => Math.max(0, nat(earned) - read("advances", advances).reduce((sum, e) => sum + e.cost, 0));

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
  if (from < 0 || to < 0 || from === to) return entries;
  const [entry] = entries.splice(from, 1);
  entries.splice(to, 0, entry);
  return entries;
}
