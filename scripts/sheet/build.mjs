/**
 * What a new hero is built from: the points the rules give for each part of
 * the sheet beside what the hero's ranks come to. Pure functions over ratings
 * and the rules as the GM has them; a part the rules say nothing of is left out.
 */

const int = (/** @type {unknown} */ v) => Math.trunc(Number(v) || 0);
const sum = (/** @type {number[]} */ list) => list.reduce((a, b) => a + b, 0);
const set = (/** @type {unknown} */ v) => typeof v === "number" && Number.isFinite(v);

/**
 * The Investigative points a table of so many players gives: the row for that
 * count, else the nearest one below it, else the first.
 * @param {{players?: unknown, points?: unknown}[]} rows
 * @param {number} players
 * @returns {number|null}
 */
export function pointsFor(rows, players) {
  const said = rows.filter((r) => set(r.points)).map((r) => ({ from: int(Number.parseInt(String(r.players ?? ""), 10)), points: int(r.points) })).sort((a, b) => a.from - b.from);
  return (said.findLast((r) => r.from <= players) ?? said[0])?.points ?? null;
}

/**
 * @typedef {object} Ranks what a hero's sheet comes to
 * @property {number[]} general each General ability's rating
 * @property {number[]} tracks Health's and Morale's
 * @property {{group: string, rating: number}[]} investigative each Investigative ability's printed group and rating
 * @property {number[]} allies each Ally rank
 * @property {number[]} enemies each Enemy rank
 */

/**
 * The tally of a hero being built, a line a part.
 * @param {Ranks} ranks
 * @param {Record<string, any>} rules the rules values
 * @param {number|null} points the Investigative points for this many players
 * @param {Record<string, any>|undefined} tier the hero tier picked, a row of its table
 * @returns {{key: string, have: number, of: number, least: number}[]} least: what each track must have, 0 when they have it
 */
export function tally(ranks, rules, points, tier) {
  // one Profession's abilities and no other's earn a point more
  const professions = new Set(ranks.investigative.filter((a) => a.rating > 0 && a.group !== "Social").map((a) => a.group));
  const bonus = professions.size === 1 ? int(rules.buildBonus) : 0;
  const min = int(tier?.trackMin ?? rules.buildTrackMin);
  const lines = [
    { key: "investigative", have: sum(ranks.investigative.map((a) => a.rating)), of: points === null ? null : points + bonus - int(tier?.fewer) + int(tier?.more) },
    { key: "general", have: sum(ranks.general), of: tier?.general ?? rules.buildGeneral },
    { key: "tracks", have: sum(ranks.tracks), of: tier?.tracks ?? rules.buildTracks, least: ranks.tracks.some((n) => n < min) ? min : 0 },
    { key: "allies", have: sum(ranks.allies), of: rules.buildAllies },
    // how many Enemies a tier has is the GM's to say
    { key: "enemies", have: sum(ranks.enemies), of: tier ? null : rules.buildEnemies },
  ];
  return lines.filter((l) => set(l.of)).map((l) => ({ least: 0, ...l, of: int(l.of) }));
}
