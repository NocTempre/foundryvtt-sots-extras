/**
 * The hero's abilities as the sheet lays them out: the blank sheet's own
 * groups first, in print order, then any other group a hero's abilities name
 * (an Ancestry's, one the GM made up), each in the order the player sorted.
 * A printed group a player emptied still shows, so it can take an ability
 * back; a group of their own goes when its last ability does.
 */

/** @typedef {{id: string, category: string, sort: number}} Placed */

/**
 * @template {Placed} T
 * @param {T[]} abilities
 * @param {string[]} printed the sheet's own groups, in print order
 * @returns {{group: string, printed: boolean, rows: T[]}[]}
 */
export function groupAbilities(abilities, printed) {
  const named = [...printed];
  for (const a of abilities) if (a.category && !named.includes(a.category)) named.push(a.category);
  return named.map((group) => ({
    group,
    printed: printed.includes(group),
    rows: abilities.filter((a) => a.category === group).sort((a, b) => a.sort - b.sort),
  }));
}

/**
 * The sort value that puts a new ability last in its group.
 * @param {Placed[]} rows
 */
export const sortAfter = (rows) => rows.reduce((most, r) => Math.max(most, r.sort), 0) + 100;

/**
 * The sort values rows need before one is moved among them: items made in one
 * go may stand at the same place (0), where a move has nothing to go by.
 * @param {{id: string, sort: number}[]} shown in the order they are seen
 * @returns {{_id: string, sort: number}[]} none where each has a place of its own
 */
export const placesOf = (shown) => (new Set(shown.map((r) => r.sort)).size < shown.length ? shown.map((r, i) => ({ _id: r.id, sort: (i + 1) * 100 })) : []);
