/**
 * A hero's found clues as the sheet lists them: grouped by the scene each
 * was found in, scenes in order, clues without a scene last. Pure, so the unit
 * tests check it without Foundry.
 */

/**
 * @template {{scene: number|null, name: string}} T
 * @param {T[]} clues
 * @returns {{scene: number|null, clues: T[]}[]}
 */
export function byScene(clues) {
  /** @type {Map<number|null, T[]>} */
  const groups = new Map();
  for (const c of clues) {
    const n = Number.isInteger(c.scene) && /** @type {number} */ (c.scene) > 0 ? c.scene : null;
    groups.set(n, [...(groups.get(n) ?? []), c]);
  }
  return [...groups.entries()]
    .sort(([a], [b]) => (a ?? Infinity) - (b ?? Infinity))
    .map(([scene, list]) => ({ scene, clues: list.toSorted((x, y) => x.name.localeCompare(y.name)) }));
}
