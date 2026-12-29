/**
 * How a chase goes, or a contest of two sides, which is one without leads or
 * anyone to catch: who tests next, who goes together, who is out, how far
 * ahead each is, and when it ends. What the GM runs it by are its rules
 * (chase-rules.mjs); a race is a chase with everyone on one side and a round
 * limit. It goes round by round: whoever bolts, then the lowest rank.
 * Two ways to go together: in a group one tests and the others pay for it; a
 * vehicle tests for itself and for all aboard, who pay nothing.
 * Pure, so the unit tests check it without Foundry.
 */
import { SIDES, endsAlone, forOne, joinOf, lends, needsTwo, otherSide, ruleFor, ruleIn, ruleSet, rulesFrom, waysOf } from "./chase-rules.mjs";
import { int } from "../numbers.mjs";

/** @typedef {import("./chase-rules.mjs").Side} Side */
/** @typedef {import("./chase-rules.mjs").Box} Box */
/** @typedef {import("./chase-rules.mjs").Rule} Rule */
/** @typedef {"caught"|"behind"|"lost"|"away"|"left"|"with"|"out"} Why how someone left it: caught; fell behind; lost the trail; got away; was left behind; stayed with one who was caught; dropped out of a race */
/** @typedef {{round: number, why: Why, by?: string}} Out by: the one they stayed with */
/**
 * @typedef {{id: string, name: string, uuid: string, foe: boolean, side: Box, key: string, ability: string, rank: number|null, difficulty: number|null, ride: string, aboard: string, lit: boolean, sail: boolean, skull: boolean, bolt: boolean, next: number, own: number, mod: number, done: boolean, last: number|null, test: string, hist: Record<string, number>, out: Out|null}} Row
 * side: "" for one who is not in it; rank: null where none is listed; ride: who leads the group they are in; aboard: the vehicle they are on;
 * lit: whether others may join them as a group; sail: whether they are a vehicle; skull and bolt: marked for the rules that say so;
 * next: what makes the next test harder; own: what helps it; mod: what the GM adds this turn; last: what the last test beat its Difficulty by; hist: that, by round
 */
/** @typedef {{id: string, text: string, won: boolean, does: ""|"harder"|"own", by: number}} Act something else done on this turn: its card, whether it worked, and what it does here */
/** @typedef {{key: string, data: Record<string, string|number>}} Said a line to show, by its key in the lang file */
/** @typedef {{what: "stay", id: string}|{what: "scatter"}|{what: "fight"}} Ask what the GM has to say before it goes on */
/** @typedef {import("./chase-rules.mjs").Kind} Kind */
/** @typedef {{rules: Rule[], rows: Pick<Row, "id"|"side"|"skull">[]}} Two how two sides stood when the setup was turned to one */
/**
 * @typedef {{kind: Kind, one: boolean, two: Two|null, round: number, rules: Rule[], both: boolean, from: number, up: string|null, begun: boolean, more: number, acts: Act[], used: Record<string, string>, ask: Ask|null, fight: ""|Side|"none", choices: Record<string, string>, said: Said[], rows: Row[], over: string[]|null, made: Record<Side, number>, dry: Side[], open: boolean, led: boolean}} Contest
 * one: whether it is set up with everyone on one side, "b"; two: what it goes back to when it is turned to two again; round: 0 while it is set up; both: whether it began with someone on each side, so that a side wins once nobody is left on the other; from: the round leads count from;
 * more: other things done with no card; used: each side's Investigative point this round; fight: who won, where it ended in one;
 * choices: what each of the losers does, by row; over: the winners; made: the tests each side made; dry: whose points were gone after the last;
 * open: the GM has the pen on (chase-edit.mjs), and nothing goes on or ends until it is off; led: whether leads counted when the pen went on
 */

/** @type {Omit<Contest, "rows">} */
const BLANK = { kind: "chase", one: false, two: null, round: 0, rules: [], both: false, from: 1, up: null, begun: false, more: 0, acts: [], used: {}, ask: null, fight: "", choices: {}, said: [], over: null, made: { a: 0, b: 0 }, dry: [], open: false, led: false };

/** @type {Row} */
const PERSON = { id: "", name: "", uuid: "", foe: false, side: "", key: "", ability: "", rank: null, difficulty: null, ride: "", aboard: "", lit: false, sail: false, skull: false, bolt: false, next: 0, own: 0, mod: 0, done: false, last: null, test: "", hist: {}, out: null };

/**
 * A chase made whole from whatever was stored.
 * @param {any} c
 * @returns {Contest}
 */
export const contestFrom = (c) => ({ ...BLANK, ...c, kind: c?.kind === "contest" ? "contest" : "chase", rules: rulesFrom(c?.rules), rows: (Array.isArray(c?.rows) ? c.rows : []).map((/** @type {any} */ r) => ({ ...PERSON, ...r, out: r?.out && typeof r.out === "object" ? r.out : null })) });

export const rowOf = (/** @type {Contest} */ c, /** @type {string|null} */ id) => c.rows.find((r) => r.id === id);

/**
 * Those of one name told apart by a number after it.
 * @template {{name: string}} T
 * @param {T[]} rows
 * @returns {T[]}
 */
export function toldApart(rows) {
  /** @type {Map<string, number>} */
  const seen = new Map();
  const taken = new Set(rows.map((r) => r.name));
  return rows.map((r) => {
    if (rows.filter((x) => x.name === r.name).length === 1) return r;
    let n = seen.get(r.name) ?? 0;
    do n += 1; while (taken.has(`${r.name} ${n}`));
    seen.set(r.name, n);
    return { ...r, name: `${r.name} ${n}` };
  });
}

/** Whether someone is still in it. */
export const isIn = (/** @type {Row} */ r) => Boolean(r.side) && !r.out;

/** Whether each side has someone in it. */
export const bothSides = (/** @type {{rows: Row[]}} */ { rows }) => SIDES.every((side) => rows.some((r) => isIn(r) && r.side === side));

/** Whether it has one side alone: as it is set up, or as it began. */
export const isOne = (/** @type {Contest} */ c) => c.kind === "chase" && (c.round ? !c.both : c.one);

/** Everyone together on one side, and how the two stood kept beside it. */
const toOne = (/** @type {Contest} */ c) => ({
  ...c, one: true, two: { rules: c.rules, rows: c.rows.map(({ id, side, skull }) => ({ id, side, skull })) }, rules: forOne(c.rules),
  rows: c.rows.map((r) => (r.side ? { ...r, side: /** @type {const} */ ("b"), skull: false } : r)),
});

/** Two sides as they stood. Whoever had none then waits outside: nobody's side is guessed. */
function toTwo(/** @type {Contest} */ c) {
  const had = c.two?.rules ?? [];
  // of the rules that held for everyone, one taken out since is gone, and what was typed over holds
  const stay = had.filter((x) => needsTwo(x) || ruleIn(c.rules, x.rule, "all")).map((x) => (!needsTwo(x) && lends(had, x.rule) === x ? { ...x, ...ruleIn(c.rules, x.rule, "all"), on: x.on } : x));
  return {
    ...c, one: false, two: null, rules: [...stay, ...c.rules.filter((x) => !had.some((y) => y.rule === x.rule))],
    rows: c.rows.map((r) => {
      const was = r.side ? c.two?.rows.find((x) => x.id === r.id) : null;
      return { ...r, side: was?.side ?? /** @type {const} */ (""), skull: was?.skull ?? false };
    }),
  };
}

/**
 * Set up for everyone on one side, as in a race, or for two sides again.
 * @param {Contest} c
 * @param {boolean} one
 * @returns {Contest}
 */
export function sided(c, one) {
  if (c.round || c.kind === "contest" || c.one === one) return c;
  return one ? toOne(c) : toTwo(c);
}

/** Whether a contest has a side nobody was ever put on: that is no win for the other. */
export const isShort = (/** @type {Contest} */ c) => c.kind === "contest" && !SIDES.every((side) => c.rows.some((r) => r.side === side));

/**
 * @param {Contest} c
 * @param {(r: Row) => boolean} which
 * @param {(r: Row) => Partial<Row>} change
 * @returns {Contest}
 */
const each = (c, which, change) => ({ ...c, rows: c.rows.map((r) => (which(r) ? { ...r, ...change(r) } : r)) });

/** The row that makes the test for this one: itself, the vehicle they are aboard, or who leads the group. */
export const leadOf = (/** @type {Contest} */ c, /** @type {string} */ id) => {
  const on = rowOf(c, id)?.aboard || id;
  return rowOf(c, on)?.ride || on;
};

/** A group still in it, by any of them: the one who tests first, then those who pay to go along. */
export const crewOf = (/** @type {Contest} */ c, /** @type {string} */ id) => {
  const lead = leadOf(c, id);
  return c.rows.filter((r) => isIn(r) && (r.id === lead || r.ride === lead)).sort((x, y) => Number(y.id === lead) - Number(x.id === lead));
};

/** Those aboard a vehicle, still in it. */
export const aboardOf = (/** @type {Contest} */ c, /** @type {string} */ id) => c.rows.filter((r) => isIn(r) && r.aboard === id);

/** Everyone one test is for: the group, and whoever is aboard any of it. */
export const allOf = (/** @type {Contest} */ c, /** @type {string} */ id) => crewOf(c, id).flatMap((r) => [r, ...aboardOf(c, r.id)]);

/** Whose Investigative point it is: a side's, and with one side alone each group's own (SotS p. 60). */
export const partyOf = (/** @type {Contest} */ c, /** @type {string} */ id) => (c.both ? (rowOf(c, id)?.side ?? "") : leadOf(c, id));

/** Whether this one goes first because they bolted. */
export const isBolting = (/** @type {Contest} */ c, /** @type {Row} */ r) => r.bolt && Boolean(ruleFor(c.rules, "bolt", r.side));

/** Whether nothing but how they stand in the list says which of two tests first. */
const ties = (/** @type {Contest} */ c, /** @type {Row} */ x, /** @type {Row} */ y) => isBolting(c, x) === isBolting(c, y) && x.rank === y.rank && x.foe === y.foe;

/**
 * Those who test, in the order they do: whoever bolts, then the lowest rank,
 * one with none before everyone, a foe first on a tie, and then as listed.
 * @param {Contest} c
 * @returns {Row[]}
 */
export const inOrder = (c) =>
  c.rows.filter((r) => isIn(r) && !r.ride && !r.aboard).sort((x, y) => Number(isBolting(c, y)) - Number(isBolting(c, x)) || (x.rank ?? -1) - (y.rank ?? -1) || Number(y.foe) - Number(x.foe));

const left = (/** @type {Contest} */ c, /** @type {Side} */ side) => inOrder(c).filter((r) => r.side === side);

/** How far ahead someone is: what every round that counts beat its Difficulty by, added up (SotS p. 60). */
export const leadBy = (/** @type {Contest} */ c, /** @type {Row} */ r) => Object.entries(r.hist).reduce((n, [round, by]) => n + (Number(round) >= c.from ? by : 0), 0);

/** Whether leads count for a side: a rule asks for them. */
export const leadsCount = (/** @type {Contest} */ c, /** @type {string} */ side) => Boolean(ruleIn(c.rules, "rounds", "all") ?? ruleFor(c.rules, "lead", side));

/** The best lead of a side; a lead is one's own or a group's, never added up over a side. */
export const bestLead = (/** @type {Contest} */ c, /** @type {Side} */ side) => Math.max(0, ...left(c, side).map((r) => leadBy(c, r)));

/** The lead that wins it for a side, 0 for none. */
export const leadToWin = (/** @type {Contest} */ c, /** @type {Side} */ side) => ruleFor(c.rules, "lead", side)?.n ?? 0;

/**
 * The leads that win a chase as one line, caught at its left end and away at
 * its right. A side that wins by its lead travels to its own end, from the
 * other one, or from between them where both do.
 * @param {Contest} c
 * @param {(all: number) => number} stepOf how far apart the numbers along a line of this length stand
 * @returns {{runs: {side: Side, n: number, from: number, long: number}[], ticks: {n: number, at: number}[]}|null} from, long and at: in parts of the line
 */
export function leadLine(c, stepOf) {
  const far = (/** @type {Side} */ side) => (leadToWin(c, side) > 0 && c.rows.some((r) => r.side === side) ? Math.max(leadToWin(c, side), bestLead(c, side)) : 0);
  const [low, high] = [far("b"), far("a")];
  const all = low + high;
  if (!all) return null;
  const spot = (/** @type {number} */ x) => (low + x) / all;
  const step = stepOf(all);
  // the numbers of one side's way, one too near its end giving way to the end's own
  const along = (/** @type {number} */ end) => [...Array.from({ length: Math.floor(end / step) }, (_, i) => (i + 1) * step).filter((x) => end - x > step / 2), ...(end ? [end] : [])];
  const runs = SIDES.filter((side) => far(side)).map((side) => {
    const n = bestLead(c, side);
    return { side, n, from: spot(side === "b" ? -n : 0), long: n / all };
  });
  return { runs, ticks: [...along(low).map((x) => ({ n: x, at: spot(-x) })), { n: 0, at: spot(0) }, ...along(high).map((x) => ({ n: x, at: spot(x) }))] };
}

/** How many other things were done this turn: those with a card, and those the GM counts. */
export const otherActs = (/** @type {Contest} */ c) => Math.max(0, c.acts.length + c.more);

/**
 * What makes up the Difficulty of the one who is up, after where it starts.
 * @param {Contest} c
 * @param {string} id
 * @param {(r: Row) => boolean} pays whether someone has the points to go along
 * @param {number} raise what each who has not adds
 * @returns {{key: "acts"|"next"|"cannot"|"mod"|"own", n: number, name?: string}[]} own: below 0, as it helps
 */
export function partsOf(c, id, pays, raise) {
  const r = rowOf(c, id);
  if (!r) return [];
  const act = ruleFor(c.rules, "act", r.side);
  const acts = c.up === id && act?.of === "test" ? otherActs(c) * (act.n ?? 0) : 0;
  return [
    ...(acts ? [{ key: /** @type {const} */ ("acts"), n: acts }] : []),
    ...(r.next ? [{ key: /** @type {const} */ ("next"), n: r.next }] : []),
    ...(raise ? crewOf(c, id).filter((x) => x.id !== id && !pays(x)).map((x) => ({ key: /** @type {const} */ ("cannot"), n: raise, name: x.name })) : []),
    ...(r.mod ? [{ key: /** @type {const} */ ("mod"), n: r.mod }] : []),
    ...(r.own ? [{ key: /** @type {const} */ ("own"), n: -r.own }] : []),
  ];
}

const say = (/** @type {Contest} */ c, /** @type {string} */ key, /** @type {Record<string, string|number>} */ data = {}) => ({ ...c, said: [...c.said, { key, data }] });

/** The turn of another begins: nothing else has been done on it yet. */
const turn = (/** @type {Contest} */ c, /** @type {string|null} */ id) => each({ ...c, up: id, more: 0, acts: [] }, (r) => r.id === c.up, () => ({ mod: 0 }));

/** @param {Contest} c */
const begin = (c) => turn(c, inOrder(c)[0]?.id ?? null);

/** Whether a round is about to start: nobody has tested or done anything else in it. */
export const isFresh = (/** @type {Contest} */ c) => !c.over && !c.ask && !c.begun && Boolean(c.up) && !otherActs(c);

/** Its first turn. */
export const started = (/** @type {Contest} */ c) => begin({ ...c, two: null, both: bothSides(c), round: 1, from: 1 });

/** Someone is out of it who was marked to be defeated. */
const isDown = (/** @type {Row} */ r) => r.skull && Boolean(r.out);

/**
 * Whether one condition of a side's way to win is met.
 * @param {Contest} c
 * @param {Side} side
 * @param {Rule|null} rule null: nobody is left on the other side
 * @param {boolean} rounded a round has just ended
 */
function isMet(c, side, rule, rounded) {
  const other = otherSide(side);
  if (!rule) return !c.rows.some((r) => isIn(r) && r.side === other);
  if (rule.rule === "lead") return Boolean(rule.n) && bestLead(c, side) >= Number(rule.n);
  if (rule.rule === "rounds") return c.round >= (lastRound(c) ?? Infinity) + (rounded ? 0 : 1);
  if (rule.rule === "pool") return c.dry.includes(other);
  const marked = c.rows.filter((r) => r.side === other && r.skull);
  return marked.length > 0 && marked.filter(isDown).length >= Math.min(rule.n ?? marked.length, marked.length);
}

/** The side that has won, or null; rounded: a round has just ended. */
const sideWon = (/** @type {Contest} */ c, /** @type {boolean} */ rounded) => SIDES.find((side) => left(c, side).length && waysOf(c.rules, side, c.both).some((way) => way.every((x) => isMet(c, side, x, rounded)))) ?? null;

/** Whose points are gone though they have not lost, as someone marked among them still stands; or null. */
export function stillStands(/** @type {Contest} */ c) {
  if (c.over) return null;
  for (const side of SIDES) {
    if (!left(c, side).length) continue;
    const way = waysOf(c.rules, side, c.both).find((w) => w.some((x) => x?.rule === "pool" && isMet(c, side, x, false)) && w.some((x) => x?.rule === "foe" && !isMet(c, side, x, false)));
    if (way) return { side: otherSide(side), who: c.rows.filter((r) => r.side === otherSide(side) && r.skull && isIn(r)) };
  }
  return null;
}

/** The last round there is, or none. */
export const lastRound = (/** @type {Contest} */ c) => {
  const limit = ruleIn(c.rules, "rounds", "all");
  return limit?.n ? limit.since + limit.n - 1 : null;
};

/**
 * The winners, or null while it goes on.
 * @param {Contest} c
 * @param {boolean} [rounded] a round has just ended
 * @returns {string[]|null}
 */
export function winners(c, rounded = false) {
  const units = inOrder(c);
  const all = (/** @type {Row[]} */ list) => list.flatMap((r) => allOf(c, r.id).map((x) => x.id));
  if (!units.length) return [];
  const side = sideWon(c, rounded);
  if (side) {
    const mine = units.filter((r) => r.side === side);
    // with one side alone each is against the others: the lead is whose it is
    return all(c.both ? mine : mine.filter((r) => leadBy(c, r) === bestLead(c, side)));
  }
  if (!rounded || !endsAlone(c.rules, c.both) || c.round < (lastRound(c) ?? Infinity)) return null;
  const most = Math.max(...units.map((r) => leadBy(c, r)));
  return all(units.filter((r) => leadBy(c, r) === most));
}

/** Those the other side beat by so much this round are out of it, once everyone has tested. */
function beaten(/** @type {Contest} */ c) {
  let now = c;
  for (const side of SIDES) {
    const by = ruleFor(c.rules, "beat", side)?.n;
    const best = Math.max(...left(c, otherSide(side)).filter((r) => r.done && r.last !== null).map((r) => r.last ?? 0));
    if (!by || best === -Infinity) continue;
    const why = side === "a" ? "caught" : "lost";
    for (const r of left(c, side).filter((x) => x.done && x.last !== null && best - x.last >= by)) now = say(drop(now, r.id, why), `Now.${why}`, { names: namesOf(crewOf(c, r.id)) });
  }
  return now;
}

/**
 * Goes on to whoever is next, the next round, or the end. The one who is up
 * stays up while they have not tested.
 * @param {Contest} c
 * @returns {Contest}
 */
export function settle(c) {
  if (c.open) return c;
  const won = winners(c);
  if (won) return { ...turn(c, null), ask: null, over: won };
  const now = c.over ? { ...c, over: null, fight: /** @type {const} */ ("") } : c;
  if (now.ask) return now;
  const units = inOrder(now);
  if (units.some((r) => r.id === now.up && !r.done)) return now;
  const next = units.find((r) => !r.done);
  if (next) return turn(now, next.id);
  const after = beaten(now);
  const last = winners(after, true);
  if (last) return { ...turn(after, null), over: last };
  return begin(each({ ...after, round: after.round + 1, begun: false, used: {} }, () => true, () => ({ done: false })));
}

/** On nobody's test but their own from the next round on, with the lead they had so far. */
const onOwn = (/** @type {Row|undefined} */ was) => ({ ride: "", aboard: "", done: true, last: null, hist: { ...was?.hist } });

/**
 * A group is out of it. Whoever was aboard a vehicle in it goes on alone.
 * @param {Contest} c
 * @param {string} id
 * @param {Why} why
 * @param {string} [by]
 */
function drop(c, id, why, by) {
  const crew = new Set(crewOf(c, id).map((r) => r.id));
  const lead = rowOf(c, leadOf(c, id));
  const freed = each(c, (r) => isIn(r) && crew.has(r.aboard), () => onOwn(lead));
  return each(freed, (r) => crew.has(r.id), () => ({ out: { round: c.round, why, ...(by ? { by } : {}) } }));
}

/** What leaving it is called, by who does and whether anyone is after them. */
export const whyOut = (/** @type {Contest} */ c, /** @type {Row} */ r) => {
  if (!c.both || c.kind === "contest") return /** @type {const} */ ("out");
  return /** @type {Why} */ (r.side === "a" ? "caught" : "behind");
};

export const namesOf = (/** @type {Row[]} */ rows) => rows.map((r) => r.name).join(", ");

/**
 * What the other things a test won do: for the one who tested, or against the other side.
 * @param {Contest} c as it stood before the test
 * @param {Contest} after
 * @param {Row} row whose test it was
 * @returns {Contest}
 */
function acted(c, after, row) {
  let now = after;
  for (const act of c.acts) {
    if (!act.won || !act.does || !act.by) continue;
    const own = act.does === "own";
    if (own) now = each(now, (r) => r.id === row.id, (r) => ({ own: r.own + act.by }));
    else now = each(now, (r) => isIn(r) && !r.ride && !r.aboard && partyOf(c, r.id) !== partyOf(c, row.id), (r) => ({ next: r.next + act.by }));
    now = say(now, own ? "Eased" : "Hindered", { name: row.name, n: act.by, what: act.text });
  }
  return now;
}

/**
 * The test of whoever is up: by how much it beat its Difficulty, below 0 a failure.
 * @param {Contest} c
 * @param {string} id
 * @param {number} by
 * @param {{test?: string, point?: string, dry?: Side[]}} [with] dry: whose points are gone by now; test: its card; point: the Investigative ability a point went from
 * @returns {Contest}
 */
export function tested(c, id, by, { test = "", point = "", dry = [] } = {}) {
  const row = rowOf(c, id);
  if (!row?.side || c.over || c.ask || c.up !== id || (c.open && row.done)) return c;
  const failed = by < 0;
  const crew = namesOf(crewOf(c, id));
  /** @type {Contest} */
  let now = { ...c, begun: true, dry, made: { ...c.made, [row.side]: c.made[row.side] + 1 }, said: [], used: point ? { ...c.used, [partyOf(c, id)]: point } : c.used };
  now = each(now, (r) => r.id === id, (r) => ({ done: true, last: by, test, next: 0, own: 0, mod: 0, hist: failed ? r.hist : { ...r.hist, [c.round]: int(r.hist[c.round]) + by } }));
  now = acted(c, say(now, failed ? "Failed" : "Beat", { names: crew, n: Math.abs(by) }), row);
  if (!failed || !ruleFor(c.rules, "fail", row.side)) return settle(now);
  const why = whyOut(now, row);
  now = say(drop(now, id, why), `Now.${why}`, { names: crew });
  // others still run, and someone may stay with the one who was caught
  if (why === "caught" && !winners(now) && left(now, "a").length) return { ...turn(now, null), ask: { what: "stay", id } };
  return settle(now);
}

/**
 * A test that was made, raised once it had counted: the lead it gave grows, and a chase it ended by leads is judged again.
 * @param {Contest} c
 * @param {string} test its card
 * @param {number} n
 * @returns {Contest}
 */
export function raised(c, test, n) {
  const row = c.rows.find((r) => test && r.test === test && !r.out && r.last !== null);
  if (!row) return c;
  const round = Object.keys(row.hist).at(-1) ?? String(c.round);
  const next = each(c, (r) => r.id === row.id, (r) => ({ last: Number(r.last) + n, hist: { ...r.hist, [round]: (r.hist[round] ?? 0) + n } }));
  if (!c.over) return settle(next);
  return { ...next, over: (c.fight ? null : winners(next, true)) ?? c.over };
}

/**
 * The GM's word that someone is out of it.
 * @param {Contest} c
 * @param {string} id
 * @param {Why} why
 * @returns {Contest}
 */
export function placed(c, id, why) {
  const row = rowOf(c, id);
  if (!row) return c;
  const out = { out: { round: c.round, why } };
  return settle(row.ride || row.aboard ? each(alone(c, id), (r) => r.id === id, () => out) : drop(alone(c, id), id, why));
}

/**
 * Takes someone off whoever they go with, with the lead they had together. Those who went with them go on under the next one.
 * @param {Contest} c
 * @param {string} id
 * @returns {Contest}
 */
export function alone(c, id) {
  const row = rowOf(c, id);
  if (!row) return c;
  const lead = rowOf(c, leadOf(c, id));
  if (row.ride || row.aboard) return each(c, (r) => r.id === id, () => ({ ride: "", aboard: "", done: Boolean(lead?.done), hist: { ...lead?.hist }, last: lead?.last ?? null }));
  const first = c.rows.find((r) => r.ride === id && isIn(r));
  if (!first) return c;
  return each(c, (r) => r.id === first.id || r.ride === id, (r) => (r.id === first.id ? { ride: "", lit: true, done: row.done, last: row.last, hist: { ...row.hist } } : { ride: first.id }));
}

/** Parts a group, each on their own test with the lead they had together; pressed on one alone, others may join them, or no longer. */
export function litOr(/** @type {Contest} */ c, /** @type {string} */ id) {
  const crew = crewOf(c, id);
  const now = crew.slice(1).reduce((x, r) => alone(x, r.id), c);
  return each(now, (r) => crew.some((x) => x.id === r.id), (r) => ({ lit: crew.length === 1 && !r.lit }));
}

/** The test and the lead of one who led, taken over by the one who does now: that costs what any other action does (SotS p. 59). */
function takenOver(/** @type {Contest} */ c, /** @type {Row} */ was, /** @type {string} */ id) {
  const act = c.round && !was.done ? ruleFor(c.rules, "act", was.side) : null;
  const raise = act?.of === "test" ? (act.n ?? 0) : 0;
  const now = each(c, (r) => r.id === id, (r) => ({ ride: "", lit: true, done: was.done, last: was.last, hist: { ...was.hist }, next: was.next + raise, own: was.own, difficulty: r.difficulty ?? was.difficulty }));
  return each({ ...now, up: now.up === was.id ? id : now.up }, (r) => r.id === was.id || r.ride === was.id, (r) => ({ ride: id, ...(r.id === was.id ? { lit: false, next: 0, own: 0 } : {}) }));
}

/** Someone goes with a group from now on, or, dropped on who leads it, leads it themselves. */
function joined(/** @type {Contest} */ c, /** @type {Row} */ row, /** @type {Row} */ onto) {
  const lead = leadOf(c, onto.id);
  if (row.ride === lead && onto.id === lead) return takenOver(c, onto, row.id);
  if (row.ride === lead || row.id === lead) return c;
  const crew = new Set(aboardOf(c, row.id).map((r) => r.id));
  return each(alone(c, row.id), (r) => r.id === row.id || crew.has(r.id), (r) => (r.id === row.id ? { side: onto.side, out: null, ride: lead, lit: false } : { side: onto.side }));
}

/** Someone comes to stand by another of the same side: aboard the vehicle there, along with the group there, or alone. */
function landed(/** @type {Contest} */ c, /** @type {Row} */ me, /** @type {Row} */ at) {
  const { id, side } = me;
  const vessel = vesselOf(c, at);
  const carries = aboardOf(c, id).length > 0 || (me.sail && Boolean(ruleFor(c.rules, "sail", side)));
  if (vessel && !carries && vessel.id !== id) {
    const lead = rowOf(c, leadOf(c, vessel.id));
    return each(alone(c, id), (r) => r.id === id, () => ({ aboard: vessel.id, lit: false, ...(c.round ? { done: Boolean(lead?.done) } : {}) }));
  }
  const lit = rowOf(c, leadOf(c, at.id))?.lit;
  return ruleFor(c.rules, "link", side) && lit ? joined(c, me, vessel ?? at) : alone(c, id);
}

/** Whether someone may not be dropped on another, who goes with them. */
const goesWith = (/** @type {Row|undefined} */ on, /** @type {string} */ id) => Boolean(on && (on.aboard === id || (on.ride === id && !isIn(on))));

/**
 * Someone dropped on a box or on another: "" takes them out of it, a side puts them in. On
 * a vehicle, or on one of those aboard it, they go aboard; on someone others may
 * join, they go along with them. While it runs, whoever comes in tests from the next round.
 * @param {Contest} c
 * @param {string} id
 * @param {{to: Box, onto?: string}} where onto: whom they were dropped on
 * @returns {Contest}
 */
export function dropped(c, id, { to, onto = "" }) {
  const row = rowOf(c, id);
  const on = onto && onto !== id ? rowOf(c, onto) : undefined;
  if (!row || goesWith(on, id)) return c;
  const side = on && isIn(on) ? on.side : to;
  if (!side) return isIn(row) ? leaves(c, row) : c;
  const came = !isIn(row) && c.round ? { done: true, last: null } : {};
  const inside = near(isIn(row) && row.side === side ? c : comesTo(c, row, side), id, on?.id);
  const now = each(inside, (r) => r.id === id, () => came);
  const me = /** @type {Row} */ (rowOf(now, id));
  const at = on ? rowOf(now, on.id) : undefined;
  return done(at?.side === side ? landed(now, me, at) : alone(now, id));
}

/** The vehicle someone is, or is aboard of, where vehicles are allowed. */
const vesselOf = (/** @type {Contest} */ c, /** @type {Row} */ r) => {
  if (!ruleFor(c.rules, "sail", r.side)) return undefined;
  return r.sail ? r : rowOf(c, r.aboard);
};

/** While it is set up nothing is settled; once it runs, whoever is next goes on. */
const done = (/** @type {Contest} */ c) => (c.round ? settle(c) : c);

/** In a box, on the side it is; whoever is aboard comes along. */
const comesTo = (/** @type {Contest} */ c, /** @type {Row} */ row, /** @type {Side} */ side) => {
  const crew = new Set([row.id, ...aboardOf(c, row.id).map((r) => r.id)]);
  return each(alone(c, row.id), (r) => crew.has(r.id), () => ({ side, out: null }));
};

/** Listed right behind someone: that is the order those on a tie test in. */
function near(/** @type {Contest} */ c, /** @type {string} */ id, /** @type {string|undefined} */ onto) {
  const row = /** @type {Row} */ (rowOf(c, id));
  const rest = c.rows.filter((r) => r.id !== id);
  const at = rest.findIndex((r) => r.id === onto);
  return { ...c, rows: at === -1 ? [...rest, row] : rest.toSpliced(at + 1, 0, row) };
}

/** Taken out of it: while it is set up as if never in it, with whoever was aboard. */
function leaves(/** @type {Contest} */ c, /** @type {Row} */ row) {
  if (c.round) return placed(c, row.id, whyOut(c, row));
  const crew = new Set([row.id, ...aboardOf(c, row.id).map((r) => r.id)]);
  return each(alone(c, row.id), (r) => crew.has(r.id), () => ({ side: "", ride: "", aboard: "", lit: false }));
}

/** Nobody goes with another where the rule that lets them is gone, or on another side, or with one who is out. */
export const tidied = (/** @type {Contest} */ c) => c.rows.reduce((now, { id }) => {
  const r = /** @type {Row} */ (rowOf(now, id));
  const with_ = r.ride || r.aboard;
  if (!with_) return now;
  const on = rowOf(now, with_);
  const may = on && isIn(on) && on.side === r.side && ruleFor(now.rules, r.ride ? "link" : "sail", r.side) && (r.ride || on.sail);
  return may || !isIn(r) ? now : alone(now, id);
}, c);

/** Whether someone may go now: of those who tie with whoever is up. */
export const mayGo = (/** @type {Contest} */ c, /** @type {Row} */ r) => {
  const up = rowOf(c, c.up);
  return Boolean(up && up.id !== r.id && !c.over && !c.ask && !otherActs(c) && isIn(r) && !r.ride && !r.aboard && !r.done && ties(c, up, r));
};

/**
 * The GM lets one of those who tie go now; they go first from here on.
 * @param {Contest} c
 * @param {string} id
 * @returns {Contest}
 */
export function goesNow(c, id) {
  const row = rowOf(c, id);
  return row && mayGo(c, row) ? turn({ ...c, rows: [row, ...c.rows.filter((r) => r !== row)] }, row.id) : c;
}

/**
 * Who stays with the one just caught; "" for nobody.
 * @param {Contest} c
 * @param {string} id
 * @returns {Contest}
 */
export function stays(c, id) {
  if (c.ask?.what !== "stay") return c;
  const caught = c.ask.id;
  return settle({ ...(id ? drop(c, id, "with", caught) : c), ask: null });
}

/**
 * The quarry scatters, and whoever nobody follows gets away.
 * @param {Contest} c
 * @param {string[]} followed
 * @returns {Contest}
 */
export function scattered(c, followed) {
  const gone = left(c, "a").filter((r) => !followed.includes(r.id));
  const now = gone.reduce((x, r) => aboardOf(x, r.id).reduce((y, on) => each(y, (z) => z.id === on.id, () => ({ aboard: "", out: { round: c.round, why: /** @type {const} */ ("away") } })), drop(x, r.id, "away")), { ...c, ask: null, said: [] });
  return settle(gone.length ? say(now, "Now.away", { names: namesOf(gone.flatMap((r) => allOf(c, r.id))) }) : now);
}

/** Those who lost a chase, and so say what they do: the caught, else whoever pursued. */
export const losersOf = (/** @type {Contest} */ c) => {
  if (!c.both || c.kind === "contest") return [];
  const caught = c.rows.filter((r) => r.side === "a" && r.out?.why === "caught");
  return caught.length ? caught : c.rows.filter((r) => r.side === "b");
};

/** One of the losers does this, or, asked again, has not said. */
export const chose = (/** @type {Contest} */ c, /** @type {string} */ id, /** @type {string} */ what) => (c.over && losersOf(c).some((r) => r.id === id) ? { ...c, choices: { ...c.choices, [id]: c.choices[id] === what ? "" : what } } : c);

/** It ends where it stands, by the leads so far where they count, else with everyone still in it. */
export const ended = (/** @type {Contest} */ c, /** @type {""|Side|"none"} */ fight = "") => {
  const all = c.rows.filter(isIn).map((r) => r.id);
  const last = lastRound(c);
  const byLead = () => (last ? winners({ ...c, round: last }, true) : null);
  return { ...turn(c, null), ask: null, fight, over: fight === "a" || fight === "b" ? c.rows.filter((r) => isIn(r) && r.side === fight).map((r) => r.id) : ((fight ? null : byLead()) ?? all) };
};

/** The points a test gives back to who made it: after so many tests of a side, so many times. c: as it stood before it, next: after it. */
export function givesBack(/** @type {Contest} */ c, /** @type {Contest} */ next, /** @type {string} */ id) {
  const side = rowOf(c, id)?.side;
  const rule = side ? ruleFor(c.rules, "back", side) : null;
  if (!side || !rule?.n || !rule.tests || next.over || next.made[side] === c.made[side]) return 0;
  const made = next.made[side];
  return made % rule.tests === 0 && made / rule.tests <= (rule.times ?? 0) ? rule.n : 0;
}

/** Whether several tied for the best lead at the end of the last round. */
export const isTie = (/** @type {Contest} */ c) => Boolean(c.over && lastRound(c) && !sideWon(c, true) && !c.fight && new Set(c.over.map((id) => leadOf(c, id))).size > 1);

/** A chase that ended in a tie runs one round more, for everyone still in it. */
export const oneMore = (/** @type {Contest} */ c) => begin(each({ ...c, over: null, begun: false, round: c.round + 1, rules: c.rules.map((x) => (x.rule === "rounds" ? { ...x, n: c.round + 2 - x.since } : x)), used: {}, said: [] }, () => true, () => ({ done: false })));

/** The GM writes a lead: what it differs by goes to the last round that counted. */
export const leadSet = (/** @type {Contest} */ c, /** @type {string} */ id, /** @type {number} */ lead) =>
  settle(each(c, (r) => r.id === id, (r) => {
    const round = String(Math.max(c.from, ...Object.keys(r.hist).map(Number)));
    return { hist: { ...r.hist, [round]: (r.hist[round] ?? 0) + Math.max(0, lead) - leadBy(c, r) } };
  }));

/** Whether any rule counts leads. */
export const counts = (/** @type {Contest} */ c) => c.rules.some((x) => x.rule === "lead" || x.rule === "rounds");

/** Leads that nothing counted until now start at 0 with the rule that does; one taken out and put back under the pen finds them as they were. */
export const counting = (/** @type {Contest} */ was, /** @type {Contest} */ now) => {
  const kept = now.open && now.led;
  return counts(now) && !counts(was) && !kept && now.round ? { ...now, from: now.round } : now;
};

/**
 * The GM's changes to its rules, and what follows from them for who goes with whom and for who has won.
 * @param {Contest} c
 * @param {Rule[]} rules
 * @returns {Contest}
 */
export const ruled = (c, rules) => (rules === c.rules ? c : done(counting(c, tidied({ ...c, rules }))));

/**
 * What the GM types into a rule. While it is set up an empty box waits to be
 * filled; once it runs, a number it can't have changes nothing: none at all,
 * or fewer rounds than there have been. No rule but a Difficulty can say 0.
 * @param {Contest} c
 * @param {{rule: string, on: string}} at
 * @param {import("./chase-rules.mjs").Field|"join"} field
 * @param {string|number|null} typed
 * @returns {Contest}
 */
export function typedIn(c, at, field, typed) {
  const has = c.rules.find((x) => x.rule === at.rule && x.on === at.on);
  const value = typed === 0 && at.rule !== "diff" ? null : typed;
  const least = has?.rule === "rounds" ? c.round - has.since + 1 : 0;
  if (!has || (c.round && (value === null || (typeof value === "number" && value < least)))) return c;
  return ruled(c, ruleSet(c.rules, at, { [field]: value }));
}

/** The GM takes a locked "and" or "or" in hand, as it stands, or gives it back. */
export const byHand = (/** @type {Contest} */ c, /** @type {{rule: string, on: string}} */ at, /** @type {boolean} */ hand) => ruled(c, c.rules.map((x) => (x.rule === at.rule && x.on === at.on ? { ...x, hand, join: hand ? joinOf(c.rules, x, bothSides(c)).join : "" } : x)));
