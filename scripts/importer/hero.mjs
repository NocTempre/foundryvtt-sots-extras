/**
 * What a register's `hero` entry (a filled character sheet) becomes: the hero
 * sheet's own fields, lists and ratings, from the values its layout's ops
 * read. Pure, so the unit tests check it without Foundry. A field the page
 * did not yield is reported, never defaulted.
 */
import { joined } from "./register.mjs";

/**
 * @typedef {object} HeroPlan
 * @property {Record<string, unknown>} update the actor's own fields, flat paths
 * @property {string} profession the Profession, as written
 * @property {Record<string, number>} ratings each ability's rating, by its sheet key
 * @property {{health?: number, morale?: number}} tracks Health and Morale as marked
 * @property {{text: string}[]} best What is Best in Life?
 * @property {{name: string, side: "for"|"against", rating: number}[]} allegiances each Allegiance line, and whether it is against the hero
 * @property {string[]} gear gear, one item each
 * @property {string[]} spheres Sorcerous Spheres
 * @property {{ability: string, name: string, modifier: number}[]} weapons each weapon's combat ability, name and damage modifier
 * @property {{health: boolean, morale: boolean}} affects which tracks the Sorcerous Spheres are marked to affect
 * @property {{name: string, rating: number}|null} [ancestry] the Ancestry's own ability, where the hero is not human
 * @property {{name: string, rating: number}|null} [sorcery] what gives their Sorcery, where the sheet prints another ability in Corruption's place
 * @property {string[]} misses the fields the page did not yield
 */

const STATS = ["hitThreshold", "armor", "moraleThreshold", "grit"];

/** A box's text on one line: a word the page broke with a hyphen is whole again. */
const flat = (/** @type {unknown} */ v) => joined([String(/** @type {string|number|null|undefined} */ (v) ?? "")]);
/** A list's entries, each on one line. */
const each = (/** @type {unknown} */ v) => [v].flat().map(flat).filter(Boolean);

/** Boxes that say none by standing empty: nothing to write, nothing missed. */
const MAY_BE_EMPTY = ["armor", "grit", "wealth", "lifestyle"];

/** What each box of the sheet writes. */
const BOXES = /** @type {Partial<Record<string, (plan: HeroPlan, value: unknown) => void>>} */ ({
  sorceryModifier: (plan, value) => { plan.weapons.push({ ability: "sorcery", name: "", modifier: Number(value) }); },
  swayModifier: (plan, value) => { plan.weapons.push({ ability: "sway", name: "", modifier: Number(value) }); },
  sorcerer: (plan, value) => { plan.sorcery = { name: flat(value), rating: 0 }; },
  name: (plan, value) => { plan.update.name = flat(value); },
  profession: (plan, value) => { plan.profession = flat(value); },
  adjectives: (plan, value) => { plan.update["flags.sots-extras.sheet.adjectives"] = flat(value); },
  lifestyle: (plan, value) => { plan.update["flags.sots-extras.sheet.lifestyle"] = flat(value); },
  wealth: (plan, value) => { plan.update["flags.sots-extras.sheet.wealth"] = Number(value); },
  spheresHealth: (plan, value) => { plan.affects.health = Boolean(value); },
  spheresMorale: (plan, value) => { plan.affects.morale = Boolean(value); },
  best: (plan, value) => { plan.best = each(value).map((text) => ({ text })); },
  health: (plan, value) => { plan.tracks.health = Number(value); },
  morale: (plan, value) => { plan.tracks.morale = Number(value); },
});

/**
 * Writes one box of the sheet; one no part of the hero knows is a miss.
 * @param {HeroPlan} plan
 * @param {string} field
 * @param {unknown} value
 */
function write(plan, field, value) {
  const box = Object.hasOwn(BOXES, field) ? BOXES[field] : null;
  if (box) box(plan, value);
  else if (STATS.includes(field)) plan.update[`system.stats.${field}`] = Number(value);
  else if (field.startsWith("ability.")) plan.ratings[field.slice("ability.".length)] = Number(value);
  else plan.misses.push(field);
}

/** The circles in Corruption's place are the other ability's, where the sheet prints one there. */
function swapSorcery(/** @type {HeroPlan} */ { sorcery, ratings }) {
  if (!sorcery) return;
  sorcery.rating = ratings.corruption;
  ratings.corruption = 0;
}

/**
 * @param {Record<string, string|number|boolean|string[]|null>} values what the ops read, by field
 * @returns {HeroPlan}
 */
export function heroPlan(values) {
  /** @type {HeroPlan} */
  const plan = { update: {}, profession: "", ratings: {}, tracks: {}, best: [], allegiances: [], gear: [], spheres: [], weapons: [], affects: { health: false, morale: false }, misses: [] };
  /** @type {Record<number, {name?: string, rating?: number, against?: boolean}>} */
  const rows = {};
  /** @type {Record<number, {name?: string, modifier?: number}>} */
  const arms = {};
  for (const [field, value] of Object.entries(values)) {
    const [, sort, digits, part] = /^(?<sort>[a-z]+)(?<digits>\d+)(?<part>\w*)$/u.exec(field) ?? [];
    const n = Number(digits);
    if (sort === "allegiance") {
      // an empty line on the sheet is no Allegiance, not a miss
      rows[n] ??= {};
      if (part === "Against") rows[n].against = Boolean(value);
      else if (part) rows[n].rating = Number(value ?? 0);
      else if (value !== null) rows[n].name = flat(value);
    } else if (field === "gear" || field === "spheres") plan[field] = each(value);
    else if (value === null) plan.misses.push(...(MAY_BE_EMPTY.includes(field) ? [] : [field]));
    else if (sort === "weapon") Object.assign((arms[n] ??= {}), part ? { modifier: Number(value) } : { name: flat(value) });
    else write(plan, field, value);
  }
  for (const n of Object.keys(rows).map(Number).sort((a, b) => a - b)) {
    const { name, rating = 0, against } = rows[n];
    if (name) plan.allegiances.push({ name, side: against ? "against" : "for", rating });
  }
  swapSorcery(plan);
  // a weapon in the gear is a Warfare weapon of that name
  plan.weapons.unshift(...Object.values(arms).flatMap(({ name, modifier }) => (name && modifier !== undefined ? [{ ability: "warfare", name, modifier }] : [])));
  return plan;
}

/** @typedef {import("./register.mjs").Op} Op */
/**
 * @typedef {object} HeroRow
 * @property {string} [key] neutral, one of a kind in its source
 * @property {Record<string, Op>} fields name, profession, adjectives, and each track's numbers
 * @property {Record<string, Op>} [ratings] each ability's rating, by its sheet key
 * @property {{name: Op, n: Op}} [ancestry] the ranks it has in an Ancestry's own ability
 * @property {{side: "for"|"against", name: Op, n: Op}[]} [allegiances] each Allegiance, its side and rank
 * @property {Op[]} [best] What is Best in Life?
 * @property {Op[]} [gear] each item
 * @property {Op[]} [spheres] each Sorcerous Sphere
 * @property {("health"|"morale")[]} [affects] which tracks its Sorcery harms
 * @property {{ability: string, name?: Op, modifier: Op}[]} [weapons] each Damage Modifier, and what it is with
 */

/**
 * A hero printed as lines of text, not as a filled sheet: each thing on it
 * has a place of its own, so nothing is split or looked for here.
 * @param {HeroRow} row
 * @param {(op: Op) => any} read what an op gives
 * @returns {HeroPlan}
 */
export function heroAt(row, read) {
  /** @type {string[]} */
  const misses = [];
  const get = (/** @type {Op} */ op, /** @type {string} */ field) => {
    const got = read(op);
    if (got === null && !misses.includes(field)) misses.push(field);
    return got;
  };
  const words = (/** @type {Op[]|undefined} */ ops, /** @type {string} */ field) => (ops ?? []).map((op) => flat(get(op, field))).filter(Boolean);
  const { name, profession, adjectives, health, morale, ...stats } = /** @type {Partial<Record<string, Op>>} */ (row.fields);
  /** @type {HeroPlan["tracks"]} */
  const tracks = {};
  for (const [track, op] of /** @type {const} */ ([["health", health], ["morale", morale]])) {
    const n = op ? get(op, track) : null;
    if (n !== null) tracks[track] = Number(n);
  }
  /** @type {Record<string, unknown>} */
  const update = {};
  if (name) update.name = flat(get(name, "name"));
  if (adjectives) update["flags.sots-extras.sheet.adjectives"] = flat(get(adjectives, "adjectives"));
  for (const [stat, op] of Object.entries(stats)) {
    const n = op ? get(op, stat) : null;
    if (n !== null) update[`system.stats.${stat}`] = Number(n);
  }
  return {
    update,
    profession: profession ? flat(get(profession, "profession")) : "",
    ratings: Object.fromEntries(Object.entries(row.ratings ?? {}).map(([key, op]) => [key, Number(get(op, `ability.${key}`) ?? 0)])),
    tracks,
    best: words(row.best, "best").map((text) => ({ text })),
    allegiances: (row.allegiances ?? []).map((a) => ({ name: flat(get(a.name, "allegiances")), side: a.side, rating: Number(get(a.n, "allegiances") ?? 0) })),
    gear: words(row.gear, "gear"),
    spheres: words(row.spheres, "spheres"),
    weapons: (row.weapons ?? []).map((w) => ({ ability: w.ability, name: w.name ? flat(get(w.name, "weapons")) : "", modifier: Number(get(w.modifier, "weapons") ?? 0) })),
    affects: { health: Boolean(row.affects?.includes("health")), morale: Boolean(row.affects?.includes("morale")) },
    ancestry: row.ancestry ? { name: flat(get(row.ancestry.name, "ancestry")), rating: Number(get(row.ancestry.n, "ancestry") ?? 0) } : null,
    misses,
  };
}

/** Where a plan keeps a field that is not an ability's rating or a track. */
const ADJECTIVES = "flags.sots-extras.sheet.adjectives";

/**
 * A hero's single values, for the GM to check and type over: by the names a
 * filled sheet's fields have.
 * @param {HeroPlan} plan
 * @returns {Record<string, unknown>}
 */
export const heroValues = (plan) => ({
  name: plan.update.name,
  profession: plan.profession,
  ...(ADJECTIVES in plan.update ? { adjectives: plan.update[ADJECTIVES] } : {}),
  ...Object.fromEntries(STATS.filter((stat) => `system.stats.${stat}` in plan.update).map((stat) => [stat, plan.update[`system.stats.${stat}`]])),
  ...plan.tracks,
  ...Object.fromEntries(Object.entries(plan.ratings).map(([key, n]) => [`ability.${key}`, n])),
});

/**
 * A hero with the GM's words over the source's.
 * @param {HeroPlan} plan
 * @param {Record<string, any>} typed by the names `heroValues` gives
 * @returns {HeroPlan}
 */
export function typedHero(plan, typed) {
  const out = { ...plan, update: { ...plan.update }, tracks: { ...plan.tracks }, ratings: { ...plan.ratings }, misses: plan.misses.filter((field) => !(field in typed)) };
  for (const [field, value] of Object.entries(typed)) {
    const pathOf = () => {
      if (field === "name") return field;
      return field === "adjectives" ? ADJECTIVES : `system.stats.${field}`;
    };
    if (field === "profession") out.profession = String(value);
    else if (field === "health" || field === "morale") out.tracks[field] = Number(value);
    else if (field.startsWith("ability.")) out.ratings[field.slice("ability.".length)] = Number(value);
    else out.update[pathOf()] = value;
  }
  return out;
}
