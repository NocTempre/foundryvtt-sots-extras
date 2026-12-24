/**
 * A foe's own special pool, which its special abilities are paid from: the
 * first of its pools that stands for no ability. The GM names it, or an import
 * does; nothing here reads the name.
 */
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
 * Takes points out of it, never more than are there.
 * @param {any} actor one this user owns
 * @param {number} n
 * @returns {Promise<{spent: number, changes: import("./undo.mjs").Change[]}>} changes: for the Undo of the line that says so
 */
export async function spendMalus(actor, n) {
  let out = { spent: 0, changes: /** @type {import("./undo.mjs").Change[]} */ ([]) };
  await inTurn(actor, async () => {
    const pool = malusOf(actor);
    const spent = Math.min(pool?.value ?? 0, Math.max(0, Math.trunc(n) || 0));
    if (!pool || !spent) return;
    await actor.update({ [PATH]: update("pools", poolsOf(actor), pool.id, { value: pool.value - spent }) });
    out = { spent, changes: [rowChange(actor, PATH, pool.id, "value", { was: pool.value, now: pool.value - spent })] };
  });
  return out;
}
