/**
 * The party's sanctums (an online article's optional rule): what its points
 * buy, where each rank is kept, and what comes back. Pure functions over what
 * the Party actor keeps: its points, its sanctums, and the abilities put into
 * them, each with the sanctum it is in. With the numbers the rules values hold.
 */
import { int, whole } from "../numbers.mjs";
import { trimmed } from "../text.mjs";

/** @typedef {"general"|"investigative"|"ally"} Kind an Allegiance counts as an Investigative ability */
/** @typedef {{id: string, name: string, person: boolean, sphere: string, paid: number}} Place where one Investigative rank is kept: a room, or a person; paid: the sanctum points it took */
/** @typedef {{id: string, key: string, name: string, uuid: string, kind: Kind, ranks: number, pool: number, paid: number, raised: number, places: Place[], at: string}} Entry at: the sanctum it is in; raised: ranks new to it since the last adventure; paid: of a General ability, whose ranks have no places */
/** @typedef {{id: string, name: string, scene: string, here: string[], guests: string[]}} Site one sanctum; here: who is in it now, by id; guests: Supporting Characters the players let use it */
/** @typedef {{points: number, free: number, sites: Site[], abilities: Entry[]}} Hold all the party has; points: not put in yet, whichever sanctum they go into; free: those of them a sanctum gave back, which no limit an adventure holds back */
/** @typedef {Site & {points: number, free: number, abilities: Entry[]}} Sanctum one sanctum with the party's points and its own abilities */
/** @typedef {{ranks: Record<string, number>, places: string[]}} Out what is taken out of a sanctum: how many ranks of which General entry, and which rooms and people, by id */
/** @typedef {{general: number, generalMost: number, rank: number, rankMost: number, raise: number, adventure: number, life: number, wealth: number, most: number}} Rules most: sanctums at once, 0 for no limit */
/** @typedef {{key: string, name: string, kind: Kind, uuid?: string, ranks: number, place?: string, person?: boolean, sphere?: string}} Put */

const list = (/** @type {unknown} */ v) => (Array.isArray(v) ? v : []);

/** @returns {Entry} */
function entryOf(/** @type {any} */ e) {
  const kind = /** @type {Kind} */ (["investigative", "ally"].includes(e?.kind) ? e.kind : "general");
  const places = kind === "general" ? [] : list(e?.places).map((p, i) => ({ id: trimmed(p?.id) || `place${i}`, name: trimmed(p?.name), person: Boolean(p?.person), sphere: trimmed(p?.sphere), paid: whole(p?.paid) }));
  const ranks = kind === "general" ? whole(e?.ranks) : places.length;
  return { id: trimmed(e?.id), key: trimmed(e?.key), name: trimmed(e?.name), uuid: trimmed(e?.uuid), kind, ranks, pool: Math.min(whole(e?.pool), ranks), paid: whole(e?.paid), raised: whole(e?.raised), places, at: trimmed(e?.at) };
}

/** @returns {Site} */
const siteOf = (/** @type {any} */ s) => ({ id: trimmed(s?.id), name: trimmed(s?.name), scene: trimmed(s?.scene), here: list(s?.here).map(String), guests: list(s?.guests).map(String) });

/**
 * What the party holds as stored, made whole.
 * @param {any} stored
 * @returns {Hold}
 */
export function holdFrom(stored) {
  const sites = list(stored?.sites).map(siteOf).filter((s) => s.id && s.name);
  return { points: whole(stored?.points), free: whole(stored?.free), sites, abilities: list(stored?.abilities).map(entryOf).filter((e) => e.ranks && sites.some((s) => s.id === e.at)) };
}

/**
 * One of the party's sanctums: the one asked for, or the first; null while there is none.
 * @param {Hold} hold
 * @param {string} [id]
 * @returns {Sanctum|null}
 */
export function sanctumIn(hold, id = "") {
  const site = hold.sites.find((s) => s.id === id) ?? hold.sites.at(0);
  return site ? { ...site, points: hold.points, free: hold.free, abilities: hold.abilities.filter((e) => e.at === site.id) } : null;
}

/**
 * All the party has, with one sanctum as it is now. Nobody is in two at once: who is in this one has left the others.
 * @param {Hold} hold
 * @param {Sanctum} s
 * @returns {Hold}
 */
export function holdWith(hold, { points, free, abilities, ...site }) {
  const sites = hold.sites.map((x) => (x.id === site.id ? site : { ...x, here: x.here.filter((id) => !site.here.includes(id)) }));
  return { points, free, sites, abilities: [...hold.abilities.filter((e) => e.at !== site.id), ...abilities] };
}

/**
 * A sanctum just claimed, beside those there are.
 * @param {Hold} hold
 * @param {string} id
 * @param {string} name
 * @param {string[]} [guests]
 * @returns {Hold}
 */
export const claimed = (hold, id, name, guests = []) => ({ ...hold, sites: [...hold.sites, { id, name: trimmed(name), scene: "", here: [], guests }] });

/**
 * The numbers of the rule, by the rules values.
 * @param {Record<string, any>} rules
 * @returns {Rules}
 */
export const sanctumRules = (rules) => ({ general: whole(rules.sanctumGeneral), generalMost: whole(rules.sanctumGeneralMost), rank: whole(rules.sanctumRank), rankMost: whole(rules.sanctumRankMost), raise: whole(rules.sanctumRaise), adventure: whole(rules.sanctumAdventure), life: whole(rules.sanctumLife), wealth: whole(rules.sanctumWealth), most: whole(rules.sanctumMost) });

/** What one rank of a kind costs, and how high it goes; 0 for no limit. */
const priceOf = (/** @type {Kind} */ kind, /** @type {Rules} */ r) => (kind === "general" ? { each: r.general, most: r.generalMost } : { each: r.rank, most: r.rankMost });

/**
 * What putting ranks in comes to, and which limits it would pass.
 * @param {Sanctum} s
 * @param {{key: string, kind: Kind, ranks: number}} put
 * @param {Rules} rules
 */
export function weigh(s, { key, kind, ranks }, rules) {
  const has = s.abilities.find((e) => e.key === key);
  const { each, most } = priceOf(kind, rules);
  const cost = each * ranks;
  const to = (has?.ranks ?? 0) + ranks;
  // what came back from the last sanctum goes in as fast as the players like
  const free = s.free >= cost && cost > 0;
  const raised = has?.raised ?? 0;
  const fast = kind !== "general" && rules.raise > 0 && !free && raised + ranks > rules.raise;
  return { cost, from: has?.ranks ?? 0, to, most, raised, free, over: most > 0 && to > most, fast, short: cost > s.points };
}

/**
 * Puts ranks in: a General ability's are the whole sanctum's, and an Investigative one's each has its place.
 * @param {Sanctum} s
 * @param {Put} put
 * @param {Rules} rules
 * @param {() => string} id makes an id
 * @returns {Sanctum}
 */
export function putIn(s, put, rules, id) {
  const ranks = put.kind === "general" ? Math.max(1, int(put.ranks)) : 1;
  const { cost, free } = weigh(s, { ...put, ranks }, rules);
  const paid = Math.min(cost, s.points);
  const general = put.kind === "general";
  const old = s.abilities.find((e) => e.key === put.key) ?? { id: id(), key: put.key, name: put.name, uuid: put.uuid ?? "", kind: put.kind, ranks: 0, pool: 0, paid: 0, raised: 0, places: [], at: s.id };
  const now = {
    ...old,
    ranks: old.ranks + ranks,
    pool: old.pool + ranks,
    paid: general ? old.paid + paid : 0,
    raised: old.raised + (free || general ? 0 : ranks),
    places: general ? [] : [...old.places, { id: id(), name: trimmed(put.place), person: Boolean(put.person), sphere: trimmed(put.sphere), paid }],
  };
  const abilities = s.abilities.some((e) => e.id === old.id) ? s.abilities.map((e) => (e.id === old.id ? now : e)) : [...s.abilities, now];
  return { ...s, points: s.points - paid, free: free ? s.free - paid : s.free, abilities };
}

/**
 * Takes a room or a person away, and its rank with it; its points are lost.
 * @param {Sanctum} s
 * @param {string} place its id
 * @returns {Sanctum}
 */
export const without = (s, place) => ({ ...s, abilities: s.abilities.map((e) => entryOf({ ...e, places: e.places.filter((p) => p.id !== place) })).filter((e) => e.ranks) });

/** Every sanctum point that went in and is still there. */
export const putSoFar = (/** @type {Sanctum} */ s) => s.abilities.reduce((sum, e) => sum + e.paid + e.places.reduce((n, p) => n + p.paid, 0), 0);

/**
 * What an entry gives back for the ranks taken out of it, and what is left of it.
 * @param {Entry} e
 * @param {Out} out
 * @returns {{back: number, left: Entry}}
 */
function lessOf(e, out) {
  const places = e.places.filter((p) => !out.places.includes(p.id));
  const ranks = Math.min(e.ranks, whole(out.ranks[e.id]));
  // the GM may have let ranks in for less than their price
  const back = e.kind === "general" ? Math.round((e.paid * ranks) / e.ranks) : e.places.filter((p) => out.places.includes(p.id)).reduce((sum, p) => sum + p.paid, 0);
  return { back, left: entryOf({ ...e, ranks: e.ranks - ranks, paid: Math.max(0, e.paid - back), places }) };
}

/**
 * Takes ranks out of a sanctum, their points back with the party.
 * @param {Sanctum} s
 * @param {Out} out
 * @returns {{back: number, sanctum: Sanctum}}
 */
export function takenOut(s, out) {
  const each = s.abilities.map((e) => lessOf(e, out));
  const back = each.reduce((sum, x) => sum + x.back, 0);
  return { back, sanctum: { ...s, points: s.points + back, free: s.free + back, abilities: each.map((x) => x.left).filter((e) => e.ranks) } };
}

/**
 * Gives a sanctum up: every point put in comes back.
 * @param {Hold} hold
 * @param {Sanctum} s
 * @returns {Hold}
 */
export const givenUp = (hold, s) => ({ points: hold.points + putSoFar(s), free: hold.free + putSoFar(s), sites: hold.sites.filter((x) => x.id !== s.id), abilities: hold.abilities.filter((e) => e.at !== s.id) });

/** A sanctum in another's place in their order. */
export function reordered(/** @type {Hold} */ hold, /** @type {string} */ id, /** @type {string} */ onto) {
  const one = hold.sites.find((s) => s.id === id);
  const to = hold.sites.findIndex((s) => s.id === onto);
  return one && to >= 0 ? { ...hold, sites: hold.sites.filter((s) => s !== one).toSpliced(to, 0, one) } : hold;
}

/**
 * A new adventure: every point is back, and each ability may be raised again.
 * @returns {Entry[]}
 */
export const renewed = (/** @type {Pick<Hold, "abilities">} */ s) => s.abilities.map((e) => ({ ...e, pool: e.ranks, raised: 0 }));

/**
 * One ability's points changed, never past its ranks or below none.
 * @param {Pick<Hold, "abilities">} s
 * @param {string} id
 * @param {number} by
 * @returns {{was: number, now: number, abilities: Entry[]}|null} null where nothing would change
 */
export function stepped(s, id, by) {
  const e = s.abilities.find((x) => x.id === id);
  if (!e) return null;
  const now = Math.max(0, Math.min(e.ranks, e.pool + by));
  return now === e.pool ? null : { was: e.pool, now, abilities: s.abilities.map((x) => (x === e ? { ...e, pool: now } : x)) };
}

/**
 * The points an adventure's end gives: its own, and more for each hero who lived well enough.
 * @param {{name: string, cost: number}[]} heroes what each one's Lifestyle costs
 * @param {Rules} rules
 */
export function earned(heroes, rules) {
  const rich = rules.wealth ? heroes.filter((h) => h.cost >= rules.wealth).map((h) => h.name) : [];
  return { n: rules.adventure + rich.length * rules.life, rich };
}
