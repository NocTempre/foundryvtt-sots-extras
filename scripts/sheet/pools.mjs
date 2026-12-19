/**
 * The party's pools of tokens: a world list the GM names, adds and removes.
 * A world starts with one pool, unnamed until the GM names it; the import may
 * name it later.
 */
import { MODULE_ID } from "./pack.mjs";
import { read, update } from "./lists.mjs";

export const PARTY_POOLS = "partyPools";

/** @returns {import("./lists.mjs").Pool[]} */
export function partyPools() {
  try {
    return read("pools", game.settings?.get(MODULE_ID, PARTY_POOLS));
  } catch {
    return [];
  }
}

/** @type {Promise<unknown>} the last change to the pools, done or on its way */
let last = Promise.resolve();

/**
 * Changes the pools, one change at a time: each reads the list the one before
 * it saved, so a rename right after a spend keeps both.
 * @param {(pools: import("./lists.mjs").Pool[]) => import("./lists.mjs").Pool[]} change
 * @returns {Promise<void>}
 */
export function changePartyPools(change) {
  const done = last.then(async () => {
    await game.settings?.set(MODULE_ID, PARTY_POOLS, change(partyPools()));
  });
  last = done.catch(() => {});
  return done;
}

/**
 * Adds tokens to a pool, or takes them when `n` is negative.
 * @param {string} id
 * @param {number} n
 */
export const addTokens = (id, n) =>
  changePartyPools((pools) => update("pools", pools, id, { value: (pools.find((p) => p.id === id)?.value ?? 0) + n }));
