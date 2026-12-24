/**
 * The party's pools of tokens: a world list the GM names, adds and removes.
 * A world starts with one pool, unnamed until the GM names it; the import may
 * name it later. The first is the Refresh tokens, which have a stack on every
 * screen (refresh-stack.mjs); the others stand on the hero sheets.
 */
import { MODULE_ID } from "./pack.mjs";
import { add, read, update } from "./lists.mjs";
import { takenBack } from "../rules/refresh-math.mjs";
import { inTurn } from "./writes.mjs";

export const PARTY_POOLS = "partyPools";

/** @returns {import("./lists.mjs").Pool[]} */
export function partyPools() {
  try {
    return read("pools", game.settings?.get(MODULE_ID, PARTY_POOLS));
  } catch {
    return [];
  }
}

const POOLS = {};

/**
 * Changes the pools, one change at a time: each reads the list the one before
 * it saved, so a rename right after a spend keeps both.
 * @param {(pools: import("./lists.mjs").Pool[]) => import("./lists.mjs").Pool[]} change
 * @returns {Promise<void>}
 */
export function changePartyPools(change) {
  return inTurn(POOLS, async () => {
    await game.settings?.set(MODULE_ID, PARTY_POOLS, change(partyPools()));
  });
}

/**
 * Adds tokens to a pool, or takes them when `n` is negative.
 * @param {string} id
 * @param {number} n
 */
export const addTokens = (id, n) =>
  changePartyPools((pools) => update("pools", pools, id, { value: (pools.find((p) => p.id === id)?.value ?? 0) + n }));

/** @returns {import("./lists.mjs").Pool|null} the pool the Refresh tokens are in; none where the GM has removed them all */
export const refreshPool = () => partyPools()[0] ?? null;

/** The party's other pools, each named by the GM. */
export const otherPools = () => partyPools().slice(1);

/**
 * Changes the Refresh tokens' pool. A party with no pool left gets one again, so no token is lost.
 * @param {(pool: import("./lists.mjs").Pool) => Partial<import("./lists.mjs").Pool>} change
 */
export const changeRefresh = (change) =>
  changePartyPools((pools) => {
    const now = pools.length ? pools : add("pools", pools, "party", {});
    return update("pools", now, now[0].id, change(now[0]));
  });

/**
 * Undoes what a pool gained, or lost below 0.
 * @param {import("../rules/undo.mjs").Tokens} tokens
 */
export const undoTokens = ({ pool: id, n, held }) =>
  changePartyPools((pools) => {
    const pool = pools.find((p) => p.id === id);
    return pool ? update("pools", pools, id, n < 0 ? { value: pool.value - n } : takenBack(pool, n, Boolean(held))) : pools;
  });
