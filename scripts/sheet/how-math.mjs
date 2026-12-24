/** How a result adds up, as sums: the values that went in are what the total is made from. Pure, so the unit tests check it without Foundry. */

/** @typedef {{text: string, n?: number, uuid?: string, foe?: boolean, gm?: boolean, spentBy?: string, key?: string}} Row gm: a reason only the GM is told; spentBy: the foe whose own points it is, told to who may see them; key: which value it is, for the board to offer others in its place; n: what it adds to the total, where it is part of the sum; uuid: the document that holds the value */

/** A number with its sign, as the rows show what was added or taken off. */
export const signed = (/** @type {number} */ n) => (n < 0 ? `−${-n}` : `+${n}`);

/**
 * What a list of values adds and what it takes off, apart.
 * @param {Row[]} rows
 * @returns {{up: number, down: number}} both as positive numbers
 */
export function split(rows) {
  let [up, down] = [0, 0];
  for (const { n = 0 } of rows) {
    if (n > 0) up += n;
    else down -= n;
  }
  return { up, down };
}

/**
 * The Difficulty the die meets: a bonus lowers it, never below 1, which a d6 always reaches.
 * @param {number} difficulty
 * @param {number} bonus less what raises it
 */
export const finalOf = (difficulty, bonus) => Math.max(Math.min(1, difficulty), difficulty - bonus);

/**
 * What the die itself has to show, with points added to it.
 * @param {number} final
 * @param {number} spend
 */
export const needs = (final, spend) => Math.max(1, final - spend);

/**
 * The sum in one line: where it starts, what the values add, what they take off.
 * @param {string|number} start
 * @param {Row[]} rows
 */
export function sumLine(start, rows) {
  const { up, down } = split(rows);
  return [start, ...(up ? [`+ ${up}`] : []), ...(down ? [`− ${down}`] : [])].join(" ");
}
