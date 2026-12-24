/**
 * What a new hero is built from: the points the rules give for each part of
 * the sheet beside what the hero's ranks come to. Pure functions over ratings
 * and the rules as the GM has them; a part the rules say nothing of is left out.
 */
import { int } from "../numbers.mjs";
import { textOf } from "../text.mjs";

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
  const said = rows.filter((r) => set(r.points)).map((r) => ({ from: int(Number.parseInt(textOf(r.players), 10)), points: int(r.points) })).sort((a, b) => a.from - b.from);
  return (said.findLast((r) => r.from <= players) ?? said[0])?.points ?? null;
}

/**
 * @typedef {object} Ranks what a hero's sheet comes to
 * @property {number[]} general each General ability's rating
 * @property {number[]} tracks Health's and Morale's
 * @property {{group: string, rating: number, granted?: boolean}[]} investigative each Investigative ability's printed group and rating, and whether the hero's Profession or Ancestry grants it
 * @property {boolean} [ancestry] whether the hero has an Ancestry in a Profession's place
 * @property {number[]} allies each Ally rank
 * @property {number[]} enemies each Enemy rank
 * @property {number} [spheres] Sorcerous Spheres written down
 * @property {number[]} [opens] the ranks of each ability that gives Sorcery
 * @property {number} [sight] the ranks that give a Sphere without Sorcery, under an optional rule
 * @property {number} [drives] best things in life written down
 * @property {number} [gear] iconic items
 * @property {number} [grit] the hero's own Grit, without what gear lends
 */

/**
 * The tally of a hero being built, a line a part.
 * @param {Ranks} ranks
 * @param {Record<string, any>} rules the rules values
 * @param {number|null} points the Investigative points for this many players
 * @param {Record<string, any>|undefined} tier the hero tier picked, a row of its table
 * @param {{players?: number, added?: {investigative: number, general: number}, printed?: number, given?: {ally?: number, enemy?: number}}} [game] added: the abilities the GM added to the game; printed: the Investigative ranks a ready-made hero came with, 0 for a hero built at the table; given: the Ally and Enemy ranks the GM assigned
 * @returns {{key: string, have: number, of: number, least: number, top: number, both: boolean}[]} least: what each track must have, 0 when they have it; top: what the highest General ability may have beside the next, 0 while it keeps to it; both: ranks in two abilities that rule each other out
 */
export function tally(ranks, rules, points, tier, { players = 0, added = { investigative: 0, general: 0 }, printed = 0, given: { ally = 0, enemy = 0 } = {} } = {}) {
  // so many abilities added to the game bring points for all of their kind
  const more = (/** @type {number} */ n, /** @type {unknown} */ each) => (int(rules.addedEvery) > 0 ? Math.floor(n / int(rules.addedEvery)) * int(each) : 0);
  // abilities of no more than one Profession earn a point more; so do those an origin grants, whichever Professions print them
  const bought = ranks.investigative.filter((a) => a.rating > 0 && a.group !== "Social");
  const keeps = bought.every((a) => a.granted) || (!ranks.ancestry && new Set(bought.map((a) => a.group)).size <= 1);
  const bonus = keeps ? int(rules.buildBonus) : 0;
  const min = int(tier?.trackMin ?? rules.buildTrackMin);
  // Ally ranks past the usual ones are bought with Investigative points
  const usual = set(rules.buildAllies) ? int(rules.buildAllies) + (players === 1 ? int(rules.buildSolo) : 0) + int(ally) : null;
  const lent = usual === null || points === null ? 0 : Math.max(0, sum(ranks.allies) - usual);
  const [first = 0, next = 0] = ranks.general.toSorted((a, b) => b - a);
  const spent = sum(ranks.general);
  const given = tier?.general ?? rules.buildGeneral;
  const general = set(given) ? given + more(added.general, rules.addedGeneral) : null;
  // the first ability bought has no next one yet: it is held to it once there is one, or nothing is left to buy it with
  const top = set(rules.buildTopTimes) && (next > 0 || (general !== null && spent >= general)) ? Math.max(1, int(rules.buildTopTimes) * next) : 0;
  const opens = (ranks.opens ?? []).filter((n) => n > 0);
  const lines = [
    { key: "investigative", have: sum(ranks.investigative.map((a) => a.rating)), of: printed ? printed + (players === 1 && set(rules.readySolo) ? int(rules.readySolo) : Math.max(0, int(rules.readyPlayers) - Math.max(1, players))) : points === null ? null : points + bonus - int(tier?.fewer) + int(tier?.more) - lent + more(added.investigative, rules.addedInvestigative) },
    { key: "general", have: spent, of: general, top: first > top ? top : 0 },
    { key: "tracks", have: sum(ranks.tracks), of: tier?.tracks ?? rules.buildTracks, least: ranks.tracks.some((n) => n < min) ? min : 0 },
    { key: "allies", have: sum(ranks.allies), of: usual === null ? null : usual + lent },
    { key: "enemies", have: sum(ranks.enemies), of: set(rules.buildEnemies) ? int(rules.buildEnemies) + int(tier?.enemies) + int(tier?.newEnemies) + int(enemy) : null },
    { key: "spheres", have: int(ranks.spheres), of: set(rules.buildSpheres) && (opens.length || int(ranks.sight) || int(ranks.spheres)) ? (sum(opens) + int(ranks.sight)) * int(rules.buildSpheres) : null, both: opens.length > 1 },
    { key: "drives", have: int(ranks.drives), of: rules.buildDrives },
    { key: "gear", have: int(ranks.gear), of: rules.buildGear },
    { key: "grit", have: int(ranks.grit), of: rules.buildGrit },
  ];
  return lines.filter((l) => set(l.of)).map((l) => ({ least: 0, top: 0, both: false, ...l, of: int(l.of) }));
}
