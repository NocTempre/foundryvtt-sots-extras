/**
 * A stat block read by its places: each number, name and note from the box
 * its row in the register gives. Pure, so the unit tests check it without
 * Foundry. A field with no place is one the block does not print.
 */
import { TRACKS } from "../sheet/layout.mjs";

/** @typedef {import("./register.mjs").Box} Box */
/** @typedef {import("./register.mjs").Op} Op */
/** @typedef {Partial<import("../rules/does-math.mjs").Does>} Does */
/** @typedef {{stat: string, lasts?: string, of?: string, n?: Op|number|string}} DoesAt n: where its number is printed, 1 for one a use, or the foe's own field whose number it is */
/** @typedef {{ability: string, bonus?: Op, modifier?: Op, fixed?: Op, tracks: string[], note?: Op[]}} AttackAt */
/**
 * @typedef {object} SpecialAt
 * @property {string} [special] the row of the book's own list it is one of, which names it
 * @property {Op} [name] its name, where it is not one of the list
 * @property {Op} [cost] what one use costs
 * @property {Op[]} [note] what the block says of it, by its parts
 * @property {DoesAt[]} [does] what it does
 * @property {{most: Op, back: string}} [uses] how often it can be used, and when that comes back
 * @property {Op} [together] how many foes use it as one
 * @property {string} [lasts] how long it holds
 * @property {boolean} [asks] its cost is left open
 * @property {boolean} [besides] the block tells of it outside its list of specials
 */
/**
 * @typedef {object} FoeRow
 * @property {string} [key] neutral, one of a kind in its book
 * @property {number} page the page it is on
 * @property {(Box & {page?: number})[]} boxes the parts of the pages the block fills under its name
 * @property {Record<string, Op>} fields name, called: its name in a fight where that is another, guise: whose name it goes by in disguise, tagline, refresh, alertness, stealth, and each track's numbers
 * @property {string[]} [none] the tracks it has none of
 * @property {Record<string, {n: Op, when: Op, bonus?: Op}>} [alt] a number it has only at times; bonus: what its first attack adds meanwhile
 * @property {AttackAt[]} [attacks] one for each damage it does
 * @property {SpecialAt[]} [specials] its special abilities
 * @property {{name: Op, n: Op}[]} [pools] its pools of points
 * @property {Op[][]} [notes] each note, by its parts
 * @property {{name: Op, hit?: Op, maneuver?: Op}} [ends] what ends it besides its Health and Morale, the damage one hit does to break that, and whether a Maneuver may
 * @property {string} [id] what an older import stamped it with, where that was not its key
 * @property {boolean} [one] one person, not a sort of which several stand on the map
 * @property {{n: Op, perHero?: boolean}} [many] how many its fight brings
 * @property {boolean} [vehicle] a vehicle in a chase, with a pool and no attack
 * @property {Op} [as] what the form its own numbers are for is called, where it has others
 * @property {FoeRow[]} [forms] its other forms, each a block of its own whose name is the form's
 */
/** @typedef {{n: number, when: string, hits?: number}} Alt hits: what it adds to the foe's own attacks */
/** @typedef {{none: boolean, threshold: number|null, soak: number, max: number|null, perHero: boolean, alt: {threshold?: Alt, soak?: Alt}}} Track */
/** @typedef {{name: string, cost: number|null, note: string, asks?: boolean, does?: Does[], uses?: {most: number, back: string}, together?: number, lasts?: string, besides?: boolean}} Special */
/** @typedef {{ability: string, bonus: number, modifier: number, fixed: number, tracks: string[], note: string}} Attack */

/** A name taken out of a sentence, with a capital. */
export const opened = (/** @type {string} */ name) => name.charAt(0).toUpperCase() + name.slice(1);

/**
 * @param {FoeRow} row
 * @param {(op: Op) => any} read what an op gives on the row's pages
 * @param {(key: string) => string} [nameOf] a special's name in the book's own list, by its key
 */
export function foeAt(row, read, nameOf = () => "") {
  /** @type {string[]} */
  const misses = [];
  /** the number or words at a place; a place that gives nothing is a miss */
  const get = (/** @type {Op|undefined} */ op, /** @type {string} */ field) => {
    if (!op) return null;
    const got = read(op);
    if (got === null) misses.push(field);
    return got;
  };
  const line = (/** @type {Op|undefined} */ op, /** @type {string} */ field) => String(get(op, field) ?? "").replace(/-\n/gu, "-").replace(/\s+/gu, " ");
  const lines = (/** @type {Op[]|undefined} */ ops, /** @type {string} */ field) => (ops ?? []).map((op) => line(op, field)).filter(Boolean).join("; ");
  const { fields } = row;
  const tracks = /** @type {Record<"health"|"morale", Track>} */ (Object.fromEntries(TRACKS.map(({ key, threshold, soak }) => {
    const altOf = (/** @type {string} */ stat) => {
      const at = row.alt?.[stat];
      // the book prints the attack's other bonus; what it adds is counted from the usual one
      const hits = at?.bonus ? { hits: Number(get(at.bonus, stat)) - Number(get(row.attacks?.[0]?.bonus, "attacks") ?? 0) } : {};
      return at ? { n: Number(get(at.n, stat)), when: line(at.when, stat), ...hits } : undefined;
    };
    const alt = { threshold: altOf(threshold), soak: altOf(soak) };
    return [key, { none: Boolean(row.none?.includes(key)), threshold: get(fields[threshold], threshold), soak: Number(get(fields[soak], soak) ?? 0), max: get(fields[key], key), perHero: Boolean(get(fields[`${key}PerHero`], `${key}PerHero`)), alt }];
  })));
  const attacks = (row.attacks ?? []).map((a) => ({ ability: a.ability, bonus: Number(get(a.bonus, "attacks") ?? 0), modifier: Number(get(a.modifier, "attacks") ?? 0), fixed: Number(get(a.fixed, "attacks") ?? 0), tracks: a.tracks, note: lines(a.note, "attacks") }));
  /** the foe's own numbers a special goes by */
  const own = /** @type {Record<string, number|null>} */ ({ health: tracks.health.max, morale: tracks.morale.max, modifier: attacks.find((a) => a.ability === "warfare")?.modifier ?? 0 });
  const doesOf = (/** @type {DoesAt} */ { n, ...d }) => {
    const numberOf = () => {
      if (typeof n === "string") return own[n];
      return typeof n === "number" ? n : get(n, "specials");
    };
    return ({ ...d, ...(n === undefined ? {} : { n: numberOf() }) });
  };
  const specials = (row.specials ?? []).map((s) => /** @type {Special} */ ({
    name: (s.special && nameOf(s.special)) || opened(line(s.name, "specials")),
    cost: s.besides ? 0 : get(s.cost, "specials"),
    note: lines(s.note, "specials"),
    ...(s.asks === undefined ? {} : { asks: s.asks }),
    ...(s.together ? { together: Number(get(s.together, "specials")) } : {}),
    ...(s.does ? { does: s.does.map(doesOf) } : {}),
    ...(s.uses ? { uses: { most: Number(get(s.uses.most, "specials")), back: s.uses.back } } : {}),
    ...(s.lasts ? { lasts: s.lasts } : {}),
    ...(s.besides ? { besides: true } : {}),
  }));
  return {
    name: opened(line(fields.name, "name")),
    vehicle: Boolean(row.vehicle),
    called: opened(line(fields.called, "name")),
    guise: line(fields.guise, "name"),
    many: row.many ? { n: Number(get(row.many.n, "name")), ...(row.many.perHero ? { perHero: true } : {}) } : null,
    ends: row.ends ? { name: opened(line(row.ends.name, "name")), hit: Number(get(row.ends.hit, "name") ?? 0), maneuver: Boolean(get(row.ends.maneuver, "name")) } : null,
    page: row.page,
    tagline: line(fields.tagline, "tagline"),
    ...tracks,
    attacks,
    pools: (row.pools ?? []).map((p) => ({ name: line(p.name, "pools"), n: Number(get(p.n, "pools")) })),
    specials,
    alertness: Number(get(fields.alertness, "alertness") ?? 0),
    stealth: Number(get(fields.stealth, "stealth") ?? 0),
    // a block that prints none is no miss
    refresh: "refresh" in fields ? /** @type {number|null} */ (get(fields.refresh, "refresh")) : undefined,
    notes: (row.notes ?? []).map((n) => n.map((op) => line(op, "notes")).filter(Boolean).join(" ")).filter(Boolean),
    misses: [...new Set(misses)],
  };
}
