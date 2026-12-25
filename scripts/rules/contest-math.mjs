/**
 * A contest's turns: who tests next, who is out, when it ends. Two sides
 * test an ability against their own Difficulties, one after the other, until
 * one fails. Pure, so the unit tests check it without Foundry.
 */

/** @typedef {{id: string, name: string, uuid: string, side: "a"|"b", difficulty: number, extra: number, out: boolean, done: boolean, last: number|null, test?: string}} Row extra: this round's change */
/** @typedef {{kind: "contest", key: string, ability: string, round: number, rows: Row[], over: string[]|null}} Contest over: the winners' ids, once it ends */

/** The Difficulty a row tests against this round. */
export const against = (/** @type {Row} */ row) => row.difficulty + row.extra;

/**
 * Whose test is next.
 * @param {Contest} c
 * @returns {string|null}
 */
export const mayTest = (c) => (c.over ? null : (c.rows.find((r) => !r.out && !r.done)?.id ?? null));

/**
 * Closes a round once everyone still in it has tested, and the contest once a side has no one left.
 * @param {Contest} c
 * @returns {Contest}
 */
export function settle(c) {
  const left = c.rows.filter((r) => !r.out);
  if (new Set(left.map((r) => r.side)).size < 2) return { ...c, over: left.map((r) => r.id) };
  // the GM put someone back in: it goes on
  if (left.some((r) => !r.done)) return c.over ? { ...c, over: null } : c;
  return { ...c, over: null, round: c.round + 1, rows: c.rows.map((r) => ({ ...r, done: false, extra: 0 })) };
}

/**
 * A row's test: by how much it beat its Difficulty, below 0 a failure.
 * @param {Contest} c
 * @param {string} id
 * @param {number} by
 * @param {string} [test] its card, for a result raised later
 * @returns {Contest}
 */
export function tested(c, id, by, test = "") {
  if (mayTest(c) !== id) return c;
  return settle({ ...c, rows: c.rows.map((r) => (r.id === id ? { ...r, done: true, last: by, test, out: by < 0 } : r)) });
}

/**
 * A test that was made, raised once it had counted.
 * @param {Contest} c
 * @param {string} test
 * @param {number} n
 * @returns {Contest}
 */
export function raised(c, test, n) {
  if (!test || c.rows.every((r) => !(r.test === test && !r.out))) return c;
  return { ...c, rows: c.rows.map((r) => (r.test === test && !r.out ? { ...r, last: Number(r.last) + n } : r)) };
}

/**
 * Who goes first: whoever bolts, then the lowest rank, then foes (core p. 59); one with no rank listed before the ranked.
 * @template {{uuid: string, rank: number|null, foe: boolean}} T
 * @param {T[]} rows
 * @param {string} [bolts] the uuid of who acts first, whatever their rank
 * @returns {T[]}
 */
export const inOrder = (rows, bolts = "") => [...rows].sort((x, y) => Number(y.uuid === bolts) - Number(x.uuid === bolts) || (x.rank ?? -1) - (y.rank ?? -1) || Number(y.foe) - Number(x.foe));
