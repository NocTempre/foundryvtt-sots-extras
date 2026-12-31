/**
 * What a Lifestyle costs, who pays for it and the Repute it gives. Pure
 * functions over the rules' table and what the hero's sheet holds.
 */
import { int, whole } from "../numbers.mjs";

/** @typedef {{n: number, name: string, cost: number|null, repute: number}} Level n: its row in the table, from 1; repute: below 0 where it is low */
/** @typedef {{kind: ""|"high"|"low", most: number, now: number}} Repute */
/** @typedef {{by: string, n: number}} Paid by: "free", "wealth", "ally" or an ability's item id */

/** The pick for a life the table does not name. */
export const OWN = "custom";

/** What low Repute goes by among what finds a clue: it knows the poor. */
export const LOW_KEY = "repute-low";

/**
 * The levels the GM has named, in the table's order.
 * @param {unknown} rows the lifestyle table's
 * @returns {Level[]}
 */
export const levelsOf = (rows) =>
  (Array.isArray(rows) ? rows : [])
    .map((r, i) => ({ n: i + 1, name: String(r?.name ?? "").trim(), cost: Number.isFinite(Number.parseInt(String(r?.cost), 10)) ? whole(r.cost) : null, repute: int(r?.repute) }))
    .filter((l) => l.name);

/**
 * The dearest level so many points reach; 0 when they reach none.
 * @param {Level[]} levels
 * @param {number} points
 */
export const reached = (levels, points) => levels.reduce((/** @type {Level|null} */ best, l) => (l.cost !== null && l.cost > 0 && l.cost <= points && l.cost >= (best?.cost ?? 0) ? l : best), null)?.n ?? 0;

/**
 * The Repute a level gives, all of it still there.
 * @param {number} repute as the table has it
 * @returns {Repute}
 */
export const reputeFrom = (repute) => {
  const highOrLow = () => {
    if (repute > 0) return "high";
    return repute < 0 ? "low" : "";
  };
  return ({ kind: highOrLow(), most: Math.abs(int(repute)), now: Math.abs(int(repute)) });
};

/** The Repute a level gives by its number: none for no level, and for a life the table does not name. */
const givenBy = (/** @type {unknown} */ level, /** @type {Level[]} */ levels) => reputeFrom(levels.find((l) => l.n === int(level))?.repute ?? 0);

/**
 * What a sheet keeps once a level is led: the level, and the Repute it brings.
 * @template {string|number} N
 * @param {N} level its number, 0 or OWN
 * @param {Level[]} levels
 */
export const lifeAt = (level, levels) => ({ lifestyleLevel: level, repute: givenBy(level, levels) });

/**
 * What a form says of a hero's life, with the parts of the Repute it leaves
 * out: a level brings its own, and one typed over keeps the rest as it was.
 * @param {any} said what the form writes to the sheet flags
 * @param {any} sheet the hero's sheet flags as they are
 * @param {Level[]} levels
 */
export function filledIn(said, sheet, levels) {
  if (said?.lifestyleLevel === undefined && !said?.repute) return said;
  const was = said.lifestyleLevel === undefined ? { ...reputeOf(sheet, levels), ...sheet?.repute } : givenBy(said.lifestyleLevel, levels);
  return { ...said, repute: { ...was, ...said.repute } };
}

/**
 * A hero's Repute. A sheet from before it had a place of its own has the level
 * picked, and a mark for each point used; one saved without all its parts takes the rest from the level.
 * @param {any} sheet the hero's sheet flags
 * @param {Level[]} levels
 * @returns {Repute}
 */
export function reputeOf(sheet, levels) {
  const all = givenBy(sheet?.lifestyleLevel, levels);
  const used = Array.isArray(sheet?.lifestyleMarks) ? sheet.lifestyleMarks.slice(0, all.most).filter(Boolean).length : 0;
  const { kind, most, now } = { ...all, now: all.most - used, ...sheet?.repute };
  if (kind !== "high" && kind !== "low") return { kind: "", most: 0, now: 0 };
  return { kind, most: whole(most), now: Math.min(whole(most), whole(now)) };
}

/**
 * What pays for a level before anyone changes it: free points first, then Wealth for what is missing.
 * @param {number|null} cost
 * @param {{free: number, wealth: number, others?: number}} has others: what already pays besides
 * @returns {{free: number, wealth: number}}
 */
export function prefill(cost, { free, wealth, others = 0 }) {
  const need = Math.max(0, whole(cost) - whole(others));
  const given = Math.min(need, whole(free));
  return { free: given, wealth: Math.min(need - given, whole(wealth)) };
}

/**
 * What was paid, as stored, made whole.
 * @param {unknown} stored
 * @returns {Paid[]}
 */
export const paidOf = (stored) => (Array.isArray(stored) ? stored : []).map((p) => ({ by: String(p?.by ?? ""), n: whole(p?.n) })).filter((p) => p.by && p.n);

/**
 * Who pays for a test's points where Wealth stands in for some of them: Wealth
 * first, no more of it than the points need, the ability's own for the rest.
 * @param {{asked: number, least?: number, pool: number, wealth: number, each: number}} test each: the points one Wealth pays for
 * @returns {{spend: number, own: number, wealth: number}}
 */
export function paidWith({ asked, least = 0, pool, wealth, each }) {
  const spend = Math.max(least, Math.min(whole(pool) + whole(wealth) * whole(each), whole(asked)));
  const used = whole(each) ? Math.min(whole(wealth), Math.ceil(spend / whole(each))) : 0;
  return { spend, own: Math.max(0, spend - used * whole(each)), wealth: used };
}

/** @param {{n: number}[]} paid */
export const sumOf = (paid) => paid.reduce((sum, p) => sum + whole(p.n), 0);
