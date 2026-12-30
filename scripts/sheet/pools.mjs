/**
 * The party's pools of tokens: a list the GM names, adds and removes, kept on
 * the Party that plays and changed on its sheet's Pools tab (party-pools.mjs).
 * The first is the Refresh tokens, which also have a stack on every screen
 * (refresh-stack.mjs). A world without a Party gets one with its first token.
 */
import { MODULE_ID } from "./pack.mjs";
import { makeParty, partyActor } from "../party.mjs";
import { add, read, update } from "./lists.mjs";
import { change } from "../rules/undo.mjs";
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
 * @param {(pools: import("./lists.mjs").Pool[]) => import("./lists.mjs").Pool[]} next
 * @returns {Promise<import("../rules/undo.mjs").Change[]>} for an Undo
 */
export function changePartyPools(next) {
  return inTurn(TURNS, async () => {
    const party = partyActor() ?? (await makeParty());
    const now = partyPools();
    return change(party, { [`flags.${MODULE_ID}.${POOLS}`]: next(now.length ? now : add("pools", now, "party", {})) });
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
 * @param {(pool: import("./lists.mjs").Pool) => Partial<import("./lists.mjs").Pool>} next
 */
export const changeRefresh = (next) => changePartyPools((pools) => update("pools", pools, pools[0].id, next(pools[0])));

/** @typedef {{pool: string, n: number, held?: boolean}} Tokens what a pool was given; held: earned in a chase */

/**
 * Takes back tokens a foe gave that is up again, as far as they are still there.
 * @param {Tokens} tokens
 */
export const takeTokens = ({ pool: id, n, held }) =>
  changePartyPools((pools) => {
    const pool = pools.find((p) => p.id === id);
    return pool ? update("pools", pools, id, takenBack(pool, n, Boolean(held))) : pools;
  });
