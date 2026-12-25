/**
 * Which abilities a click is rolling now: another click on one waits for its roll.
 */

/** @type {Set<string>} the abilities a click is rolling now, by uuid */
const rolling = new Set();

/** Whether a click on this ability is still being rolled: another waits for a new click. */
export const isRolling = (/** @type {any} */ item) => rolling.has(item.uuid);

/**
 * Rolls an ability, and marks it as rolling until that is done.
 * @template T
 * @param {any} item
 * @param {() => Promise<T>} roll
 */
export async function whileRolling(item, roll) {
  rolling.add(item.uuid);
  try {
    return await roll();
  } finally {
    rolling.delete(item.uuid);
  }
}
