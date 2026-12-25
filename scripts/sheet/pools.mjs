/**
 * The party's pools of tokens: a list the GM names, adds and removes, kept on
 * the Party that plays and changed on its sheet's Pools tab (party-pools.mjs).
 * The first is the Refresh tokens, which also have a stack on every screen
 * (refresh-stack.mjs). A world without a Party gets one with its first token.
 */
import { MODULE_ID } from "./pack.mjs";
import { makeParty, partyActor } from "../party.mjs";
import { add, read, update } from "./lists.mjs";
import { takenBack } from "../rules/refresh-math.mjs";
import { inTurn } from "./writes.mjs";

/** The flag on the Party that holds them. */
export const POOLS = "pools";

/** @returns {import("./lists.mjs").Pool[]} */
export const partyPools = () => read("pools", partyActor()?.getFlag(MODULE_ID, POOLS));

const TURNS = {};

/**
 * Changes the pools, one change at a time: each reads the list the one before
 * it saved, so a rename right after a spend keeps both. The Refresh tokens'
 * pool is there from the first change on.
 * @param {(pools: import("./lists.mjs").Pool[]) => import("./lists.mjs").Pool[]} change
 * @returns {Promise<void>}
 */
export function changePartyPools(change) {
  return inTurn(TURNS, async () => {
    const party = partyActor() ?? (await makeParty());
    const now = partyPools();
    await party.setFlag(MODULE_ID, POOLS, change(now.length ? now : add("pools", now, "party", {})));
  });
}

/**
 * Adds tokens to a pool, or takes them when `n` is negative; one with a most holds no more than that.
 * @param {string} id
 * @param {number} n
 */
export const addTokens = (id, n) =>
  changePartyPools((pools) => {
    const pool = pools.find((p) => p.id === id);
    if (!pool) return pools;
    const next = Math.max(0, pool.value + n);
    return update("pools", pools, id, { value: n > 0 && pool.max ? Math.max(pool.value, Math.min(pool.max, next)) : next });
  });

/** @returns {import("./lists.mjs").Pool|null} the pool the Refresh tokens are in; none until the first is earned */
export const refreshPool = () => partyPools()[0] ?? null;

/** The party's other pools, each named by the GM. */
export const otherPools = () => partyPools().slice(1);

/**
 * Changes the Refresh tokens' pool.
 * @param {(pool: import("./lists.mjs").Pool) => Partial<import("./lists.mjs").Pool>} change
 */
export const changeRefresh = (change) => changePartyPools((pools) => update("pools", pools, pools[0].id, change(pools[0])));

/**
 * Undoes what a pool gained, or lost below 0.
 * @param {import("../rules/undo.mjs").Tokens} tokens
 */
export const undoTokens = ({ pool: id, n, held }) =>
  changePartyPools((pools) => {
    const pool = pools.find((p) => p.id === id);
    return pool ? update("pools", pools, id, n < 0 ? { value: pool.value - n } : takenBack(pool, n, Boolean(held))) : pools;
  });
