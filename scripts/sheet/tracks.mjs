/**
 * Whom a card or a button names, and their Health or Morale.
 */
import { int } from "../numbers.mjs";
import { CIRCLES } from "./layout.mjs";

/** @param {string} uuid a token's uuid, or an actor's own where it has no token on the scene */
export function actorOf(uuid) {
  const who = /** @type {any} */ (foundry.utils.fromUuidSync(uuid));
  return who?.documentName === "Actor" ? who : (who?.actor ?? null);
}

/**
 * A hero keeps Health and Morale on its track abilities; a foe in its resources.
 * @param {any} actor
 * @param {"health"|"morale"} track
 */
export function current(actor, track) {
  const item = actor.items?.find((/** @type {any} */ i) => i.system?.linkToResource && i.system?.resourceId === track);
  return item ? { item, value: int(item.system.pool), min: int(item.system.min) } : { item: null, value: int(actor.system.resources?.[track]?.value), min: Number(actor.system.resources?.[track]?.min ?? (actor.type === "pc" ? CIRCLES.trackMin : CIRCLES.foeMin)) };
}

/** @typedef {"health"|"morale"} Track */

/** Reads a track from a button or a request. */
export const trackFrom = (/** @type {unknown} */ named) => /** @type {Track} */ (named === "morale" ? "morale" : "health");

/** What a track is called on a card. */
export const trackName = (/** @type {string} */ track) => String(game.i18n?.localize(`SOTS-EXTRAS.Card.${track}`));
