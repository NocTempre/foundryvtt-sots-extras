/**
 * The Difficulty quick reference: the level a Difficulty number names, from
 * the imported pairs of number and name. Pure, so the unit tests check it.
 */

/**
 * The rules values' levels, lowest first: each number with its name.
 * @param {Record<string, number|string>} values the rules values, numbers and names
 * @returns {{n: number, name: string}[]}
 */
export function levelsOf(values) {
  const out = [];
  for (let i = 1; i <= 6; i++) {
    const n = values[`level${i}`];
    const name = values[`level${i}Name`];
    if (typeof n === "number" && typeof name === "string" && name) out.push({ n, name });
  }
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
