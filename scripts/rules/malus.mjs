/**
 * A foe's pools and every way they change, and the one its special abilities
 * are paid from: the first that stands for no ability. The GM names it, or an
 * import does; nothing here reads the name.
 */
import { after } from "../points-math.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { read, update } from "../sheet/lists.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { comesTo, eachMakes, usedOf } from "./malus-math.mjs";
import { rulesValues } from "./rules.mjs";
import { rowChange } from "./undo.mjs";

const PATH = `flags.${MODULE_ID}.foe.pools`;
const poolsOf = (/** @type {any} */ actor) => actor?.getFlag(MODULE_ID, "foe")?.pools;

/**
 * @param {any} actor
 * @returns {{id: string, name: string, value: number, max: number}|null} none for a hero, and for a foe without one
 */
export function malusOf(actor) {
  const pool = actor?.type === "npc" ? read("pools", poolsOf(actor)).find((p) => !p.key) : null;
  return pool ? { id: pool.id, name: pool.name, value: pool.value, max: pool.max } : null;
}

/**
 * What some of its points come to, by the rules' rates.
 * @param {number} n
 * @param {import("./malus-math.mjs").Buys} kind
 */
export const malusGives = (n, kind) => comesTo(n, eachMakes(kind, rulesValues()));

/**
 * How many of some of its points buy something, by the rules' rates; the rest are not spent.
 * @param {number} n
 * @param {import("./malus-math.mjs").Buys} kind
 */
export const malusUsed = (n, kind) => usedOf(n, eachMakes(kind, rulesValues()));

/**
 * Changes a foe's list of pools, after any change before it is saved.
 * @param {any} actor
 * @param {(pools: any[]) => any[]} change
 */
export const editPools = (actor, change) => inTurn(actor, () => actor.update({ [PATH]: change(poolsOf(actor)) }));

/**
 * Moves the points of one pool; nothing where it is gone.
 * @param {any} actor one this user owns
 * @param {string} id
 * @param {import("../points-math.mjs").Move} how
 * @returns {Promise<import("../sheet/tracks.mjs").Moved>}
 */
const move = (actor, id, how) => inTurn(actor, async () => {
  const pool = read("pools", poolsOf(actor)).find((p) => p.id === id);
  const now = pool ? after({ value: pool.value, min: 0, max: pool.max }, how) : 0;
  if (!pool || now === pool.value) return { n: 0, changes: [] };
  await actor.update({ [PATH]: update("pools", poolsOf(actor), id, { value: now }) });
  return { n: Math.abs(now - pool.value), changes: [rowChange(actor, PATH, id, "value", { was: pool.value, now })] };
});

/** Takes points out of a pool, never more than are there. */
export const spendPool = (/** @type {any} */ actor, /** @type {string} */ id, /** @type {number} */ n) => move(actor, id, { lose: Math.trunc(n) || 0 });

/** Gives a pool points, no more than its most: one with no most gets none. */
export const fillPool = (/** @type {any} */ actor, /** @type {string} */ id, /** @type {number} */ n) => move(actor, id, { gain: n });

/** Sets a pool to the GM's own number, above its most too. */
export const setPool = (/** @type {any} */ actor, /** @type {string} */ id, /** @type {number} */ to) => move(actor, id, { set: to });

/** Takes points out of the pool its specials are paid from. */
export const spendMalus = (/** @type {any} */ actor, /** @type {number} */ n) => spendPool(actor, malusOf(actor)?.id ?? "", n);
