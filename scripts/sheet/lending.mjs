/**
 * Points the system would refuse to spend: Wealth's or a sanctum's, and those a
 * hero strains Health or Morale for below 0 (core pp. 77 and 81). The system is
 * handed a copy of the ability that holds enough, and what it writes to the pool
 * is put right on its way out, so the pool changes once, by what is its own.
 * Where none of it is, the pool stays as it is. Foundry leaves a change to what
 * stands there already out, and the system takes that for a change something
 * stopped, so the ability carries a mark until the points are spent.
 */
import { afterPaying } from "./lending-math.mjs";
import { MODULE_ID } from "./pack.mjs";
import { removal } from "./writes.mjs";

/** @typedef {{holds: number, lent: number, back: boolean, marked: boolean}} Loan holds: the pool of the copy; back: whether the system put the points back; marked: whether the ability carries the mark */

const MARK = `flags.${MODULE_ID}.lent`;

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
  const loan = { holds, lent, back: false, marked: false };
  loans.set(item.uuid, loan);
  try {
    return (await run(item.clone({ "system.pool": holds }, { keepId: true }))) !== false && !loan.back;
  } finally {
    loans.delete(item.uuid);
    if (loan.marked) await item.update({ [MARK]: removal() });
  }
}

/** Before every other hook of the module that reads a pool on its way out. */
export function registerLending() {
  Hooks.on("preUpdateItem", (/** @type {any} */ item, /** @type {any} */ changes) => {
    const loan = loans.get(item.uuid);
    const to = changes?.system?.pool;
    if (!loan || typeof to !== "number") return;
    loan.back = to > loan.holds;
    const pool = Number(item.system.pool) || 0;
    const strains = Boolean(item.system.linkToResource);
    const left = afterPaying(pool, to - loan.holds, { lent: loan.lent, strains });
    changes.system.pool = left;
    // a track at its own Min stays there too (band-watch.mjs)
    const isSame = left === pool || (strains && left < pool && pool <= (Number(item.system.min) || 0));
    if (!isSame || loan.back) return;
    loan.marked = true;
    // a new one each time, in case a seat that went away left its own behind
    foundry.utils.setProperty(changes, MARK, foundry.utils.randomID());
  });
}
