/** Who is out of air, and since when. */
import { int } from "../numbers.mjs";
import { rulesValues } from "./rules.mjs";
import { heroesHere } from "../party.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { relay } from "../relay.mjs";

/** @typedef {import("./hazard-math.mjs").Air} Air */

/** The actor's flag for its rounds without `air`; what heat or cold and being Dazed add are temporary effects (effects.mjs). */
export const FLAG = "exposure";

/** Whether the world has the figures for going without air. */
export const airOffered = () => int(rulesValues().airTest) > 0;

/**
 * Who may be in it: the heroes, and whoever stands on the scene or is targeted.
 * @returns {{uuid: string, name: string, img: string, actor: any, hero: any, picked: boolean}[]}
 */
export function people() {
  const canvas = /** @type {any} */ (globalThis).canvas;
  const picked = new Set([...(canvas?.tokens?.controlled ?? []), .../** @type {any} */ (game.user?.targets ?? [])].map((/** @type {any} */ x) => x.actor?.uuid));
  const tokens = /** @type {any[]} */ (canvas?.scene?.tokens?.contents ?? []).filter((x) => x.actor).map((x) => ({ uuid: String(x.uuid), name: String(x.name), actor: x.actor }));
  const heroes = heroesHere().filter((a) => !tokens.some((x) => x.actor === a)).map((a) => ({ uuid: String(a.uuid), name: String(a.name), actor: a }));
  return [...heroes, ...tokens].map(({ actor, ...p }) => ({ ...p, img: String(actor.img ?? ""), actor, hero: actor.type === "pc" ? actor : null, picked: picked.has(actor.uuid) }));
}

export const airOf = (/** @type {any} */ actor) => /** @type {Air|null} */ (actor?.getFlag(MODULE_ID, FLAG)?.air ?? null);

/** Whether someone has no breath left to hold; false while they hold it. */
export const isSuffocating = (/** @type {any} */ actor) => (airOf(actor)?.round ?? 0) > 0;

/** Whether someone is without air, their breath held or not. */
export const isAirless = (/** @type {any} */ actor) => Boolean(airOf(actor));

/**
 * Takes someone's air away, a hero's or a foe's, from any client.
 * @param {any} actor
 * @param {{held?: boolean}} [how] held: they had warning, and hold their breath for as long as the rules say
 */
export const startAir = (actor, { held = false } = {}) => relay("airless", { actor: String(actor.uuid), held });
