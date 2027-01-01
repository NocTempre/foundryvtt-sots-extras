/**
 * Points the system would refuse to spend: Wealth's or a sanctum's, and those a
 * hero strains Health or Morale for below 0 (core pp. 77 and 81). The system is
 * handed a copy of the ability that holds enough, and what it writes to the pool
 * is put right on its way out, so the pool changes once, by what is its own.
 */
import { afterPaying } from "./lending-math.mjs";

/** @typedef {{holds: number, lent: number, back: boolean}} Loan holds: the pool of the copy; back: whether the system put the points back */

/** @type {Map<string, Loan>} what each ability, by uuid, is lent while the system spends */
const loans = new Map();

/**
 * Lets the system spend points the ability does not have, or not all of.
 * @param {any} item
 * @param {{spend: number, lent?: number}} points lent: how many of them something else pays
 * @param {(as: any) => Promise<unknown>} run spends them, from the ability it is given
 * @returns {Promise<boolean>} whether they were spent, as far as the system says
 */
export async function lending(item, { spend, lent = 0 }, run) {
  const pool = Number(item.system.pool) || 0;
  // looked at last of all: the pool may have changed since the window was read
  if (!lent && spend <= Math.max(0, pool)) return (await run(item)) !== false;
  // more than the pool holds, so what the system writes is never what stands there already
  const holds = spend + Math.abs(pool) + 1;
  /** @type {Loan} */
  const loan = { holds, lent, back: false };
  loans.set(item.uuid, loan);
  try {
    return (await run(item.clone({ "system.pool": holds }, { keepId: true }))) !== false && !loan.back;
  } finally {
    loans.delete(item.uuid);
  }
}

/** Before every other hook of the module that reads a pool on its way out. */
export function registerLending() {
  Hooks.on("preUpdateItem", (/** @type {any} */ item, /** @type {any} */ changes) => {
    const loan = loans.get(item.uuid);
    const to = changes?.system?.pool;
    if (!loan || typeof to !== "number") return;
    loan.back = to > loan.holds;
    changes.system.pool = afterPaying(Number(item.system.pool) || 0, to - loan.holds, { lent: loan.lent, strains: Boolean(item.system.linkToResource) });
  });
}
