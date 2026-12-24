/** What Spot Frailty's ranks ignore of Armor and of Grit. Pure, so the unit tests check it without Foundry. */

/**
 * @param {number} rank
 * @param {string} track the one picked with the first rank; Health where none is
 * @param {{each: number, both: number}} rules each: what a rank ignores; both: the rank from which it counts on both tracks, 0 for never
 * @returns {{health: number, morale: number}}
 */
export function ignores(rank, track, { each, both }) {
  const n = Math.max(0, rank) * Math.max(0, each);
  const all = both > 0 && rank >= both;
  return { health: all || track !== "morale" ? n : 0, morale: all || track === "morale" ? n : 0 };
}
