/**
 * A map with rooms, as data: where the party is, the rooms, and the ways
 * between them. A way may need clues first (a secret door, a key, a trail to
 * follow): it is closed until the table has them all, or until the GM opens
 * it. Pure, so the unit tests check it without Foundry.
 */

/** @typedef {{id: string, n: string, name: string, x: number, y: number, shown: boolean, holds: string[]}} Room x and y in percent of the picture; holds: what is in it, by uuid */
/** @typedef {{a: string, b: string, note: string, needs: string[], open: boolean}} Way note: the GM's own word on it; needs: clues, by uuid; open: the GM opened it whatever it needs */
/** @typedef {{here: string, list: Room[], ways: Way[]}} Rooms */
/** @typedef {(uuid: string) => boolean} Found whether the table has a clue */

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
const ids = (/** @type {unknown} */ v) => [...new Set((Array.isArray(v) ? v : []).map(text).filter((x) => x !== ""))];

/**
 * The rooms as stored, made whole: a way to a room that is gone goes with it.
 * @param {any} flag
 * @returns {Rooms|null} null for a scene with none
 */
export function roomsFrom(flag) {
  const stored = /** @type {any[]} */ (Array.isArray(flag?.list) ? flag.list : []);
  const list = stored.filter((r) => r?.id).map((r) => ({ id: text(r.id), n: text(r.n), name: text(r.name), x: spot(r.x), y: spot(r.y), shown: r.shown === true, holds: ids(r.holds) }));
  if (!list.length) return null;
  const has = (/** @type {unknown} */ id) => list.some((r) => r.id === id);
  const ways = /** @type {any[]} */ (Array.isArray(flag.ways) ? flag.ways : []);
  return {
    here: has(flag.here) ? text(flag.here) : "",
    list,
    ways: ways.filter((w) => has(w?.a) && has(w?.b) && w.a !== w.b).map((w) => ({ a: text(w.a), b: text(w.b), note: text(w.note), needs: ids(w.needs), open: w.open === true })),
  };
}

const joins = (/** @type {Way} */ w, /** @type {string} */ a, /** @type {string} */ b) => (w.a === a && w.b === b) || (w.a === b && w.b === a);

/** Whether the party can take a way now. */
export const isOpen = (/** @type {Way} */ w, /** @type {Found} */ found) => w.open || w.needs.every(found);

/** The way between two rooms, either way round. */
export const wayOf = (/** @type {Rooms} */ rooms, /** @type {string} */ a, /** @type {string} */ b) => rooms.ways.find((w) => joins(w, a, b));

/** The party goes to a room, by a way or not: the players know it from then on. */
export const goTo = (/** @type {Rooms} */ rooms, /** @type {string} */ id) => ({ ...rooms, here: id, list: rooms.list.map((r) => (r.id === id ? { ...r, shown: true } : r)) });

/** One room changed. */
export const withRoom = (/** @type {Rooms} */ rooms, /** @type {string} */ id, /** @type {Partial<Room>} */ change) => ({ ...rooms, list: rooms.list.map((r) => (r.id === id ? { ...r, ...change } : r)) });

/**
 * A way changed, made if there was none yet, or taken away with null.
 * @param {Rooms} rooms
 * @param {string} a
 * @param {string} b
 * @param {Partial<Way>|null} change
 * @returns {Rooms}
 */
export function withWay(rooms, a, b, change) {
  if (!change) return { ...rooms, ways: rooms.ways.filter((w) => !joins(w, a, b)) };
  if (!wayOf(rooms, a, b)) return { ...rooms, ways: [...rooms.ways, { a, b, note: "", needs: [], open: false, ...change }] };
  return { ...rooms, ways: rooms.ways.map((w) => (joins(w, a, b) ? { ...w, ...change } : w)) };
}

/** The rooms with a clue gone: no way needs it any more, and one that needed nothing else goes with it, unless the GM had opened it. */
export const withoutNeed = (/** @type {Rooms} */ rooms, /** @type {string} */ uuid) => ({
  ...rooms,
  ways: rooms.ways.filter((w) => w.open || w.needs.length !== 1 || w.needs[0] !== uuid).map((w) => ({ ...w, needs: w.needs.filter((x) => x !== uuid) })),
});

/** The rooms some row of ways leads to, from where the party is or else the first. */
function reached(/** @type {Rooms} */ rooms) {
  const has = new Set([rooms.here || rooms.list[0]?.id]);
  for (let was = 0; was < has.size;) {
    was = has.size;
    for (const w of rooms.ways) if (has.has(w.a) || has.has(w.b)) has.add(w.a).add(w.b);
  }
  return has;
}

/** The rooms a change of the ways leaves without any way there. */
export function cutOff(/** @type {Rooms} */ before, /** @type {Rooms} */ after) {
  const [was, now] = [reached(before), reached(after)];
  return before.list.filter((r) => was.has(r.id) && !now.has(r.id));
}

/** A room moved up or down the list by one place. */
export function shifted(/** @type {Rooms} */ rooms, /** @type {string} */ id, /** @type {number} */ by) {
  const list = [...rooms.list];
  const from = list.findIndex((r) => r.id === id);
  const to = from + by;
  if (from < 0 || to < 0 || to >= list.length) return rooms;
  list.splice(to, 0, ...list.splice(from, 1));
  return { ...rooms, list };
}

/** A room taken away, and every way to it. */
export const without = (/** @type {Rooms} */ rooms, /** @type {string} */ id) => ({ here: rooms.here === id ? "" : rooms.here, list: rooms.list.filter((r) => r.id !== id), ways: rooms.ways.filter((w) => w.a !== id && w.b !== id) });

/**
 * What the players may know: the rooms shown to them and the open ways between
 * those. A closed way, what it needs, what a room holds and the GM's words are left out.
 * @param {Rooms} rooms
 * @param {Found} found
 * @returns {Rooms}
 */
export function known(rooms, found) {
  const list = rooms.list.filter((r) => r.shown).map((r) => ({ ...r, holds: [] }));
  const has = (/** @type {string} */ id) => list.some((r) => r.id === id);
  return {
    here: has(rooms.here) ? rooms.here : "",
    list,
    ways: rooms.ways.filter((w) => has(w.a) && has(w.b) && isOpen(w, found)).map((w) => ({ a: w.a, b: w.b, note: "", needs: [], open: true })),
  };
}

/**
 * The rooms as the menu lists them: the ones a way leads to from where the
 * party is, then the rest. With no way from here, all of them are one list.
 * @param {Rooms} rooms
 * @returns {{near: Room[], rest: Room[]}}
 */
export function around(rooms) {
  const others = rooms.list.filter((r) => r.id !== rooms.here);
  const near = others.filter((r) => wayOf(rooms, rooms.here, r.id));
  return { near, rest: others.filter((r) => !near.includes(r)) };
}
