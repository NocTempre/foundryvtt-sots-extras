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
  return (said.findLast((r) => r.from <= players) ?? said.at(0))?.points ?? null;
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
 * @property {Gives[]} [opens] each ability that gives Sorcery
 * @property {number} [sight] the ranks that give a Sphere without Sorcery, under an optional rule
 * @property {number} [drives] best things in life written down
 * @property {number} [gear] iconic items
 * @property {number} [grit] the hero's own Grit, without what gear lends
 */

/**
 * @typedef {object} Game what the game adds to what the rules give
 * @property {number} [players] how many play
 * @property {{investigative: number, general: number}} [added] the abilities the GM added to the game
 * @property {number} [printed] the Investigative ranks a ready-made hero came with, 0 for a hero built at the table
 * @property {{ally?: number, enemy?: number}} [given] the Ally and Enemy ranks the GM assigned
 */

/** @typedef {Record<string, any>|undefined} Tier the hero tier picked, a row of its table */

/** The points that so many abilities added to the game bring for all of their kind. */
const moreFor = (/** @type {Record<string, any>} */ rules, /** @type {number} */ n, /** @type {unknown} */ each) => (int(rules.addedEvery) > 0 ? Math.floor(n / int(rules.addedEvery)) * int(each) : 0);

/**
 * The point more for abilities of no more than one Profession; those an origin grants earn it too, whichever Professions print them.
 * @param {Ranks} ranks
 * @param {Record<string, any>} rules
 */
export function bonusFor(ranks, rules) {
  const bought = ranks.investigative.filter((a) => a.rating > 0 && a.group !== "Social");
  const keeps = bought.every((a) => a.granted) || (!ranks.ancestry && new Set(bought.map((a) => a.group)).size <= 1);
  return keeps ? int(rules.buildBonus) : 0;
}

/**
 * The Investigative points there are to spend.
 * @param {Ranks} ranks
 * @param {Record<string, any>} rules
 * @param {number|null} points
 * @param {Tier} tier
 * @param {{players: number, printed: number, added: number, lent: number}} game lent: those spent on Allies
 */
function investigativeFor(ranks, rules, points, tier, { players, printed, added, lent }) {
  if (printed) return printed + (players === 1 && set(rules.readySolo) ? int(rules.readySolo) : Math.max(0, int(rules.readyPlayers) - Math.max(1, players)));
  return points === null ? null : points + bonusFor(ranks, rules) - int(tier?.fewer) + int(tier?.more) - lent + moreFor(rules, added, rules.addedInvestigative);
}

/**
 * The line of the General abilities: the highest may have only so many times the next.
 * @param {number[]} ratings
 * @param {Record<string, any>} rules
 * @param {number|null} general the points there are
 */
function generalLine(ratings, rules, general) {
  const [first = 0, next = 0] = ratings.toSorted((a, b) => b - a);
  const spent = sum(ratings);
  // the first ability bought has no next one yet: it is held to it once there is one, or nothing is left to buy it with
  const held = set(rules.buildTopTimes) && (next > 0 || (general !== null && spent >= general));
  const top = held ? Math.max(1, int(rules.buildTopTimes) * next) : 0;
  return { key: "general", have: spent, of: general, top: first > top ? top : 0 };
}

/**
 * An ability that gives Sorcery, by its own ranks and by what the GM has it do (its role): whether its pool is the hero's Corruption, and whether each point spent wears a track down, a price of its own.
 * @typedef {{rank: number, corruption: boolean, wracks: boolean}} Gives
 */

/**
 * Whether a hero has ranks in Corruption and in an ability that takes its
 * place, which the book rules out (core p. 222). One with a price of its own
 * takes no place: an online article's Profession has it beside Corruption.
 * @param {Gives[]} opens
 */
export function ruledOut(opens) {
  const held = opens.filter((x) => x.rank > 0);
  return held.some((x) => x.corruption) && held.some((x) => !x.corruption && !x.wracks);
}

/**
 * The line of the Sorcerous Spheres, for a hero who has any or an ability that gives them.
 * @param {Ranks} ranks
 * @param {Record<string, any>} rules
 */
function spheresLine(ranks, rules) {
  const opens = (ranks.opens ?? []).filter((x) => x.rank > 0);
  const [have, sight] = [int(ranks.spheres), int(ranks.sight)];
  const some = opens.length > 0 || sight > 0 || have > 0;
  return { key: "spheres", have, of: set(rules.buildSpheres) && some ? (sum(opens.map((x) => x.rank)) + sight) * int(rules.buildSpheres) : null, both: ruledOut(opens) };
}

/** The Ally ranks a hero has without buying more, those the GM assigned with them. */
const alliesFor = (/** @type {Record<string, any>} */ rules, /** @type {number} */ players, /** @type {number|undefined} */ assigned) => (set(rules.buildAllies) ? int(rules.buildAllies) + (players === 1 ? int(rules.buildSolo) : 0) + int(assigned) : null);

/** The Enemy ranks a hero has, those the GM assigned with them. */
const enemiesFor = (/** @type {Record<string, any>} */ rules, /** @type {Tier} */ tier, /** @type {number|undefined} */ assigned) => (set(rules.buildEnemies) ? int(rules.buildEnemies) + int(tier?.enemies) + int(tier?.newEnemies) + int(assigned) : null);

/**
 * The tally of a hero being built, a line a part.
 * @param {Ranks} ranks
 * @param {Record<string, any>} rules the rules values
 * @param {number|null} points the Investigative points for this many players
 * @param {Tier} tier
 * @param {Game} [game]
 * @returns {{key: string, have: number, of: number, least: number, top: number, both: boolean}[]} least: what each track must have, 0 when they have it; top: what the highest General ability may have beside the next, 0 while it keeps to it; both: ranks in Corruption and in what takes its place
 */
export function tally(ranks, rules, points, tier, { players = 0, added = { investigative: 0, general: 0 }, printed = 0, given = {} } = {}) {
  const min = int(tier?.trackMin ?? rules.buildTrackMin);
  // Ally ranks past the usual ones are bought with Investigative points
  const usual = alliesFor(rules, players, given.ally);
  const lent = usual === null || points === null ? 0 : Math.max(0, sum(ranks.allies) - usual);
  const general = tier?.general ?? rules.buildGeneral;
  const lines = [
    { key: "investigative", have: sum(ranks.investigative.map((a) => a.rating)), of: investigativeFor(ranks, rules, points, tier, { players, printed, added: added.investigative, lent }) },
    generalLine(ranks.general, rules, set(general) ? general + moreFor(rules, added.general, rules.addedGeneral) : null),
    { key: "tracks", have: sum(ranks.tracks), of: tier?.tracks ?? rules.buildTracks, least: ranks.tracks.some((n) => n < min) ? min : 0 },
    { key: "allies", have: sum(ranks.allies), of: usual === null ? null : usual + lent },
    { key: "enemies", have: sum(ranks.enemies), of: enemiesFor(rules, tier, given.enemy) },
    spheresLine(ranks, rules),
    { key: "drives", have: int(ranks.drives), of: rules.buildDrives },
    { key: "gear", have: int(ranks.gear), of: rules.buildGear },
    { key: "grit", have: int(ranks.grit), of: rules.buildGrit },
  ];
  return lines.filter((l) => set(l.of)).map((l) => ({ least: 0, top: 0, both: false, ...l, of: int(l.of) }));
}
