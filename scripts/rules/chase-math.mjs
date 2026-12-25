/**
 * How a chase, a race and a contest of two sides go: who tests next, who goes
 * together, who is out, how far ahead each racer is, and when it ends.
 * - A chase: round by round, lowest rank first across both sides, until a side
 *   has no one left in it.
 *   Between two pools (a battle at sea, say) nobody falls out by failing: each
 *   side wins by a lead, or once the other's pool is empty.
 * - A race: so many rounds; what each beats its Difficulty by is its lead.
 * - A contest: turn by turn, until one side fails.
 * Those who go together make one test: the row the others ride with makes it.
 * Pure, so the unit tests check it without Foundry.
 */

/** @typedef {"contest"|"chase"|"race"} Kind */
/** @typedef {"a"|"b"} Side "a" runs, or is one side; "b" pursues, or is the other. A race has only "a". */
/** @typedef {"caught"|"behind"|"lost"|"away"|"left"|"with"|"out"} Why how someone left it: caught; fell behind; lost the trail; got away; was left behind; stayed with one who was caught; failed */
/** @typedef {{round: number, why: Why, by?: string}} Out by: the one they stayed with */
/**
 * @typedef {{id: string, name: string, uuid: string, foe: boolean, side: Side, key: string, ability: string, rank: number|null, difficulty: number, ride: string, next: number, own: number, extra: number, had: number, mod: number, done: boolean, last: number|null, test: string, hist: Record<string, number>, kept: Record<string, {extra: number, had: number, rank: number|null}>, out: Out|null}} Row
 * rank: null where a foe has none listed; ride: the row they go with; next: what makes the next test harder; own: what helps it;
 * extra: what is left of the boost to its ability; had: how much that was; mod: what the GM adds this turn; last: what the last test beat its Difficulty by; hist: that, by round;
 * kept: what stood on an ability they tested before, by its key, for when they go back to it
 */
/** @typedef {{id: string, text: string, won: boolean, does: ""|"harder"|"own", by: number}} Act something else done on this turn: its card, whether it worked, and what it does here */
/** @typedef {{key: string, data: Record<string, string|number>}} Said a line to show, by its key in the lang file */
/** @typedef {{what: "stay", id: string}|{what: "scatter"}|{what: "fight"}} Ask what the GM has to say before it goes on */
/** @typedef {{wins: ""|"empty"|"lead", at: number, beaten?: string}} Wins how a side of a chase wins: "" when nobody is left on the other; empty: when the other's pool is; lead: at a lead of so many; beaten: who of the other side has to be out of it as well */
/** @typedef {{of: Side, after: number, to: Side, n: number}} Back after so many tests of one side, 0 for never, a side gets points back */
/**
 * @typedef {{kind: Kind, round: number, rounds: number, goal: number, trail: number, act: number, where: ""|"test"|"act", bolt: string, up: string|null, begun: boolean, more: number, acts: Act[], used: Record<string, string>, locked: string[], ask: Ask|null, fight: ""|Side|"none", choices: Record<string, string>, said: Said[], rows: Row[], over: string[]|null, wins: Record<Side, Wins>, back: Back, made: Record<Side, number>, dry: ""|Side}} Contest
 * goal: the lead that wins a race at once, 0 for none; trail: how far a pursuer must be beaten to lose the trail, 0 for never;
 * act: what each other thing done adds, and `where` it is added; bolt: who bolts, and so goes first; more: other things done with no card;
 * used: each side's Investigative point this round; locked: those together who move as one; fight: who won, where it ended in one; choices: what each of the losers does, by row; over: the winners;
 * wins, back, made and dry: of a chase between two pools; made: the tests each side made; dry: whose pool was empty after the last
 */

/** @type {Omit<Contest, "rows"|"kind">} */
const BLANK = { round: 1, rounds: 1, goal: 0, trail: 0, act: 0, where: "test", bolt: "", up: null, begun: false, more: 0, acts: [], used: {}, locked: [], ask: null, fight: "", choices: {}, said: [], over: null, wins: { a: { wins: "", at: 0 }, b: { wins: "", at: 0 } }, back: { of: "b", after: 0, to: "b", n: 0 }, made: { a: 0, b: 0 }, dry: "" };

/** @type {Row} */
const PERSON = { id: "", name: "", uuid: "", foe: false, side: "a", key: "", ability: "", rank: null, difficulty: 0, ride: "", next: 0, own: 0, extra: 0, had: 0, mod: 0, done: false, last: null, test: "", hist: {}, kept: {}, out: null };

/**
 * A contest made whole from whatever was stored.
 * @param {any} c
 * @returns {Contest}
 */
export const contestFrom = (c) => ({ ...BLANK, kind: "chase", ...c, rows: (Array.isArray(c?.rows) ? c.rows : []).map((/** @type {any} */ r) => ({ ...PERSON, ...r, out: r?.out && typeof r.out === "object" ? r.out : null })) });

const rowOf = (/** @type {Contest} */ c, /** @type {string|null} */ id) => c.rows.find((r) => r.id === id);

/**
 * @param {Contest} c
 * @param {(r: Row) => boolean} which
 * @param {(r: Row) => Partial<Row>} change
 * @returns {Contest}
 */
const each = (c, which, change) => ({ ...c, rows: c.rows.map((r) => (which(r) ? { ...r, ...change(r) } : r)) });

/** The row that makes the test for this one: itself, or the one they go with. */
export const leadOf = (/** @type {Contest} */ c, /** @type {string} */ id) => rowOf(c, id)?.ride || id;

/** Everyone still in it who goes with this one, the one who tests first. */
export const crewOf = (/** @type {Contest} */ c, /** @type {string} */ id) => {
  const lead = leadOf(c, id);
  return c.rows.filter((r) => !r.out && (r.id === lead || r.ride === lead)).sort((x, y) => Number(y.id === lead) - Number(x.id === lead));
};

/** Whose Investigative point it is: a side's, and in a race each racer's own. */
export const partyOf = (/** @type {Contest} */ c, /** @type {string} */ id) => (c.kind === "race" ? leadOf(c, id) : (rowOf(c, id)?.side ?? ""));

const bolts = (/** @type {Contest} */ c, /** @type {Row} */ r) => c.kind === "chase" && Boolean(c.bolt) && rowOf(c, c.bolt)?.side === "a" && !rowOf(c, c.bolt)?.out && leadOf(c, c.bolt) === r.id;

/**
 * Those who test, in the order they do: whoever bolts, then the lowest rank,
 * a foe with none before everyone, a foe first on a tie, and then as listed.
 * @param {Contest} c
 * @returns {Row[]}
 */
export const inOrder = (c) =>
  c.rows.filter((r) => !r.out && !r.ride).sort((x, y) => Number(bolts(c, y)) - Number(bolts(c, x)) || (x.rank ?? -1) - (y.rank ?? -1) || Number(y.foe) - Number(x.foe));

/** Whether this one goes first because they bolted. */
export const isBolting = (/** @type {Contest} */ c, /** @type {string} */ id) => c.rows.some((r) => r.id === id && bolts(c, r));

const left = (/** @type {Contest} */ c, /** @type {Side} */ side) => inOrder(c).filter((r) => r.side === side);

/** How far ahead a racer is: what every round beat its Difficulty by, added up. */
export const leadBy = (/** @type {Row} */ r) => Object.values(r.hist).reduce((n, by) => n + by, 0);

/** Whether a chase is between two pools. */
export const isPooled = (/** @type {Contest} */ c) => c.kind === "chase" && Boolean(c.wins.a.wins || c.wins.b.wins);

const otherSide = (/** @type {Side} */ side) => /** @type {Side} */ (side === "a" ? "b" : "a");

/** A side's own lead: what each of its tests beat its Difficulty by, added up, as each racer's is (SotS p. 61), whatever the other side's is. */
export const sideLead = (/** @type {Contest} */ c, /** @type {Side} */ side) => c.rows.reduce((n, r) => n + (r.side === side && !r.ride ? leadBy(r) : 0), 0);

/**
 * The leads that win a chase as one line, caught at its left end and away at
 * its right. A side that wins by its lead travels to its own end, from the
 * other one, or from between them where both do. While nobody has said what
 * lead wins, there is no way to travel.
 * @param {Contest} c
 * @param {(all: number) => number} stepOf how far apart the numbers along a line of this length stand
 * @returns {{runs: {side: Side, n: number, from: number, long: number}[], ticks: {n: number, at: number}[]}|null} from, long and at: in parts of the line
 */
export function leadLine(c, stepOf) {
  const far = (/** @type {Side} */ side) => (c.wins[side].wins === "lead" && c.wins[side].at > 0 ? Math.max(c.wins[side].at, sideLead(c, side)) : 0);
  const [low, high] = [far("b"), far("a")];
  const all = low + high;
  if (c.kind !== "chase" || !all) return null;
  const spot = (/** @type {number} */ x) => (low + x) / all;
  const step = stepOf(all);
  // the numbers of one side's way, one too near its end giving way to the end's own
  const along = (/** @type {number} */ end) => [...Array.from({ length: Math.floor(end / step) }, (_, i) => (i + 1) * step).filter((x) => end - x > step / 2), ...(end ? [end] : [])];
  const runs = /** @type {const} */ (["b", "a"]).filter((side) => far(side)).map((side) => {
    const n = sideLead(c, side);
    return { side, n, from: spot(side === "b" ? -n : 0), long: n / all };
  });
  return { runs, ticks: [...along(low).map((x) => ({ n: x, at: spot(-x) })), { n: 0, at: spot(0) }, ...along(high).map((x) => ({ n: x, at: spot(x) }))] };
}

/** Who still stands though a side has emptied the other's pool, where it has to beat them as well; or null. */
export const stillStands = (/** @type {Contest} */ c, /** @type {Side} */ side) => (c.wins[side].wins === "empty" && c.dry === otherSide(side) ? (c.rows.find((r) => r.id === c.wins[side].beaten && !r.out) ?? null) : null);

/** The side that has won between two pools, or null. */
const pooledWinner = (/** @type {Contest} */ c) => /** @type {const} */ (["a", "b"]).find((s) => (c.wins[s].wins === "lead" && c.wins[s].at > 0 && sideLead(c, s) >= c.wins[s].at) || (c.wins[s].wins === "empty" && c.dry === otherSide(s) && !stillStands(c, s))) ?? null;

/**
 * What each of a racer's rounds started at, for the dots on its line; rounds that start at the same place share one.
 * @param {Contest} c
 * @param {Row} r
 * @returns {{at: number, rounds: number[]}[]}
 */
export function startsOf(c, r) {
  /** @type {Map<number, number[]>} */
  const by = new Map();
  let at = 0;
  for (let n = 1; n <= c.round; n++) {
    if (c.over && !(n in r.hist)) break;
    by.set(at, [...(by.get(at) ?? []), n]);
    if (!(n in r.hist)) break;
    at += r.hist[n];
  }
  return [...by].map(([start, rounds]) => ({ at: start, rounds }));
}

/** How many other things were done this turn: those with a card, and those the GM counts. */
export const otherActs = (/** @type {Contest} */ c) => Math.max(0, c.acts.length + c.more);

/**
 * What makes up the Difficulty of the one who is up, after where it starts.
 * @param {Contest} c
 * @param {string} id
 * @param {(r: Row) => boolean} pays whether someone has a point to go along
 * @param {number} raise what each who has none adds
 * @returns {{key: "acts"|"next"|"cannot"|"mod"|"own", n: number, name?: string}[]} own: below 0, as it helps
 */
export function partsOf(c, id, pays, raise) {
  const r = rowOf(c, id);
  if (!r) return [];
  const acts = c.up === id && c.where === "test" ? otherActs(c) * c.act : 0;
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

/**
 * Before anyone acts in a round, some go on to test another ability, and the
 * lowest rank goes first again. A boost stays with the ability it is for.
 * @param {Contest} c
 * @param {Record<string, {key: string, ability: string, rank: number|null}>} to by row
 * @returns {Contest}
 */
export function switched(c, to) {
  const goes = (/** @type {Row} */ r) => !r.out && Boolean(to[r.id]) && to[r.id].key !== r.key;
  if (!isFresh(c) || !c.rows.some(goes)) return c;
  return begin(each(c, goes, (r) => ({ ...to[r.id], ...(r.kept[to[r.id].key] ?? { extra: 0, had: 0 }), kept: { ...r.kept, [r.key]: { extra: r.extra, had: r.had, rank: r.rank } } })));
}

/** Its first turn. */
export const started = (/** @type {Contest} */ c) => begin(c);

/**
 * The winners, or null while it goes on.
 * @param {Contest} c
 * @param {boolean} [rounded] a round has just ended
 * @returns {string[]|null}
 */
export function winners(c, rounded = false) {
  const units = inOrder(c);
  const all = (/** @type {Row[]} */ list) => list.flatMap((r) => crewOf(c, r.id).map((x) => x.id));
  const side = isPooled(c) ? pooledWinner(c) : null;
  if (side) return all(units.filter((r) => r.side === side));
  if (c.kind !== "race") return left(c, "a").length && left(c, "b").length ? null : all(units);
  const most = Math.max(0, ...units.map(leadBy));
  if (units.length && !(rounded && c.round >= c.rounds) && !(c.goal && most >= c.goal)) return null;
  return all(units.filter((r) => leadBy(r) === most));
}

/**
 * Goes on to whoever is next, the next round, or the end. The one who is up
 * stays up while they have not tested.
 * @param {Contest} c
 * @returns {Contest}
 */
export function settle(c) {
  const ended = winners(c);
  if (ended) return { ...turn(c, null), ask: null, over: ended };
  const now = c.over ? { ...c, over: null, fight: /** @type {const} */ ("") } : c;
  if (now.ask) return now;
  const units = inOrder(now);
  if (units.some((r) => r.id === now.up && !r.done)) return now;
  const next = units.find((r) => !r.done);
  if (next) return turn(now, next.id);
  const last = winners(now, true);
  if (last) return { ...turn(now, null), over: last };
  return begin(each({ ...now, round: now.round + 1, begun: false, used: {} }, () => true, () => ({ done: false })));
}

/**
 * Everyone who goes with this one is out.
 * @param {Contest} c
 * @param {string} id
 * @param {Why} why
 * @param {string} [by]
 */
const drop = (c, id, why, by) => {
  const crew = new Set(crewOf(c, id).map((r) => r.id));
  return each(c, (r) => crew.has(r.id), () => ({ out: { round: c.round, why, ...(by ? { by } : {}) } }));
};

/** What failing does, by what it is and who failed. */
const failure = (/** @type {Contest} */ c, /** @type {Row} */ r) => {
  const failedWhy = () => {
    if (c.kind !== "chase") return "out";
    return r.side === "a" ? "caught" : "behind";
  };
  return /** @type {Why} */ (failedWhy());
};

export const namesOf = (/** @type {Row[]} */ rows) => rows.map((r) => r.name).join(", ");

/**
 * What the boosts a test won do: for the one who tested, or against the other side.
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
    else now = each(now, (r) => !r.out && !r.ride && partyOf(c, r.id) !== partyOf(c, row.id), (r) => ({ next: r.next + act.by }));
    now = say(now, own ? "Eased" : "Hindered", { name: row.name, n: act.by, what: act.text });
  }
  return now;
}

/**
 * The test of whoever is up: by how much it beat its Difficulty, below 0 a failure.
 * @param {Contest} c
 * @param {string} id
 * @param {number} by
 * @param {{test?: string, point?: string, extra?: number, dry?: ""|Side}} [with] dry: whose pool is empty by now; test: its card; point: the Investigative ability a point went from; extra: points of the boost that it took
 * @returns {Contest}
 */
export function tested(c, id, by, { test = "", point = "", extra = 0, dry = "" } = {}) {
  const row = rowOf(c, id);
  if (!row || c.over || c.ask || c.up !== id) return c;
  const failed = by < 0;
  const crew = namesOf(crewOf(c, id));
  /** @type {Contest} */
  let now = { ...c, begun: true, dry, made: { ...c.made, [row.side]: c.made[row.side] + 1 }, said: [], used: point ? { ...c.used, [partyOf(c, id)]: point } : c.used };
  now = each(now, (r) => r.id === id, (r) => ({ done: true, last: by, test, next: 0, own: 0, mod: 0, extra: Math.max(0, r.extra - extra), hist: failed ? r.hist : { ...r.hist, [c.round]: by } }));
  now = acted(c, say(now, failed ? "Failed" : "Beat", { names: crew, n: Math.abs(by) }), row);
  if (isPooled(c)) return settle(now);
  if (failed) {
    const why = failure(now, row);
    now = say(drop(now, id, why), `Now.${why}`, { names: crew });
    // others still run, and someone may stay with the one who was caught
    if (why === "caught" && left(now, "a").length && left(now, "b").length) return { ...turn(now, null), ask: { what: "stay", id } };
  } else if (losesTrail(now, row, by)) now = say(drop(now, id, "lost"), "Now.lost", { names: crew });
  return settle(now);
}

/** Whether a pursuer falls so far behind everyone ahead that the trail is lost. */
function losesTrail(/** @type {Contest} */ c, /** @type {Row} */ row, /** @type {number} */ by) {
  if (c.kind !== "chase" || !c.trail || row.side !== "b") return false;
  const ahead = left(c, "a");
  return ahead.length > 0 && ahead.every((r) => r.last !== null && r.last - by >= c.trail);
}

/**
 * A test that was made, raised once it had counted: the lead it gave grows, and a race it ended is judged again.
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
  return c.kind === "race" && c.over ? { ...next, over: winners(next, true) } : settle(next);
}

/**
 * The GM's word on where someone stands: out of it, or back in, done for this round.
 * @param {Contest} c
 * @param {string} id
 * @param {Why|""} why "" puts them back
 * @returns {Contest}
 */
export function placed(c, id, why) {
  const row = rowOf(c, id);
  if (!row) return c;
  if (why) return settle(row.ride ? each(c, (r) => r.id === id, () => ({ out: { round: c.round, why } })) : drop(c, id, why));
  return settle(each(c, (r) => r.id === id, () => ({ out: null, ride: "", done: true })));
}

/**
 * Takes someone off whoever they go with. Those who went with them go on under the next one.
 * @param {Contest} c
 * @param {string} id
 * @returns {Contest}
 */
export function alone(c, id) {
  const row = rowOf(c, id);
  if (!row) return c;
  const lead = rowOf(c, leadOf(c, id));
  if (row.ride) return each(c, (r) => r.id === id, () => ({ ride: "", done: Boolean(lead?.done), hist: { ...lead?.hist } }));
  const first = c.rows.find((r) => r.ride === id && !r.out);
  if (!first) return c;
  return each({ ...c, locked: c.locked.map((x) => (x === id ? first.id : x)) }, (r) => r.id === first.id || r.ride === id, (r) => (r.id === first.id ? { ride: "", done: row.done, hist: { ...row.hist } } : { ride: first.id }));
}

/** Whether they move as one. */
export const isLocked = (/** @type {Contest} */ c, /** @type {string} */ id) => crewOf(c, id).length > 1 && c.locked.includes(leadOf(c, id));

/**
 * Someone goes with another from now on: one test serves them all. In a chase under way only those on one side may.
 * @param {Contest} c
 * @param {string} id
 * @param {string} to
 * @returns {Contest}
 */
export function together(c, id, to) {
  const [row, onto] = [rowOf(c, id), rowOf(c, leadOf(c, to))];
  const ids = isLocked(c, id) ? crewOf(c, id).map((r) => r.id) : [id];
  if (!row || !onto || ids.includes(onto.id) || row.ride === onto.id || (c.kind !== "race" && row.side !== onto.side)) return c;
  const was = isLocked(c, id) ? c : alone(c, id);
  const now = each(was, (r) => ids.includes(r.id), () => ({ ride: onto.id }));
  return settle({ ...now, locked: [...new Set([...now.locked.filter((x) => !ids.includes(x)), onto.id])] });
}

/** Locks those who go together, or lets each be moved alone. */
export const locking = (/** @type {Contest} */ c, /** @type {string} */ id) => ({ ...c, locked: c.locked.includes(id) ? c.locked.filter((x) => x !== id) : [...c.locked, id] });

/**
 * The GM lets someone go now; of those who tie, they go first from here on.
 * @param {Contest} c
 * @param {string} id
 * @returns {Contest}
 */
export function goesNow(c, id) {
  const row = rowOf(c, leadOf(c, id));
  if (!row || row.out || row.done || c.over || c.ask) return c;
  return turn({ ...c, rows: [row, ...c.rows.filter((r) => r !== row)] }, row.id);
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
 * The runners scatter, and whoever nobody follows gets away.
 * @param {Contest} c
 * @param {string[]} followed
 * @returns {Contest}
 */
export function scattered(c, followed) {
  const gone = left(c, "a").filter((r) => !followed.includes(r.id));
  const now = gone.reduce((x, r) => drop(x, r.id, "away"), { ...c, ask: null, said: [] });
  return settle(gone.length ? say(now, "Now.away", { names: namesOf(gone.flatMap((r) => crewOf(c, r.id))) }) : now);
}

/** Those who lost a chase, and so say what they do: the caught, else whoever pursued. */
export const losersOf = (/** @type {Contest} */ c) => {
  const caught = c.rows.filter((r) => r.side === "a" && r.out?.why === "caught");
  return caught.length ? caught : c.rows.filter((r) => r.side === "b");
};

/** One of the losers does this, or, asked again, has not said. */
export const chose = (/** @type {Contest} */ c, /** @type {string} */ id, /** @type {string} */ what) => (c.over && losersOf(c).some((r) => r.id === id) ? { ...c, choices: { ...c.choices, [id]: c.choices[id] === what ? "" : what } } : c);

/** It ends where it stands: a race by the leads so far, a chase or a contest with everyone still in it. */
export const ended = (/** @type {Contest} */ c, /** @type {""|Side|"none"} */ fight = "") => {
  const all = c.rows.filter((r) => !r.out).map((r) => r.id);
  const winnersNow = () => {
    if (c.kind === "race") return winners({ ...c, round: c.rounds }, true) ?? all;
    return fight === "a" || fight === "b" ? c.rows.filter((r) => !r.out && r.side === fight).map((r) => r.id) : all;
  };
  return { ...turn(c, null), ask: null, fight, over: winnersNow() };
};

/** Whether a test gives points back, between two pools: c as it stood before it, next after it. */
export const givesBack = (/** @type {Contest} */ c, /** @type {Contest} */ next) => isPooled(c) && c.back.after > 0 && c.back.n > 0 && c.made[c.back.of] + 1 === c.back.after && next.made[c.back.of] === c.back.after && !next.over;

/** Whether every side that wins by a lead has its number. */
export const saysLeads = (/** @type {Pick<Contest, "wins">} */ c) => Object.values(c.wins).every((w) => w.wins !== "lead" || w.at > 0);

/** A race that ended in a tie runs one round more, for everyone still in it. */
export const oneMore = (/** @type {Contest} */ c) => begin(each({ ...c, over: null, begun: false, round: c.round + 1, rounds: c.round + 1, used: {}, said: [] }, () => true, () => ({ done: false })));

/**
 * A race among those still in a chase: a new one, with every lead at 0.
 * @param {Contest} c
 * @param {number} rounds
 * @returns {Contest}
 */
export const toRace = (c, rounds) =>
  begin({ ...c, kind: "race", round: 1, begun: false, rounds, bolt: "", used: {}, ask: null, over: null, said: [{ key: "RaceStarts", data: {} }], rows: c.rows.filter((r) => !r.out).map((r) => ({ ...r, side: /** @type {const} */ ("a"), done: false, last: null, hist: {} })) });

/** The GM writes a lead: what it differs by goes to the last round that counted. */
export const leadSet = (/** @type {Contest} */ c, /** @type {string} */ id, /** @type {number} */ lead) =>
  settle(each(c, (r) => r.id === id, (r) => {
    const round = Object.keys(r.hist).at(-1) ?? String(c.round);
    return { hist: { ...r.hist, [round]: (r.hist[round] ?? 0) + Math.max(0, lead) - leadBy(r) } };
  }));
