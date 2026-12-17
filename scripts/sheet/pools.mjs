/**
 * The party's pools of tokens: a world list the GM names, adds and removes.
 * A world starts with one pool, unnamed until the GM names it; the import may
 * name it later.
 */
import { MODULE_ID } from "./pack.mjs";
import { read } from "./lists.mjs";

export const PARTY_POOLS = "partyPools";

/** @returns {import("./lists.mjs").Pool[]} */
export function partyPools() {
  try {
    return read("pools", game.settings?.get(MODULE_ID, PARTY_POOLS));
  } catch {
    return [];
  }
}

/** @param {import("./lists.mjs").Pool[]} pools */
export async function setPartyPools(pools) {
  await game.settings?.set(MODULE_ID, PARTY_POOLS, pools);
}
