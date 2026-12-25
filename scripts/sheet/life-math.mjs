/**
 * What a Lifestyle costs, who pays for it and the Repute it gives. Pure
 * functions over the rules' table and what the hero's sheet holds.
 */
import { int } from "../numbers.mjs";

const nat = (/** @type {unknown} */ v) => Math.max(0, int(v));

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
    .map((r, i) => ({ n: i + 1, name: String(r?.name ?? "").trim(), cost: Number.isFinite(Number.parseInt(String(r?.cost), 10)) ? nat(r.cost) : null, repute: int(r?.repute) }))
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

/**
 * A hero's Repute. A sheet from before it had a place of its own has the level picked, and a mark for each point used.
 * @param {any} sheet the hero's sheet flags
 * @param {Level[]} levels
 * @returns {Repute}
 */
export function reputeOf(sheet, levels) {
  const own = sheet?.repute;
  if (own && typeof own === "object") {
    const kind = own.kind === "high" || own.kind === "low" ? own.kind : "";
    const most = kind ? nat(own.most) : 0;
    return { kind, most, now: Math.min(most, nat(own.now)) };
  }
  const all = reputeFrom(levels.find((l) => l.n === int(sheet?.lifestyleLevel))?.repute ?? 0);
  const used = Array.isArray(sheet?.lifestyleMarks) ? sheet.lifestyleMarks.slice(0, all.most).filter(Boolean).length : 0;
  return { ...all, now: all.most - used };
}

/**
 * What pays for a level before anyone changes it: free points first, then Wealth for what is missing.
 * @param {number|null} cost
 * @param {{free: number, wealth: number, others?: number}} has others: what already pays besides
 * @returns {{free: number, wealth: number}}
 */
export function prefill(cost, { free, wealth, others = 0 }) {
  const need = Math.max(0, nat(cost) - nat(others));
  const given = Math.min(need, nat(free));
  return { free: given, wealth: Math.min(need - given, nat(wealth)) };
}

/**
 * What was paid, as stored, made whole.
 * @param {unknown} stored
 * @returns {Paid[]}
 */
export const paidOf = (stored) => (Array.isArray(stored) ? stored : []).map((p) => ({ by: String(p?.by ?? ""), n: nat(p?.n) })).filter((p) => p.by && p.n);

/**
 * Who pays for a test's points where Wealth stands in for some of them: Wealth
 * first, no more of it than the points need, the ability's own for the rest.
 * @param {{asked: number, least?: number, pool: number, wealth: number, each: number}} test each: the points one Wealth pays for
 * @returns {{spend: number, own: number, wealth: number}}
 */
export function paidWith({ asked, least = 0, pool, wealth, each }) {
  const spend = Math.max(least, Math.min(nat(pool) + nat(wealth) * nat(each), nat(asked)));
  const used = nat(each) ? Math.min(nat(wealth), Math.ceil(spend / nat(each))) : 0;
  return { spend, own: Math.max(0, spend - used * nat(each)), wealth: used };
}

/** @param {{n: number}[]} paid */
export const sumOf = (paid) => paid.reduce((sum, p) => sum + nat(p.n), 0);
