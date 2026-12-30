/**
 * What a hero's Sorcery hurts. The hero picks Health or Morale with their
 * first rank of Corruption, for good; a point of Corruption lets them choose
 * freely until the scene ends (core p. 102). Each Sphere says which it can
 * affect (core p. 103), and a spell stays within its Sphere. The pick is kept in the ability's
 * role; the free choice is a temporary effect (effects.mjs). One
 * attack hurts one of the two, whoever chose it.
 */
import { roleOf } from "../sheet/abilities.mjs";
import { hitTracks } from "../sheet/layout.mjs";
import { marked, read } from "../sheet/lists.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { isCorruption } from "./corruption-cost.mjs";
import { kindOf, nowOf, swap } from "./effects.mjs";
import { rulesValues } from "./rules.mjs";

/** @typedef {"health"|"morale"} Track */

/**
 * The tracks an ability's attacks hurt as its hero picked. A hero whose
 * Sorcery has no pick yet, imported before the sheet kept one, goes by what
 * their Spheres are marked with.
 * @param {any} item
 * @returns {Track[]} one once picked, else every one it may hurt
 */
export function pickedTracks(item) {
  const role = roleOf(item, MODULE_ID);
  const tracks = hitTracks(role);
  if (!role.choose || tracks.length < 2) return tracks;
  const on = marked(read("spheres", item.parent?.getFlag(MODULE_ID, "sheet")?.spheres));
  return on.length === 1 ? on : tracks;
}

/**
 * What one of the hero's Spheres can affect: what it is marked with, or either while it is not marked.
 * @param {import("../sheet/lists.mjs").Sphere} sphere
 * @returns {Track[]}
 */
export const affects = (sphere) => {
  const on = marked([sphere]);
  return on.length ? on : ["health", "morale"];
};

/** Whether an ability gives its hero Sorcery: Corruption, or one the GM marks as opening it. */
export const opensSorcery = (/** @type {any} */ item) => {
  const role = roleOf(item, MODULE_ID);
  return role.corruption || role.opens;
};

/** Whether a hero has bought the free choice for this scene. */
export const freeNow = (/** @type {any} */ actor) => nowOf(actor).freeTrack === true;

/** Buys a hero the free choice for this scene, or ends it. */
export const setFree = (/** @type {any} */ actor, /** @type {boolean} */ on) => swap(actor, ["freeTrack"], on ? kindOf("freeTrack") : null, { ability: "corruption" });

/**
 * What an attack may hurt now, and what the track not picked costs.
 * @param {any} item
 * @returns {{all: Track[], open: Track[], price: number|null, corruption: any}} all: the hero's pick first; open: free to take; price: what the other costs, null while the rules do not say
 */
export function trackChoice(item) {
  const role = roleOf(item, MODULE_ID);
  const picked = pickedTracks(item);
  const open = role.choose && freeNow(item.parent) ? role.hurts : picked;
  const corruption = role.choose ? (item.parent?.items?.find((/** @type {any} */ i) => isCorruption(i)) ?? null) : null;
  const cost = rulesValues().freeTrackCost;
  const price = open.length < role.hurts.length && typeof cost === "number" && corruption ? cost : null;
  // the hero's own pick comes first, so it is the one offered
  return { all: [...picked, ...role.hurts.filter((x) => !picked.includes(x))], open, price, corruption };
}
