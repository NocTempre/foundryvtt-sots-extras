/**
 * What an adventure looks like before play, made of what it looks like now.
 * Pure, so the unit tests check it without Foundry.
 */

/** @typedef {{value: number, max: number, min?: number}} Track */

/** A track or pool with all of it back; one with no most has only what it holds. */
const full = (/** @type {any} */ r) => (r && Number(r.max) > 0 && r.value !== r.max ? { ...r, value: r.max } : r);

/** Whether two values are the same data. */
const same = (/** @type {unknown} */ a, /** @type {unknown} */ b) => JSON.stringify(a) === JSON.stringify(b);

const fullAll = (/** @type {Record<string, any>} */ tracks) => Object.fromEntries(Object.entries(tracks).map(([k, r]) => [k, full(r)]));

/** A list of rows, or the record of rows an older world keeps, with a change made to each. */
const each = (/** @type {any} */ rows, /** @type {(row: any) => any} */ change) => (Array.isArray(rows) ? rows.map(change) : Object.fromEntries(Object.entries(rows ?? {}).map(([k, r]) => [k, change(r)])));

/** The numbers a foe turns to when the GM says so, all turned off. */
const altOff = (/** @type {Record<string, any>|undefined} */ alt) => Object.fromEntries(Object.entries(alt ?? {}).map(([k, a]) => [k, a?.on ? { ...a, on: false } : a]));

/**
 * A form a foe is not in: whole, as if it had never been turned to.
 * @param {any} form
 */
function freshForm({ spent, ...form }) {
  if (!form.kept) return form;
  const { dead, ...kept } = form.kept;
  return { ...form, kept: { ...kept, tracks: fullAll(kept.tracks ?? {}), pools: each(kept.pools, full), alt: altOff(kept.alt) } };
}

/**
 * What to write on a foe in its first form for it to stand as before play.
 * @param {{tracks: Record<string, Track|undefined>, foe: Record<string, any>}} now its tracks, and what the module keeps of it
 * @returns {{tracks: Record<string, number>, foe: Record<string, unknown>}} only what differs: each track's value, each of the module's fields
 */
export function freshFoe({ tracks, foe }) {
  const wanted = {
    ...(foe.pools ? { pools: each(foe.pools, full) } : {}),
    ...(foe.alt ? { alt: altOff(foe.alt) } : {}),
    ...(foe.forms ? { forms: foe.forms.map(freshForm) } : {}),
    ...(foe.ends ? { ends: { ...foe.ends, found: false, broken: false } } : {}),
    ...(foe.refreshed ? { refreshed: false, given: null } : {}),
  };
  // a foe nothing was ever marked on has no marks to take off
  if (wanted.ends && !foe.ends.found && !foe.ends.broken) delete wanted.ends;
  return {
    tracks: Object.fromEntries(Object.entries(tracks).flatMap(([k, r]) => (r && full(r) !== r ? [[k, r.max]] : []))),
    foe: Object.fromEntries(Object.entries(wanted).filter(([k, v]) => !same(v, foe[k]))),
  };
}

/** Which marks of use an item keeps, and what each is before play. */
const USES = /** @type {const} */ ({ used: 0, usedScene: false, usedNow: false, off: false, drunk: 0 });

/** What to write on an item for all its uses to be there; empty where they are. */
export const freshUses = (/** @type {Record<string, any>} */ flags) => Object.fromEntries(Object.entries(USES).filter(([k]) => flags[k]));

/**
 * An adventure's progress without what the GM ticked.
 * @param {Record<string, any>} progress
 * @param {{clues: boolean, places: boolean}} without
 */
export function freshProgress({ found, led, given, scene, visited, focus, places, shown, opened, ...rest }, { clues, places: went }) {
  return { ...rest, found: clues ? {} : found, ...(clues ? {} : { led, given }), ...(went ? {} : { scene, visited, focus, places, shown, opened }) };
}

/**
 * How many clues the table has, found or only led to, or held as a copy by a hero.
 * @param {Record<string, any>} progress
 * @param {string[]} copies the keys of the clues the heroes hold
 */
export const cluesHad = ({ found = {}, led = {} }, copies) => new Set([...Object.keys(found), ...Object.keys(led), ...copies]).size;
