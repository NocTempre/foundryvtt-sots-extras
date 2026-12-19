/**
 * A contest's turns: who tests next, who is out, when it ends. Two sides
 * test an ability against their own Difficulties, and a failure is out of it.
 * - A contest of two: one after the other, until one fails.
 * - A chase: round by round, until a side has no one left in it.
 * - A race: so many rounds, and what each beats its Difficulty by adds up.
 * Pure, so the unit tests check it without Foundry.
 */

/** @typedef {"contest"|"chase"|"race"} Kind */
/** @typedef {{id: string, name: string, uuid: string, side: "a"|"b", difficulty: number, extra: number, acts: boolean, out: boolean, done: boolean, lead: number, last: number|null}} Row side: "a" acts first, as the one who runs; extra: this round's change; acts: something else was done this round */
/** @typedef {{kind: Kind, key: string, ability: string, rounds: number, round: number, rows: Row[], over: string[]|null}} Contest over: the winners' ids, once it ends */

/**
 * The Difficulty a row tests against this round.
 * @param {Row} row
 * @param {number} perAct what something else done this round adds
 */
export const against = (row, perAct) => row.difficulty + row.extra + (row.acts ? perAct : 0);

/**
 * The winners, or null while it goes on.
 * @param {Contest} c
 * @param {boolean} [rounded] a round has just ended
 * @returns {string[]|null}
 */
export function winners(c, rounded = false) {
  const left = c.rows.filter((r) => !r.out);
  if (c.kind === "race") {
    if (left.length > 1 && !(rounded && c.round >= c.rounds)) return null;
    const most = Math.max(...left.map((r) => r.lead));
    return left.filter((r) => r.lead === most).map((r) => r.id);
  }
  return new Set(left.map((r) => r.side)).size < 2 ? left.map((r) => r.id) : null;
}

/**
 * Whose test is next: in a contest of two only theirs counts.
 * @param {Contest} c
 * @returns {string[]} the ids that may test now
 */
export function mayTest(c) {
  if (c.over) return [];
  const waiting = c.rows.filter((r) => !r.out && !r.done);
  return (c.kind === "contest" ? waiting.slice(0, 1) : waiting).map((r) => r.id);
}

/**
 * Closes a round once everyone still in it has tested.
 * @param {Contest} c
 * @returns {Contest}
 */
export function settle(c) {
  const ended = winners(c);
  if (ended) return { ...c, over: ended };
  // the GM put someone back in: it goes on
  if (c.rows.some((r) => !r.out && !r.done)) return c.over ? { ...c, over: null } : c;
  const last = winners(c, true);
  if (last) return { ...c, over: last };
  return { ...c, over: null, round: c.round + 1, rows: c.rows.map((r) => ({ ...r, done: false, acts: false, extra: 0 })) };
}

/**
 * A row's test: by how much it beat its Difficulty, below 0 a failure.
 * @param {Contest} c
 * @param {string} id
 * @param {number} by
 * @returns {Contest}
 */
export function tested(c, id, by) {
  if (!mayTest(c).includes(id)) return c;
  return settle({ ...c, rows: c.rows.map((r) => (r.id === id ? { ...r, done: true, last: by, out: by < 0, lead: r.lead + Math.max(0, by) } : r)) });
}

/**
 * Who goes first: the side that runs, then the lowest rank, then foes.
 * @template {{side: "a"|"b", rank: number, foe: boolean}} T
 * @param {T[]} rows
 * @param {Kind} kind
 * @returns {T[]}
 */
export const inOrder = (rows, kind) => [...rows].sort((x, y) => (kind === "chase" ? x.side.localeCompare(y.side) : 0) || x.rank - y.rank || Number(y.foe) - Number(x.foe));
