/**
 * Whom a card or a button names, and their Health or Morale: where it is
 * kept, how it stands, and every way it changes.
 */
import { int } from "../numbers.mjs";
import { after } from "../points-math.mjs";
import { change } from "../rules/undo.mjs";
import { CIRCLES } from "./layout.mjs";
import { inTurn } from "./writes.mjs";

/** @typedef {"health"|"morale"} Track */
/** @typedef {{n: number, changes: import("../rules/undo.mjs").Change[]}} Moved n: the points that moved, never below 0; changes: for an Undo */

/** @param {string} uuid a token's uuid, or an actor's own where it has no token on the scene */
export function actorOf(uuid) {
  const who = /** @type {any} */ (foundry.utils.fromUuidSync(uuid));
  return who?.documentName === "Actor" ? who : (who?.actor ?? null);
}

/**
 * The ability a hero keeps a track on; none for a foe.
 * @param {any} actor
 * @param {string} track
 * @returns {any}
 */
export const trackItem = (actor, track) => actor?.items?.find((/** @type {any} */ i) => i.system?.linkToResource && i.system?.resourceId === track);

/**
 * How a track stands. A hero keeps Health and Morale on its track abilities; a foe in its resources.
 * @param {any} actor
 * @param {Track} track
 */
export function current(actor, track) {
  const item = trackItem(actor, track);
  if (item) return { item, value: int(item.system.pool), min: int(item.system.min), max: int(item.system.rating) };
  const r = actor.system.resources?.[track];
  return { item: null, value: int(r?.value), min: Number(r?.min ?? (actor.type === "pc" ? CIRCLES.trackMin : CIRCLES.foeMin)), max: int(r?.max) };
}

/** @type {WeakMap<any, object>} what each one's moves wait on: nobody else holds it, so a move may be made inside any other turn */
const lines = new WeakMap();

/**
 * Moves a track, one move at a time for each of them.
 * @param {any} actor
 * @param {Track} track
 * @param {import("../points-math.mjs").Move} how
 * @returns {Promise<Moved>}
 */
function move(actor, track, how) {
  const line = lines.get(actor) ?? {};
  lines.set(actor, line);
  return inTurn(line, async () => {
    const { item, ...level } = current(actor, track);
    const to = after(level, how);
    if (to === level.value) return { n: 0, changes: [] };
    const changes = await (item ? change(item, { "system.pool": to }) : change(actor, { [`system.resources.${track}.value`]: to }));
    return { n: Math.abs(current(actor, track).value - level.value), changes };
  });
}

/**
 * Takes points off a track, no lower than its least. An Undo puts it back to where it stood.
 * @param {any} actor
 * @param {Track} track
 * @param {number} n
 * @returns {Promise<Moved>}
 */
export async function hurt(actor, track, n) {
  const lost = await move(actor, track, { lose: n });
  return { ...lost, changes: lost.changes.map((c) => ({ ...c, back: true })) };
}

/** Gives a track points, no higher than its most. */
export const heal = (/** @type {any} */ actor, /** @type {Track} */ track, /** @type {number} */ n) => move(actor, track, { gain: n });

/** Sets a track to a number of someone's own, above its most too. */
export const setTrack = (/** @type {any} */ actor, /** @type {Track} */ track, /** @type {number} */ to) => move(actor, track, { set: to });

/** Reads a track from a button or a request. */
export const trackFrom = (/** @type {unknown} */ named) => /** @type {Track} */ (named === "morale" ? "morale" : "health");

/** What a track is called on a card. */
export const trackName = (/** @type {string} */ track) => String(game.i18n?.localize(`SOTS-EXTRAS.Card.${track}`));
