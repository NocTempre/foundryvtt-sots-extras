/**
 * The Difficulty quick reference: the level a Difficulty number names, from
 * the rows of the Difficulty table. Pure, so the unit tests check it.
 */

/**
 * The Difficulty table's levels, lowest first: each number with its name; a
 * row missing either is left out.
 * @param {{n?: unknown, name?: unknown}[]} rows
 * @returns {{n: number, name: string}[]}
 */
export function levelsOf(rows) {
  /** @type {{n: number, name: string}[]} */
  const out = [];
  for (const { n, name } of rows ?? []) if (typeof n === "number" && typeof name === "string" && name) out.push({ n, name });
  return out.sort((a, b) => a.n - b.n);
}

/**
 * The level a Difficulty falls in: the highest one it reaches.
 * @param {number} difficulty
 * @param {{n: number, name: string}[]} levels lowest first
 * @returns {string} empty below the lowest level
 */
export function levelOf(difficulty, levels) {
  let name = "";
  for (const level of levels) if (difficulty >= level.n) name = level.name;
  return name;
}
