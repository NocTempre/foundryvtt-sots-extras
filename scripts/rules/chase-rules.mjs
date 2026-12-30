/**
 * The rules a chase may be run by, and where the GM put them: in the box of
 * one side, or in Everyone, which holds for both. What each does is in
 * chase-math.mjs. Pure, so the unit tests check it without Foundry.
 */

/** @typedef {"chase"|"contest"} Kind a contest of two sides is run on the same board, by the few rules the books have for it (SotS p. 58) */
/** @typedef {"a"|"b"} Side "a" is the quarry, "b" the pursuers */
/** @typedef {""|Side} Box where someone stands: on a side, or not in it */
/** @typedef {"all"|Side} Zone where a rule stands: Everyone, or the box of one side */
/** @typedef {"lead"|"pool"|"foe"|"rounds"|"fail"|"beat"|"key"|"diff"|"act"|"back"|"link"|"sail"|"bolt"} RuleId */
/** @typedef {"n"|"tests"|"times"|"key"|"of"} Field */
/** @typedef {{n: number|null, tests: number|null, times: number|null, key: string, of: "test"|"act"}} Values n, tests and times: null while nobody has said; key: an ability's; of: whether another action raises the chase test or that action */
/** @typedef {Values & {rule: RuleId, on: Zone, join: ""|"and"|"or", hand: boolean, since: number, was: Partial<Values>|null}} Rule join: how a way to win joins the line above it, "" for the usual way; hand: the GM picks that though it is locked; since: the round it came in; was: what the beat it was filled in from says */

/**
 * Every rule, in the order the boxes and the bucket list them.
 * win: a way to win; only: the one box it may stand in; plain: whether a contest has it too; two: whether it needs another side; fields: what it has to say.
 * @type {Record<RuleId, {win?: boolean, only?: Zone, plain?: boolean, two?: boolean, fields: Field[]}>}
 */
export const RULES = {
  lead: { win: true, fields: ["n"] },
  pool: { win: true, two: true, fields: [] },
  foe: { win: true, two: true, fields: ["n"] },
  rounds: { only: "all", fields: ["n"] },
  fail: { plain: true, fields: [] },
  beat: { two: true, fields: ["n"] },
  key: { plain: true, fields: ["key"] },
  diff: { plain: true, fields: ["n"] },
  act: { fields: ["of", "n"] },
  back: { fields: ["n", "tests", "times"] },
  link: { plain: true, fields: [] },
  sail: { fields: [] },
  bolt: { fields: [] },
};
export const RULE_IDS = /** @type {RuleId[]} */ (Object.keys(RULES));
export const SIDES = /** @type {const} */ (["b", "a"]);
export const ZONES = /** @type {const} */ (["b", "all", "a"]);
export const otherSide = (/** @type {Side} */ side) => /** @type {Side} */ (side === "a" ? "b" : "a");

const numberOr = (/** @type {unknown} */ value) => {
  const n = Math.trunc(Number(value));
  return value === null || value === "" || value === undefined || !Number.isFinite(n) || n < 0 ? null : n;
};

/**
 * What a rule says, whole, from whatever was stored or typed.
 * @param {any} x
 * @returns {Values}
 */
export const valuesFrom = (x) => ({ n: numberOr(x?.n), tests: numberOr(x?.tests), times: numberOr(x?.times), key: String(x?.key ?? ""), of: x?.of === "act" ? "act" : "test" });

/**
 * The rules as stored, made whole; what is no rule, or stands where it may not, is left out.
 * @param {unknown} list
 * @returns {Rule[]}
 */
export const rulesFrom = (list) => /** @type {any[]} */ (Array.isArray(list) ? list : []).filter((x) => x?.rule in RULES && mayStand(x.rule, x.on)).map((x) => ({
  rule: x.rule, on: x.on, ...valuesFrom(x), join: ["and", "or"].includes(x.join) ? x.join : "", hand: Boolean(x.hand), since: numberOr(x.since) ?? 1, was: x.was ?? null,
}));

/** Whether a rule may stand in a box. */
export const mayStand = (/** @type {RuleId} */ rule, /** @type {string} */ zone) => zone === "all" || (["a", "b"].includes(zone) && !RULES[rule].only);

/** The rule in one box alone, or none. */
export const ruleIn = (/** @type {Rule[]} */ rules, /** @type {string} */ rule, /** @type {string} */ zone) => rules.find((x) => x.rule === rule && x.on === zone) ?? null;

/** Whether a rule means nothing without another side. */
export const needsTwo = (/** @type {Rule} */ x) => Boolean(RULES[x.rule].two);

/** The one of a rule that holds for everyone once they are on one side: Everyone's, else the first side's that has it. */
export const lends = (/** @type {Rule[]} */ rules, /** @type {RuleId} */ rule) => ruleIn(rules, rule, "all") ?? ruleIn(rules, rule, "b") ?? ruleIn(rules, rule, "a");

/** The rules of two sides, for everyone on one: those that need another side are gone, and the rest hold for all. */
export const forOne = (/** @type {Rule[]} */ rules) => /** @type {Rule[]} */ (rules.filter((x) => !needsTwo(x) && lends(rules, x.rule) === x).map((x) => ({ ...x, on: "all" })));

/** The rule as it holds for a side, from Everyone or from its own box, or none. */
export const ruleFor = (/** @type {Rule[]} */ rules, /** @type {RuleId} */ rule, /** @type {string} */ side) => (side ? (ruleIn(rules, rule, "all") ?? ruleIn(rules, rule, side)) : null);

/** The rules still in the bucket: those with a box left to go in; one: whether everyone is on one side. */
export const inBucket = (/** @type {Rule[]} */ rules, /** @type {Kind} */ kind = "chase", one = false) => RULE_IDS.filter((x) => (kind === "chase" || RULES[x].plain) && !(one && RULES[x].two) && !ruleIn(rules, x, "all") && (RULES[x].only || !SIDES.every((side) => ruleIn(rules, x, side))));

/**
 * Puts a rule in a box, or back in the bucket.
 * @param {Rule[]} rules
 * @param {{rule: RuleId, from: string, to: string}} move from: the box it is taken out of, "" for the bucket; to: "" for the bucket
 * @param {{fresh: Partial<Values>, round?: number}} with fresh: what it says when it comes from the bucket
 * @returns {Rule[]}
 */
export function moved(rules, { rule, from, to }, { fresh, round = 1 }) {
  if (from === to || (to && !mayStand(rule, to))) return rules;
  const had = from ? ruleIn(rules, rule, from) : null;
  if (from && !had) return rules;
  // in Everyone it holds for both sides, so neither has one of its own beside it
  const left = rules.filter((x) => x.rule !== rule || (x.on !== from && x.on !== to && to !== "all"));
  return to ? [...left, .../** @type {Rule[]} */ ([{ ...(had ?? { rule, ...valuesFrom(fresh), join: "", hand: false, since: round, was: null }), on: to }])] : left;
}

/**
 * Types over what a rule says.
 * @param {Rule[]} rules
 * @param {{rule: string, on: string}} at
 * @param {Partial<Rule>} change
 */
export const ruleSet = (rules, at, change) => rules.map((x) => (x.rule === at.rule && x.on === at.on ? { ...x, ...change } : x));

/** The ways to win in one box, in the order they were put there. */
export const winsIn = (/** @type {Rule[]} */ rules, /** @type {string} */ zone) => rules.filter((x) => x.on === zone && RULES[x.rule].win);

/**
 * How a rule joins the line above it, and whether that is the GM's to pick. Only a
 * way to win with another above it has a choice: a round limit ends the chase
 * whatever else is there, and every other rule holds beside all the rest. What
 * bears on who wins the GM may pick by hand even so.
 * @param {Rule[]} rules
 * @param {Rule} rule
 * @param {boolean} both whether each side has someone, so that a box starts with the usual way to win
 * @returns {{join: "and"|"or", why: ""|"rounds"|"either"|"first"|"beside", hand: boolean}} why: why it is locked; hand: the GM picked it all the same
 */
export function joinOf(rules, rule, both) {
  const { join, why } = usualJoin(rules, rule, both);
  const hand = Boolean(why) && why !== "beside" && rule.hand;
  return { join: hand && rule.join ? rule.join : join, why, hand };
}

/**
 * The same, as it is without the GM's hand in it.
 * @param {Rule[]} rules
 * @param {Rule} rule
 * @param {boolean} both
 * @returns {{join: "and"|"or", why: ""|"rounds"|"either"|"first"|"beside"}}
 */
function usualJoin(rules, rule, both) {
  if (rule.rule === "rounds") return { join: "or", why: "rounds" };
  if (!RULES[rule.rule].win) return { join: "and", why: "beside" };
  const nth = winsIn(rules, rule.on).findIndex((x) => x.rule === rule.rule);
  if (nth === 0 && rule.on === "all" && both) return { join: "or", why: "either" };
  if (nth === 0 && !(both && rule.on !== "all")) return { join: "and", why: "first" };
  return { join: rule.join || (nth === 0 ? "or" : "and"), why: "" };
}

/** Whether a round limit ends it by itself; by hand it may be only a part of the ways to win above it. */
export const endsAlone = (/** @type {Rule[]} */ rules, /** @type {boolean} */ both) => {
  const limit = ruleIn(rules, "rounds", "all");
  return Boolean(limit && joinOf(rules, limit, both).join === "or");
};

/**
 * The ways a side wins: any of them, with all that is in it.
 * @param {Rule[]} rules
 * @param {Side} side
 * @param {boolean} both
 * @returns {(Rule|null)[][]} null: nobody is left on the other side
 */
export function waysOf(rules, side, both) {
  /** @type {(Rule|null)[][]} */
  const ways = both ? [[null]] : [];
  const limit = endsAlone(rules, both) ? null : ruleIn(rules, "rounds", "all");
  for (const zone of [side, "all"]) {
    for (const x of [...winsIn(rules, zone), ...(zone === "all" && limit ? [limit] : [])]) {
      const { join, why, hand } = joinOf(rules, x, both);
      if (join === "and" && (!why || hand) && ways.length) ways.at(-1)?.push(x);
      else ways.push([x]);
    }
  }
  return ways;
}

/** @typedef {{key: "someone"|"side"|"empty"|"skull"|"win", box: Zone|"", tab: "who"|"rules"}} Missing */

/**
 * What still has to be said before it can start, or nothing.
 * @param {Rule[]} rules
 * @param {{side: Box, skull: boolean, difficulty: number|null, ride: string, aboard: string}[]} rows
 * @param {{kind?: Kind, one?: boolean}} [of] one: everyone is on one side, as in a race
 * @returns {Missing|null}
 */
export function missingOf(rules, rows, { kind = "chase", one = false } = {}) {
  const on = (/** @type {Side} */ side) => rows.filter((r) => r.side === side);
  const both = SIDES.every((side) => on(side).length);
  if (!SIDES.some((side) => on(side).length)) return { key: "someone", box: "", tab: "who" };
  const bare = SIDES.find((side) => !on(side).length);
  if (bare && !one) return { key: "side", box: bare, tab: "who" };
  for (const x of rules) if (RULES[x.rule].fields.some((f) => x[f] === null || x[f] === "")) return { key: "empty", box: x.on, tab: "rules" };
  for (const side of SIDES) if (on(side).some((r) => !r.ride && !r.aboard && r.difficulty === null)) return { key: "empty", box: side, tab: "who" };
  for (const x of rules.filter((r) => r.rule === "foe")) {
    const marked = (x.on === "all" ? SIDES : [otherSide(x.on)]).some((side) => on(side).some((r) => r.skull));
    if (!marked) return { key: "skull", box: x.on, tab: "who" };
  }
  // of two sides one wins once nobody is left on the other, by a rule or by the GM's word (SotS p. 59); a contest is nothing but who fails first
  const ends = kind === "contest" ? SIDES.every((side) => ruleFor(rules, "fail", side)) : both || endsAlone(rules, both) || ruleIn(rules, "lead", "all");
  return ends ? null : { key: "win", box: "", tab: "rules" };
}
