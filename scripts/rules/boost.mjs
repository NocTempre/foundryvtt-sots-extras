/**
 * What a foe's General ability is boosted by for a scene (core p. 158): an
 * effect on the foe (effects.mjs) whose number is what is left of it. The GM
 * changes or ends it there; the chase and the foe's own
 * tests of that ability spend it.
 */
import { forOne } from "./effect-form.mjs";
import { changeEffect, effectsOn, kindOf, numberOf, putOn } from "./effects.mjs";
import { NOW } from "./effect-math.mjs";

const PATH = `${NOW}.boost.`;
const keyOf = (/** @type {any} */ effect) => String(effect.system.changes.find((/** @type {any} */ c) => c.key.startsWith(PATH))?.key.slice(PATH.length) ?? "");

/**
 * The boosts on a foe with something left in them.
 * @param {any} actor
 * @returns {{id: string, key: string, name: string, n: number}[]} key: the ability's
 */
export const boostsOn = (actor) => effectsOn(actor).map((e) => ({ id: String(e.id), key: keyOf(e), name: String(e.name).replace(/ [+]?\d+$/u, ""), n: numberOf(e) ?? 0 })).filter((b) => b.key && b.n > 0);

/** What is left of the boosts to one ability. */
export const boostOf = (/** @type {any} */ actor, /** @type {string} */ key) => boostsOn(actor).filter((b) => b.key === key).reduce((n, b) => n + b.n, 0);

/**
 * Sets what is left of the boost to an ability; 0 ends it.
 * @param {any} actor
 * @param {string} key
 * @param {number} n
 */
export async function setBoost(actor, key, n) {
  const on = boostsOn(actor).filter((b) => b.key === key);
  // one put on by hand may stand beside the module's: what goes comes off one after the other
  let less = on.reduce((sum, b) => sum + b.n, 0) - Math.max(0, n);
  if (on.length && less < 0) {
    await changeEffect(actor, on[0].id, on[0].n - less);
    return;
  }
  for (const b of on) {
    const off = Math.min(b.n, less);
    if (off > 0) await changeEffect(actor, b.id, b.n - off);
    less -= off;
  }
  if (on.length || n <= 0) return;
  const ready = kindOf("boost", n);
  const one = ready && forOne(ready, actor, { of: key });
  if (one) await putOn(actor, one);
}

/**
 * What a boost changed by, for an Undo.
 * @param {any} actor
 * @param {string} key
 * @param {{was: number, now: number}} n
 * @returns {import("./undo.mjs").Change}
 */
export const boostChange = (actor, key, { was, now }) => ({ uuid: String(actor.uuid), path: "", boost: key, was, now });
