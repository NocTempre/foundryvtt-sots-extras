/**
 * A contest's turns: who tests next, who is out, when it ends. Two sides
 * test an ability against their own Difficulties, one after the other, until
 * one fails. Pure, so the unit tests check it without Foundry.
 */

/** @typedef {{id: string, name: string, uuid: string, side: "a"|"b", difficulty: number, extra: number, out: boolean, done: boolean, last: number|null, test?: string}} Row extra: this round's change */
/** @typedef {{kind: "contest", key: string, ability: string, round: number, rows: Row[], over: string[]|null, open?: boolean}} Contest over: the winners' ids, once it ends; open: the GM has the pen on, and nothing goes on or ends until it is off */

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
  if (c.open) return c;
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

/** The pen goes on, while it runs. */
export const opened = (/** @type {Contest} */ c) => (c.over || c.open ? c : { ...c, open: true });

/** Whether there is someone on each side to test, out of it or not. */
export const isTwoSided = (/** @type {Contest} */ c) => new Set(c.rows.map((r) => r.side)).size > 1;

/** The pen goes off: it goes on from how it stands, or ends by it. It stays on while a side has nobody, for that is no win. */
export const closed = (/** @type {Contest} */ c) => (c.open && isTwoSided(c) ? settle({ ...c, open: false }) : c);

/** Someone tests next, back in it if they were out: those before them have tested this round, and nobody after them has. */
export function upSet(/** @type {Contest} */ c, /** @type {string} */ id) {
  const at = c.rows.findIndex((r) => r.id === id);
  if (at === -1) return c;
  return { ...c, rows: c.rows.map((r, i) => ({ ...r, done: i < at, ...(i === at ? { out: false, last: null, test: "" } : {}) })) };
}

/** What someone's last test came to, null for none: below 0 it is a failure, which puts them out of it. */
export const lastSet = (/** @type {Contest} */ c, /** @type {string} */ id, /** @type {number|null} */ last) => ({ ...c, rows: c.rows.map((r) => (r.id === id ? { ...r, last, out: (last ?? 0) < 0 } : r)) });

/**
 * Someone comes in while it runs, behind those who go before them, and tests from the next round on.
 * @param {Contest} c
 * @param {Row} row
 * @param {(r: Row) => boolean} before whether one of them goes before the new one
 */
export function joined(c, row, before) {
  const at = c.rows.findLastIndex(before) + 1;
  return { ...c, rows: c.rows.toSpliced(at, 0, { ...row, done: true }) };
}

/**
 * Who goes first: whoever bolts, then the lowest rank, then foes (core p. 59); one with no rank listed before the ranked.
 * @template {{uuid: string, rank: number|null, foe: boolean}} T
 * @param {T[]} rows
 * @param {string} [bolts] the uuid of who acts first, whatever their rank
 * @returns {T[]}
 */
export const inOrder = (rows, bolts = "") => [...rows].sort((x, y) => Number(y.uuid === bolts) - Number(x.uuid === bolts) || (x.rank ?? -1) - (y.rank ?? -1) || Number(y.foe) - Number(x.foe));
