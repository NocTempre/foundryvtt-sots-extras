/**
 * The paths between the parts of a scene, as data. A path may need clues
 * first (a secret door, a key, a trail to follow): it is closed until the
 * table has them all, or until the GM opens it. What was opened, shown and
 * visited is play, and is handed in. Pure, so the unit tests check it without Foundry.
 */

/** @typedef {{a: string, b: string, note: string, needs: string[]}} Way the ids of the two parts it joins; note: the GM's own word on it; needs: clues, by key */
/** @typedef {(key: string) => boolean} Found whether the table has a clue */
/** @typedef {{id: string, n?: string, title: string, spot?: {x: number, y: number}}} Place */
/** @typedef {{here: string, been: string[], shown: string[], opened: string[]}} Play where the party is, the parts it was at, the places shown to the players, and the paths the GM opened, by their keys */
/** @typedef {{here: string, list: {id: string, n: string, title: string, been: boolean, x: number|null, y: number|null}[], ways: {a: string, b: string}[]}} Told what the players may know of a scene's places */

const ENDS = 100;
const text = (/** @type {any} */ v) => String(v ?? "");
/** A percentage kept inside the picture. */
export const spot = (/** @type {unknown} */ v) => Math.min(ENDS, Math.max(0, Math.round((Number(v) || 0) * 10) / 10));
/**
 * A box kept inside the picture: one that would reach past its edge is moved back in, its size kept.
 * @param {{x?: unknown, y?: unknown, w?: unknown, h?: unknown}} box
 */
export const boxIn = (box) => {
  const [w, h] = [spot(box.w), spot(box.h)];
  return { x: spot(Math.min(spot(box.x), ENDS - w)), y: spot(Math.min(spot(box.y), ENDS - h)), w, h };
};

/** What a path is known by, either way round. */
export const wayKey = (/** @type {{a: string, b: string}} */ { a, b }) => [a, b].sort((x, y) => (x < y ? -1 : 1)).join("|");

/**
 * The paths as stored, made whole: each once, and one to a part that is gone goes with it.
 * @param {unknown} stored
 * @param {{id: string}[]} list the scene's parts
 * @returns {Way[]}
 */
export function waysFrom(stored, list) {
  const has = (/** @type {unknown} */ id) => list.some((f) => f.id === id);
  const ways = /** @type {any[]} */ (Array.isArray(stored) ? stored : []).filter((w) => has(w?.a) && has(w?.b) && w.a !== w.b)
    .map((w) => ({ a: text(w.a), b: text(w.b), note: text(w.note), needs: [...new Set((Array.isArray(w.needs) ? w.needs : []).map(text).filter(Boolean))] }));
  return ways.filter((w, i) => ways.findIndex((x) => wayKey(x) === wayKey(w)) === i);
}

/** Whether the party can take a path now. */
export const isOpen = (/** @type {Way} */ w, /** @type {Found} */ found, /** @type {string[]} */ opened) => opened.includes(wayKey(w)) || w.needs.every(found);

/** The path between two parts, either way round. */
export const wayOf = (/** @type {Way[]} */ ways, /** @type {string} */ a, /** @type {string} */ b) => ways.find((w) => wayKey(w) === wayKey({ a, b }));

/**
 * A path changed, made if there was none yet, or taken away with null.
 * @param {Way[]} ways
 * @param {string} a
 * @param {string} b
 * @param {Partial<Way>|null} change
 * @returns {Way[]}
 */
export function withWay(ways, a, b, change) {
  const was = wayOf(ways, a, b);
  if (!change) return ways.filter((w) => w !== was);
  return was ? ways.map((w) => (w === was ? { ...w, ...change } : w)) : [...ways, { a, b, note: "", needs: [], ...change }];
}

/** The paths with a clue gone: none needs it any more, and one that needed nothing else goes with it, unless the GM had opened it. */
export const withoutNeed = (/** @type {Way[]} */ ways, /** @type {string} */ key, /** @type {string[]} */ opened) =>
  ways.filter((w) => opened.includes(wayKey(w)) || w.needs.length !== 1 || w.needs[0] !== key).map((w) => ({ ...w, needs: w.needs.filter((x) => x !== key) }));

/** The parts some row of paths leads to from one of them. */
function reached(/** @type {Way[]} */ ways, /** @type {string} */ from) {
  const has = new Set([from]);
  for (let was = 0; was < has.size;) {
    was = has.size;
    for (const w of ways) if (has.has(w.a) || has.has(w.b)) has.add(w.a).add(w.b);
  }
  return has;
}

/** The parts a change of the paths leaves without any path from where the party is, by id. */
export function cutOff(/** @type {string} */ from, /** @type {Way[]} */ before, /** @type {Way[]} */ after) {
  const now = reached(after, from);
  return [...reached(before, from)].filter((id) => !now.has(id));
}

/**
 * What the players may know: the places shown to them and the open paths between
 * those, each field picked by name. A step of the story, a closed path, what it
 * needs, what a place holds and the GM's words are not among them.
 * @param {Place[]} places the scene's places, no step of its story
 * @param {Way[]} ways
 * @param {Play} play
 * @param {Found} found
 * @returns {Told}
 */
export function known(places, ways, { here, been, shown, opened }, found) {
  const list = places.filter((p) => shown.includes(p.id)).map((p) => ({ id: p.id, n: text(p.n), title: p.title, been: been.includes(p.id), x: p.spot?.x ?? null, y: p.spot?.y ?? null }));
  const has = (/** @type {string} */ id) => list.some((p) => p.id === id);
  return { here: has(here) ? here : "", list, ways: ways.filter((w) => has(w.a) && has(w.b) && isOpen(w, found, opened)).map((w) => ({ a: w.a, b: w.b })) };
}
