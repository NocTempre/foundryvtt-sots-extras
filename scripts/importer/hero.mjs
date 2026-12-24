/**
 * What a register's `hero` entry (a filled character sheet) becomes: the hero
 * sheet's own fields, lists and ratings, from the values its layout's ops
 * read. Pure, so the unit tests check it without Foundry. A field the page
 * did not yield is reported, never defaulted.
 */

/**
 * @typedef {object} HeroPlan
 * @property {Record<string, unknown>} update the actor's own fields, flat paths
 * @property {string} profession the Profession, as written
 * @property {Record<string, number>} ratings each ability's rating, by its sheet key
 * @property {{health?: number, morale?: number}} tracks Health and Morale as marked
 * @property {{text: string}[]} best What is Best in Life?, one entry a line
 * @property {{name: string, side: "for"|"against", rating: number}[]} allegiances each Allegiance line, its side from the Ally or Enemy it starts with
 * @property {string[]} gear gear, one item each between semicolons
 * @property {string[]} spheres Sorcerous Spheres, one a line
 * @property {{ability: string, name: string, modifier: number}[]} weapons each weapon's combat ability, name and damage modifier
 * @property {{health: boolean, morale: boolean}} affects which tracks the Sorcerous Spheres are marked to affect
 * @property {{name: string, rating: number}|null} [ancestry] the Ancestry's own ability, where the hero is not human
 * @property {string[]} misses the fields the page did not yield
 */

const STATS = ["hitThreshold", "armor", "moraleThreshold", "grit"];

/** A box's text on one line: a word the page broke with a hyphen is whole again. */
const flat = (/** @type {unknown} */ v) => String(v ?? "").replace(/-\s*\n\s*/g, "-").replace(/\s*\n\s*/g, " ");
/** Lines of a box's text, as the page wrapped them. */
const lines = (/** @type {unknown} */ v) => String(v ?? "").split("\n").map((s) => s.trim()).filter(Boolean);
/**
 * A box's text as one run of words, split where the writer put a semicolon,
 * except inside brackets: "(old; Damage +1)" stays with its item.
 * @param {unknown} v
 */
const items = (v) => {
  const out = [""];
  let depth = 0;
  for (const ch of flat(v)) {
    if (ch === "(") depth++;
    if (ch === ")") depth = Math.max(0, depth - 1);
    if (ch === ";" && !depth) out.push("");
    else out[out.length - 1] += ch;
  }
  return out.map((s) => s.trim()).filter(Boolean);
};
/**
 * What is Best in Life?, one entry a printed bullet: a line that starts in
 * lower case carries on the entry above it.
 * @param {unknown} v
 */
const bullets = (v) =>
  lines(v).reduce((/** @type {string[]} */ out, line) => {
    if (out.length && /^[a-z]/.test(line)) out[out.length - 1] += ` ${line}`;
    else out.push(line);
    return out;
  }, []);
/**
 * Sorcerous Spheres, one a line, without the box's own labels ("Spheres:")
 * or the Damage Modifier written beside them.
 * @param {unknown} v
 */
const spheres = (v) => lines(v).filter((line) => !/:$/.test(line) && !/modifier/i.test(line));

/**
 * The hero's weapons as the sheet prints them: a gear item with its Damage
 * ("a stick (old; Damage +1)") is a Warfare weapon of that name, and the
 * Damage Modifier beside the Spheres is the hero's Sorcery's.
 * @param {string[]} gear
 * @param {unknown} sorcery the Spheres box
 * @returns {{ability: string, name: string, modifier: number}[]}
 */
function weapons(gear, sorcery) {
  const out = gear.flatMap((g) => {
    const m = /\bDamage\s*(?:Modifier\s*)?([+-]?\d+)/i.exec(g);
    return m ? [{ ability: "warfare", name: g.replace(/\s*\(.*$/, "").trim(), modifier: Number(m[1]) }] : [];
  });
  const spell = /Damage Modifier\s*([+-]?\d+)/i.exec(String(sorcery ?? ""));
  if (spell) out.push({ ability: "sorcery", name: "", modifier: Number(spell[1]) });
  return out;
}

/**
 * @param {Record<string, string|number|boolean|null>} values what the ops read, by layout field
 * @returns {HeroPlan}
 */
export function heroPlan(values) {
  /** @type {HeroPlan} */
  const plan = { update: {}, profession: "", ratings: {}, tracks: {}, best: [], allegiances: [], gear: [], spheres: [], weapons: [], affects: { health: false, morale: false }, misses: [] };
  /** @type {Record<number, {name?: string, rating?: number}>} */
  const rows = {};
  /** @type {unknown} */
  let sorcery = null;
  for (const [field, value] of Object.entries(values)) {
    const row = field.match(/^allegiance(\d+)(Rating)?$/);
    if (row) {
      // an empty line on the sheet is no Allegiance, not a miss
      rows[Number(row[1])] ??= {};
      if (row[2]) rows[Number(row[1])].rating = Number(value ?? 0);
      else if (value !== null) rows[Number(row[1])].name = flat(value);
      continue;
    }
    if (field === "gear" || field === "spheres") {
      plan[field] = field === "gear" ? items(value) : spheres(value);
      if (field === "spheres") sorcery = value;
      continue;
    }
    // an Armor or Grit box left empty on a filled sheet is none: nothing to write, nothing missed
    if (value === null && (field === "armor" || field === "grit")) continue;
    if (value === null) {
      plan.misses.push(field);
      continue;
    }
    if (field === "name") plan.update.name = flat(value);
    else if (field === "profession") plan.profession = flat(value);
    else if (field === "adjectives") plan.update["flags.sots-extras.sheet.adjectives"] = flat(value);
    else if (field === "spheresHealth") plan.affects.health = Boolean(value);
    else if (field === "spheresMorale") plan.affects.morale = Boolean(value);
    else if (field === "best") plan.best = bullets(value).map((text) => ({ text }));
    else if (field === "health" || field === "morale") plan.tracks[field] = Number(value);
    else if (STATS.includes(field)) plan.update[`system.stats.${field}`] = Number(value);
    else if (field.startsWith("ability.")) plan.ratings[field.slice(8)] = Number(value);
    else plan.misses.push(field);
  }
  for (const n of Object.keys(rows).map(Number).sort((a, b) => a - b)) {
    const { name, rating = 0 } = rows[n];
    if (!name) continue;
    const enemy = /^enemy\s*:/i.test(name);
    plan.allegiances.push({ name: name.replace(/^(ally|enemy)\s*:\s*/i, ""), side: enemy ? "against" : "for", rating });
  }
  plan.weapons = weapons(plan.gear, sorcery);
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
  const { name, profession, adjectives, health, morale, ...stats } = row.fields;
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
    const n = get(op, stat);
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
    if (field === "profession") out.profession = String(value);
    else if (field === "health" || field === "morale") out.tracks[field] = Number(value);
    else if (field.startsWith("ability.")) out.ratings[field.slice("ability.".length)] = Number(value);
    else out.update[field === "name" ? field : field === "adjectives" ? ADJECTIVES : `system.stats.${field}`] = value;
  }
  return out;
}
