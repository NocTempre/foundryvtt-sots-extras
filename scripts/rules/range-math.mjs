/**
 * How the ranges of a fight move together. Only a range with a hero at one
 * end is kept; how far two foes are from each other is never asked. Of any
 * three, no two are farther apart than the way round by the third, and they
 * may be nearer: a move that would break that takes the others along, by the
 * fewest and smallest changes that keep it true. Foes linked in a group stand
 * together, at one range from each hero. Pure: the state in, the new state
 * out, so the unit tests check it without Foundry.
 */
import { pairKey } from "./fight-math.mjs";

/** What any change costs over the distance: of two ways as far, the one that changes less is taken. */
const CHANGE = 0.01;

/** @typedef {"hero"|"ally"|"foe"} Side */
/** @typedef {{id: string, side: Side}} Person */
/** @typedef {{id: string, was: number, now: number, via: string}} Along who else changed; via: the third one the old range no longer adds up with */
/** @typedef {{ids: string[], was: number, now: number}} Picked */
/** @typedef {{at: string, me: string, to: string, was: number, n: number, only: boolean, placed: boolean, also: Along[], picked: Picked[]}} Moved at: the turn it was made in; only: that range alone was corrected; placed: before the first turn, or for the first time */
/** @typedef {{ranges: Record<string, number>, groups: string[][], loose: string[], used: {at: string, n: number, me?: string}|null, moved: Moved|null}} Kept what one Undo brings back; loose: the groups whose link is open, by tagOf */
/** @typedef {Kept & {past: Kept[]}} Field */
/** @typedef {{people: Person[], up: string, also?: string[], at: string, placing: boolean, bands: number, metres: number[], far: number}} Around up: whose turn it is; at: which turn; placing: nobody has had one yet; far: what crossing into or out of the farthest band costs, 0 for unsaid */

/** "Or so", as the book measures: this much past a band's end still counts as in it. */
const SLACK = 1.1;
/** How many moves can be taken back. */
const PAST = 12;

/**
 * Where each band ends. The nearest may leave it unsaid, for arm's reach, and
 * the farthest, for no end; with any other unsaid nothing can be worked out.
 * @param {(number|null|undefined)[]} distances
 * @returns {number[]} empty when it cannot be
 */
export function metresOf(distances) {
  const last = distances.length - 1;
  if (last < 2 || distances.slice(1, last).some((d) => !d)) return [];
  return distances.map((d, i) => d || (i ? Infinity : 1));
}

/**
 * The farthest band two can be apart when a third is this far from each.
 * @param {number[]} metres
 * @param {number} x
 * @param {number} y
 */
export function sumBand(metres, x, y) {
  const far = (metres[x - 1] ?? 0) + (metres[y - 1] ?? 0);
  const i = metres.findIndex((end) => far <= end * SLACK);
  return i === -1 ? metres.length : i + 1;
}

/** Whether three ranges can be one triangle's; one not set yet fits with any. */
export const fits = (/** @type {number[]} */ metres, /** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ z) =>
  !metres.length || !x || !y || !z || (x <= sumBand(metres, y, z) && y <= sumBand(metres, x, z) && z <= sumBand(metres, x, y));

/**
 * @param {any} field the flag as stored
 * @returns {Field}
 */
export const fieldOf = (field) => ({ ranges: { ...field?.ranges }, groups: [...(field?.groups ?? [])], loose: [...(field?.loose ?? [])], used: field?.used ?? null, moved: field?.moved ?? null, past: [...(field?.past ?? [])] });

/** Who stands in one group with someone, themself first when they stand alone. */
export const groupOf = (/** @type {{groups: string[][]}} */ field, /** @type {string} */ id) => field.groups.find((g) => g.includes(id)) ?? [id];
const tagOf = (/** @type {string[]} */ ids) => [...ids].sort((x, y) => (x < y ? -1 : Number(x > y))).join(" ");
/** Whether someone's group is linked: a click on its link opens it, to take one out. */
export const isLocked = (/** @type {Field} */ field, /** @type {string} */ id) => groupOf(field, id).length > 1 && !field.loose.includes(tagOf(groupOf(field, id)));

const between = (/** @type {{ranges: Record<string, number>}} */ field, /** @type {string} */ a, /** @type {string} */ b) => field.ranges[pairKey(a, b)] ?? 0;
const isHero = (/** @type {Around} */ around, /** @type {string} */ id) => around.people.some((p) => p.id === id && p.side === "hero");
const heroesOf = (/** @type {Around} */ around) => around.people.filter((p) => p.side === "hero").map((p) => p.id);

/**
 * The field with this moment kept, for Undo.
 * @param {Field} field
 * @returns {Field}
 */
function kept(field) {
  const { past, ...now } = field;
  return { ...field, ranges: { ...field.ranges }, past: [...past, structuredClone(now)].slice(-PAST) };
}

/** Groups with some left out: one of a single member is none. */
const without = (/** @type {string[][]} */ groups, /** @type {string[]} */ ids) => groups.map((g) => g.filter((id) => !ids.includes(id))).filter((g) => g.length > 1);

/**
 * What has to change with a move so that all three ranges of any three still
 * add up. The mover's own ranges give way; nobody else's do.
 * @param {Field} field
 * @param {Around} around
 * @param {string} me the mover
 * @param {string} to whom it moves by
 * @param {number} n the band it is then in
 * @returns {Along[]}
 */
function along(field, around, me, to, n) {
  const { metres, bands } = around;
  if (!metres.length) return [];
  const heroes = heroesOf(around);
  const mine = isHero(around, me);
  const known = (/** @type {string} */ a, /** @type {string} */ b) => (heroes.includes(a) || heroes.includes(b) ? between(field, a, b) : 0);
  const with_ = new Set([...groupOf(field, me), ...groupOf(field, to)]);
  // the heroes are settled first, against each other; the rest answer only to them, each on its own
  const core = heroes.filter((id) => !with_.has(id) && known(me, id));
  const tail = mine ? around.people.filter((p) => p.side !== "hero" && !with_.has(p.id) && known(me, p.id)).map((p) => p.id) : [];
  /** @type {Record<string, number>} */
  const at = { [to]: n };
  const cost = (/** @type {string} */ id, /** @type {number} */ k) => (k === known(me, id) ? 0 : Math.abs(k - known(me, id)) + CHANGE);
  const choices = (/** @type {string} */ id) => Array.from({ length: bands }, (_, i) => i + 1).sort((a, b) => cost(id, a) - cost(id, b));
  const ok = (/** @type {string} */ id, /** @type {number} */ k, /** @type {string[]} */ set) => set.every((v) => fits(metres, k, at[v] ?? 0, known(v, id)));
  let least = Infinity;
  /** @type {Record<string, number>|null} */
  let best = null;
  const walk = (/** @type {number} */ i, /** @type {number} */ sum) => {
    if (sum >= least) return;
    const set = [to, ...core.slice(0, i)];
    if (i < core.length) {
      const id = core[i];
      for (const k of choices(id)) {
        if (!ok(id, k, set)) continue;
        at[id] = k;
        walk(i + 1, sum + cost(id, k));
      }
      Reflect.deleteProperty(at, id);
      return;
    }
    let all = sum;
    /** @type {Record<string, number>} */
    const ends = {};
    for (const t of tail) {
      const k = choices(t).find((c) => ok(t, c, set));
      if (!k) return;
      ends[t] = k;
      all += cost(t, k);
      if (all >= least) return;
    }
    least = all;
    best = { ...at, ...ends };
  };
  walk(0, 0);
  const got = /** @type {Record<string, number>|null} */ (best);
  if (!got) return [];
  return [...core, ...tail].filter((id) => got[id] !== known(me, id)).map((id) => ({
    id,
    was: known(me, id),
    now: got[id] ?? 0,
    via: [to, ...core].find((v) => v !== id && !fits(metres, known(me, id), got[v] ?? 0, known(v, id))) ?? to,
  }));
}

/** Everyone in the mover's group ends where it does. */
function together(/** @type {Field} */ field, /** @type {Around} */ around, /** @type {string} */ me) {
  if (isHero(around, me)) return;
  for (const id of groupOf(field, me)) for (const h of heroesOf(around)) if (id !== me && between(field, me, h)) field.ranges[pairKey(id, h)] = between(field, me, h);
}

/**
 * Someone dragged to another band of a hero's map. Whoever is up is the one
 * who moves; before the first turn, whoever is dragged. For anyone else, or
 * when asked, it corrects that one range. Out of a group whose link is open
 * one comes alone; out of a linked one all of it comes.
 * @param {Field} field
 * @param {Around} around
 * @param {{map: string, tok: string, n: number, only?: boolean}} drag
 * @returns {Field}
 */
export function move(field, around, { map, tok, n, only = false }) {
  const was = between(field, map, tok);
  if (map === tok || !isHero(around, map) || n < 1 || n > around.bands) return field;
  const alone = groupOf(field, tok).length > 1 && !isLocked(field, tok);
  if (n === was && !alone) return field;
  const next = kept(field);
  const turns = around.placing || acts(field, around, tok);
  if (alone) next.groups = without(next.groups, [tok]);
  return n === was ? { ...next, moved: null } : dragged(next, around, { map, tok, n, only, was, turns });
}

/**
 * A field once someone is dragged to another band.
 * @param {Field} next a copy to write on
 * @param {Around} around
 * @param {{map: string, tok: string, n: number, only: boolean, was: number, turns: boolean}} drag was: the band before; turns: whether the one dragged is the one who moves
 * @returns {Field}
 */
function dragged(next, around, { map, tok, n, only, was, turns }) {
  const [me, to] = turns ? [tok, map] : [map, tok];
  const right = only || (!turns && around.up !== map);
  const placed = around.placing || !was;
  const also = right ? [] : along(next, around, me, to, n);
  for (const o of [{ id: to, now: n }, ...also]) for (const id of groupOf(next, o.id)) next.ranges[pairKey(me, id)] = o.now;
  if (!right || !isHero(around, tok)) together(next, around, me);
  if (!right && !placed) next.used = usedBy(next, around, me, { was, n });
  return { ...next, moved: { at: around.at, me, to, was, n, only: right, placed, also, picked: [] } };
}

/** What a move uses up: its bands, and what the last one costs more, on top of what its group has moved this turn. */
function usedBy(/** @type {Field} */ field, /** @type {Around} */ around, /** @type {string} */ me, /** @type {{was: number, n: number}} */ { was, n }) {
  const { far: most, bands, at } = around;
  const far = most > 1 && (was === bands) !== (n === bands) ? most - 1 : 0;
  const { used } = field;
  // each of those who act together has a move of its own
  const same = used?.at === at && (used.me === undefined || groupOf(field, me).includes(used.me));
  return { at, me, n: (same ? used.n : 0) + Math.abs(n - was) + far };
}

/** Whether someone is acting now: whoever is up, those who act with them, and those linked to any of them. */
const acts = (/** @type {Field} */ field, /** @type {Around} */ around, /** @type {string} */ id) => [around.up, ...(around.also ?? [])].some((x) => groupOf(field, x).includes(id));

/**
 * One foe dropped on another: they stand together from here on, where the other
 * stands. A linked group comes whole, one out of an open group alone.
 * @param {Field} field
 * @param {Around} around
 * @param {{map: string, tok: string, onto: string}} drop
 * @returns {Field}
 */
export function meet(field, around, { map, tok, onto }) {
  const foe = (/** @type {string} */ id) => around.people.some((p) => p.id === id && p.side === "foe");
  if (!foe(tok) || !foe(onto) || groupOf(field, tok).includes(onto)) return field;
  const n = between(field, map, onto);
  const come = isLocked(field, tok) ? groupOf(field, tok) : [tok];
  // on its own turn it moves there first, and the move counts
  const walked = n && acts(field, around, tok) && between(field, map, tok) !== n ? move(field, around, { map, tok, n }) : null;
  const next = walked ? { ...walked, past: kept(field).past } : { ...kept(field), moved: null };
  const all = [...groupOf(field, onto), ...come];
  const loose = field.loose.filter((tag) => next.groups.some((g) => tagOf(g) === tag));
  const joined = { ...next, groups: [...without(next.groups, all), all], loose };
  together(joined, around, onto);
  return joined;
}

/**
 * Opens a group's link, or shuts it.
 * @param {Field} field
 * @param {string} id
 * @returns {Field}
 */
export function toggleLink(field, id) {
  const tag = tagOf(groupOf(field, id));
  if (groupOf(field, id).length < 2) return field;
  return { ...kept(field), loose: field.loose.includes(tag) ? field.loose.filter((x) => x !== tag) : [...field.loose, tag] };
}

/**
 * Every foe at one band from every hero. Heroes and allies stay as they are to
 * each other, as near as that allows; one not said yet stays unsaid, since no book gives it.
 * @param {Field} field
 * @param {Around} around
 * @param {number} n
 * @returns {Field}
 */
export function apart(field, around, n) {
  const next = { ...kept(field), moved: null };
  const heroes = heroesOf(around);
  for (const h of heroes) {
    for (const p of around.people) {
      if (p.id === h) continue;
      const most = around.metres.length ? sumBand(around.metres, n, n) : around.bands;
      const was = between(field, h, p.id);
      if (p.side === "foe") next.ranges[pairKey(h, p.id)] = n;
      else if (was) next.ranges[pairKey(h, p.id)] = Math.min(was, most);
    }
  }
  return next;
}

/**
 * Whether one stands within so many bands of another. A range of a hero's own
 * is kept and says it; two others who are linked stand together; for the rest
 * the heroes' ranges to the two can only rule it out.
 * @param {Field} field
 * @param {Around} around
 * @param {string} a
 * @param {string} b
 * @param {number} most
 * @returns {"near"|"maybe"|"no"}
 */
export function within(field, around, a, b, most) {
  const own = between(field, a, b);
  if (own) return own <= most ? "near" : "no";
  if (groupOf(field, a).includes(b)) return "near";
  return heroesOf(around).every((h) => fits(around.metres, between(field, h, a), between(field, h, b), most)) ? "maybe" : "no";
}

/** The band every foe is at from every hero, 0 while they differ. */
export function level(/** @type {Field} */ field, /** @type {Around} */ around) {
  const all = new Set(heroesOf(around).flatMap((h) => around.people.filter((p) => p.side === "foe").map((p) => between(field, h, p.id))));
  return all.size === 1 ? ([...all][0] ?? 0) : 0;
}

/**
 * Who else the same move may have brought a band nearer, or taken one
 * farther, with everything still adding up: the sum is only a limit.
 * @param {Field} field
 * @param {Around} around
 * @returns {Picked[]}
 */
export function maybe(field, around) {
  const m = field.moved;
  if (!m || m.only || m.placed || !around.metres.length) return [];
  const step = Math.sign(m.n - m.was);
  const done = new Set([...groupOf(field, m.me), ...groupOf(field, m.to), ...m.also.flatMap((o) => groupOf(field, o.id)), ...m.picked.flatMap((o) => o.ids)]);
  const heroes = heroesOf(around);
  const mine = heroes.includes(m.me);
  return around.people.filter((p) => !done.has(p.id) && (mine || p.side === "hero") && groupOf(field, p.id)[0] === p.id).flatMap((p) => {
    const was = between(field, m.me, p.id);
    const now = was + step;
    if (!was || now <= 1 || now > around.bands - 1) return [];
    const holds = around.people.every((v) => v.id === m.me || v.id === p.id || (p.side !== "hero" && v.side !== "hero") || fits(around.metres, now, between(field, m.me, v.id), between(field, v.id, p.id)));
    return holds ? [{ ids: groupOf(field, p.id), was, now }] : [];
  });
}

/**
 * Takes one of them along after all.
 * @param {Field} field
 * @param {Around} around
 * @param {string} id
 * @returns {Field}
 */
export function takeAlong(field, around, id) {
  const got = maybe(field, around).find((o) => o.ids.includes(id));
  if (!got || !field.moved) return field;
  const next = kept(field);
  for (const x of got.ids) next.ranges[pairKey(field.moved.me, x)] = got.now;
  together(next, around, field.moved.me);
  return { ...next, moved: { ...field.moved, picked: [...field.moved.picked, got] } };
}

/**
 * The field before the last change. A range that was not set then is unset.
 * @param {Field} field
 * @returns {Field}
 */
export function back(field) {
  const past = [...field.past];
  const was = past.pop();
  if (!was) return field;
  return { ...was, ranges: { ...Object.fromEntries(Object.keys(field.ranges).map((k) => [k, 0])), ...was.ranges }, past };
}

/**
 * Three whose ranges do not add up, or null.
 * @param {Field} field
 * @param {Around} around
 * @returns {string[]|null}
 */
export function odd(field, around) {
  const heroes = heroesOf(around);
  for (const [i, a] of heroes.entries()) {
    for (const b of heroes.slice(i + 1)) {
      for (const { id: c, side } of around.people) {
        if (c === a || c === b || (side === "hero" && heroes.indexOf(c) < heroes.indexOf(b))) continue;
        if (!fits(around.metres, between(field, a, b), between(field, a, c), between(field, b, c))) return [a, b, c];
      }
    }
  }
  return null;
}

/**
 * One range set as typed, for whoever stands together with either.
 * @param {Field} field
 * @param {string} a
 * @param {string} b
 * @param {number} n
 * @returns {Field}
 */
export function correct(field, a, b, n) {
  const next = { ...kept(field), moved: null };
  for (const x of groupOf(field, a)) for (const y of groupOf(field, b)) if (x !== y) next.ranges[pairKey(x, y)] = n;
  return next;
}

/**
 * Someone new stands where another does: a copy where its source is.
 * @param {Field} field
 * @param {Around} around
 * @param {string} id
 * @param {string} from
 * @returns {Field}
 */
export function standWith(field, around, id, from) {
  const next = { ...field, ranges: { ...field.ranges } };
  for (const h of heroesOf(around)) if (between(field, from, h)) next.ranges[pairKey(id, h)] = between(field, from, h);
  return next;
}
