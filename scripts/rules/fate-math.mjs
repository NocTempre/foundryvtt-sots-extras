/** The sums behind moving ranks between abilities and a ghost's ranks in a body. */
import { whole } from "../numbers.mjs";

/** @typedef {{id: string, kind: string, name: string, rating: number}} Ranked an ability a hero has ranks in, and the kind its points stay in */
/** @typedef {{from: string, to: string, points: unknown, forced?: boolean}} Move forced: the GM moves them between two kinds, by hand */

/**
 * What each ability comes to once ranks have moved.
 * @param {Ranked[]} abilities
 * @param {Move[]} moves a line with an ability or its points missing counts for nothing
 * @returns {{changed: {id: string, by: number}[], short: string}} short: an ability asked for more than it has
 */
export function movedRanks(abilities, moves) {
  /** @type {Map<string, number>} */
  const by = new Map();
  for (const { from, to, points, forced } of moves) {
    const [a, b] = [from, to].map((id) => abilities.find((x) => x.id === id));
    const n = whole(points);
    if (!a || !b || a === b || (a.kind !== b.kind && !forced) || !n) continue;
    by.set(a.id, (by.get(a.id) ?? 0) - n);
    by.set(b.id, (by.get(b.id) ?? 0) + n);
  }
  return {
    changed: [...by].filter(([, n]) => n).map(([id, n]) => ({ id, by: n })),
    short: abilities.find((x) => x.rating + (by.get(x.id) ?? 0) < 0)?.name ?? "",
  };
}

/**
 * A ghost's ranks in one ability: what is left of its own, and the body's.
 * @param {{life: number, given: unknown, body: unknown, pool: number}} ranks life: the rank it died with; given: ranks given up for good; pool: what is left to spend
 */
export function hostRank({ life, given, body, pool }) {
  const own = Math.max(0, life - whole(given));
  return { rating: own + whole(body), pool: Math.min(pool, own) + whole(body) };
}
