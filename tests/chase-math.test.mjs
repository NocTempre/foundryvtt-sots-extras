import assert from "node:assert/strict";
import { test } from "node:test";
import { allOf, bestLead, byHand, chose, contestFrom, counting, crewOf, dropped, ended, givesBack, goesNow, inOrder, isFresh, isOne, isTie, leadBy, leadLine, leadSet, litOr, mayGo, oneMore, partsOf, partyOf, placed, raised, ruled, scattered, sided, started, stays, stillStands, tested, tidied, toldApart, typedIn } from "../scripts/rules/chase-math.mjs";
import { closed, madeSet, opened, roundSet, unspent, upSet, whySet } from "../scripts/rules/chase-edit.mjs";
import { inBucket, joinOf, missingOf, moved, ruleFor, rulesFrom, waysOf } from "../scripts/rules/chase-rules.mjs";

const row = (/** @type {string} */ id, /** @type {string} */ side, /** @type {number|null} */ rank, more = {}) => ({ id, name: id, uuid: id, side, rank, foe: rank === null, difficulty: 5, ...more });
const all = (/** @type {string} */ rule, more = {}) => ({ rule, on: "all", ...more });
const USUAL = [all("fail"), all("act", { of: "test", n: 2 })];
const setUp = (/** @type {any[]} */ rows, /** @type {any[]} */ rules = USUAL) => contestFrom({ rows, rules });
const start = (/** @type {any[]} */ rows, /** @type {any[]} */ rules = USUAL) => started(setUp(rows, rules));
const order = (/** @type {any} */ c) => inOrder(c).map((r) => r.id);
const at = (/** @type {any} */ c, /** @type {string} */ id) => c.rows.find((/** @type {any} */ r) => r.id === id);
/** Tests one after the other, by who and by how much. */
const run = (/** @type {any} */ c, /** @type {[string, number][]} */ ...tests) => tests.reduce((now, [id, by]) => tested(now, id, by), c);

void test("whoever bolts goes first where the rule stands, then the lowest rank across both sides, a foe first on a tie or with no rank", () => {
  const rows = [row("ash", "b", 8), row("bram", "b", 3), row("sly", "a", 3, { foe: true }), row("thief", "a", null), row("runner", "a", 9, { bolt: true }), row("late", "a", 10, { bolt: true })];
  assert.deepEqual(order(start(rows, [{ rule: "bolt", on: "a" }])), ["runner", "late", "thief", "sly", "bram", "ash"]);
  assert.deepEqual(order(start(rows, [{ rule: "bolt", on: "b" }])), ["thief", "sly", "bram", "ash", "runner", "late"]);
});

void test("of those who tie, the GM lets one go now, and that holds", () => {
  let c = start([row("x", "b", 3), row("y", "b", 3), row("r", "a", 9)]);
  assert.deepEqual([c.up, mayGo(c, at(c, "y")), mayGo(c, at(c, "r"))], ["x", true, false]);
  assert.equal(goesNow(c, "r"), c);
  c = goesNow(c, "y");
  assert.deepEqual([c.up, order(c)], ["y", ["y", "x", "r"]]);
});

void test("a chase goes turn by turn, only the one who is up tests, and whoever fails is out where the rule says so", () => {
  let c = start([row("run", "a", 1), row("p", "b", 2)]);
  assert.equal(tested(c, "p", 3), c);
  c = run(c, ["run", 0], ["p", 2]);
  assert.deepEqual([c.round, c.up], [2, "run"]);
  c = run(c, ["run", -1]);
  assert.deepEqual([c.over, at(c, "run").out], [["p"], { round: 2, why: "caught" }]);
  assert.deepEqual(run(start([row("run", "a", 1), row("p", "b", 2)]), ["run", 1], ["p", -2]).over, ["run"]);
  assert.equal(run(start([row("run", "a", 1), row("p", "b", 2)], [{ rule: "fail", on: "a" }]), ["run", 1], ["p", -2]).over, null);
});

void test("with others still running, the GM says who stays with the one caught", () => {
  let c = run(start([row("r1", "a", 1), row("r2", "a", 2), row("p", "b", 3), row("q", "b", 4)]), ["r1", -2]);
  assert.deepEqual([c.ask, c.up, c.over], [{ what: "stay", id: "r1" }, null, null]);
  c = stays(c, "q");
  assert.deepEqual([at(c, "q").out, c.up], [{ round: 1, why: "with", by: "r1" }, "r2"]);
});

void test("another action raises the test or not, as the rule says, and what worked touches the others or the next test", () => {
  let c = start([row("run", "a", 1), row("p", "b", 2)]);
  c = { ...c, acts: [{ id: "m", text: "Sway", won: true, does: "harder", by: 3 }], more: 1 };
  assert.deepEqual(partsOf(c, "run", () => true, 2), [{ key: "acts", n: 4 }]);
  assert.deepEqual(partsOf({ ...c, rules: rulesFrom([all("act", { of: "act", n: 2 })]) }, "run", () => true, 2), []);
  c = run(c, ["run", 1]);
  assert.deepEqual([at(c, "p").next, c.acts, c.more], [3, [], 0]);
  assert.equal(at(run(c, ["p", 0]), "p").next, 0);
});

const GROUPS = [...USUAL, all("link"), all("sail")];

void test("a group makes one test, those who cannot pay raise it, and it falls whole", () => {
  let c = setUp([row("ash", "b", 5, { lit: true }), row("bram", "b", 2), row("run", "a", 1), row("two", "a", 9)], GROUPS);
  assert.equal(at(dropped(c, "bram", { to: "a", onto: "run" }), "bram").ride, "", "nobody joins one whose link is not lit");
  c = started(dropped(c, "bram", { to: "b", onto: "ash" }));
  assert.deepEqual(order(c), ["run", "ash", "two"]);
  assert.deepEqual(partsOf(c, "ash", (x) => x.id !== "bram", 2), [{ key: "cannot", n: 2, name: "bram" }]);
  c = run(c, ["run", 1], ["ash", -1]);
  assert.deepEqual(["ash", "bram"].map((id) => at(c, id).out.why), ["behind", "behind"]);
  assert.deepEqual(c.over, ["run", "two"]);
});

void test("dropped on who leads, a follower leads, and mid-chase that costs what another action does", () => {
  const rows = [row("ash", "b", 5, { lit: true }), row("bram", "b", 2, { ride: "ash" }), row("run", "a", 1)];
  const before = dropped(setUp(rows, GROUPS), "bram", { to: "b", onto: "ash" });
  assert.deepEqual([at(before, "ash").ride, at(before, "bram").ride, at(before, "bram").next], ["bram", "", 0]);
  const c = dropped(run(start(rows, GROUPS), ["run", 4]), "bram", { to: "b", onto: "ash" });
  assert.deepEqual([c.up, at(c, "bram").next, crewOf(c, "ash").map((r) => r.id)], ["bram", 2, ["bram", "ash"]]);
});

void test("whoever leaves a group keeps its lead and its test this round; parted, each does", () => {
  const rows = [row("ash", "b", 1, { lit: true }), row("bram", "b", 2, { ride: "ash" }), row("cyn", "b", 3, { ride: "ash" }), row("run", "a", 9)];
  const c = run(start(rows, GROUPS), ["ash", 3]);
  const left = dropped(c, "bram", { to: "b" });
  assert.deepEqual([at(left, "bram").ride, leadBy(left, at(left, "bram")), at(left, "bram").done], ["", 3, true]);
  const led = dropped(c, "ash", { to: "b" });
  assert.deepEqual([crewOf(led, "cyn").map((r) => r.id), leadBy(led, at(led, "bram"))], [["bram", "cyn"], 3]);
  const parted = litOr(c, "ash");
  assert.deepEqual(parted.rows.map((r) => [r.ride, r.lit, leadBy(parted, r)]).slice(0, 3), [["", false, 3], ["", false, 3], ["", false, 3]]);
});

void test("whoever is aboard neither tests nor pays, and goes on alone when the vehicle is out", () => {
  let c = setUp([row("boat", "b", null, { sail: true }), row("ash", "", 5), row("run", "a", 1), row("mate", "a", 2)], GROUPS);
  c = started(dropped(c, "ash", { to: "b", onto: "boat" }));
  assert.deepEqual([order(c), crewOf(c, "ash").map((r) => r.id), allOf(c, "boat").map((r) => r.id)], [["boat", "run", "mate"], ["boat"], ["boat", "ash"]]);
  c = run(c, ["boat", -1]);
  assert.deepEqual([at(c, "boat").out.why, at(c, "ash").aboard, at(c, "ash").done, c.over], ["behind", "", true, null]);
  assert.deepEqual(order(run(c, ["run", 0], ["mate", 0])), ["run", "mate", "ash"]);
});

void test("a rule that goes takes what it allowed with it", () => {
  const rows = [row("boat", "b", null, { sail: true }), row("ash", "b", 5, { aboard: "boat" }), row("bram", "b", 6, { lit: true }), row("cyn", "b", 7, { ride: "bram" }), row("run", "a", 1)];
  const c = setUp(rows, [all("link")]);
  assert.deepEqual(tidied(c).rows.map((r) => r.aboard || r.ride), ["", "", "", "bram", ""]);
});

void test("someone comes in while it runs, and tests from the next round on; taken out, they are out", () => {
  let c = start([row("run", "a", 1), row("p", "b", 2), row("late", "", 0)]);
  c = dropped(c, "late", { to: "b" });
  assert.deepEqual([c.up, at(c, "late").done], ["run", true]);
  c = run(c, ["run", 0], ["p", 0]);
  assert.equal(c.up, "late");
  c = dropped(c, "late", { to: "" });
  assert.deepEqual([at(c, "late").out.why, c.up], ["behind", "run"]);
  assert.deepEqual(dropped(c, "run", { to: "" }).over, ["p"]);
});

void test("by a lead, a side wins with its best one, never the sum", () => {
  const rows = [row("r1", "a", 1), row("r2", "a", 2), row("p", "b", 3)];
  const c = run(start(rows, [{ rule: "lead", on: "a", n: 6 }]), ["r1", 4], ["r2", 5], ["p", -3]);
  assert.deepEqual([bestLead(c, "a"), c.over, c.round], [5, null, 2]);
  assert.deepEqual(run(c, ["r1", 2]).over, ["r1", "r2"]);
});

void test("ways to win: each its own, or all of one together", () => {
  const rules = rulesFrom([{ rule: "pool", on: "b" }, { rule: "foe", on: "b", n: 1 }, all("rounds", { n: 3 })]);
  const ways = (/** @type {any[]} */ list, both = true) => waysOf(list, "b", both).map((w) => w.map((x) => x?.rule ?? "nobody"));
  assert.deepEqual(ways(rules), [["nobody"], ["pool", "foe"]]);
  assert.deepEqual(ways(rules, false), [["pool", "foe"]]);
  assert.deepEqual(ways(rules.map((x) => (x.rule === "pool" ? { ...x, join: "and" } : { ...x, join: "or" }))), [["nobody", "pool"], ["foe"]]);
  assert.deepEqual(ways(rulesFrom([{ rule: "pool", on: "b" }, all("lead", { n: 5 })])), [["nobody"], ["pool"], ["lead"]]);
  assert.deepEqual([rules[0], rules[1], rules[2]].map((x) => joinOf(rules, x, true)), [{ join: "or", why: "", hand: false }, { join: "and", why: "", hand: false }, { join: "or", why: "rounds", hand: false }]);
});

void test("a locked and or or picked by hand counts, and given back it does not", () => {
  const rows = [row("p", "b", 1), row("x", "a", 2)];
  const limit = { rule: "rounds", on: "all" };
  const usual = start(rows, [{ rule: "lead", on: "b", n: 1, join: "or" }, all("rounds", { n: 2 })]);
  let c = byHand(usual, limit, true);
  assert.equal(c.rules[1].join, "or", "it is what it was until another is picked");
  c = typedIn(c, limit, "join", "and");
  // the lead alone no longer wins, only once the rounds are over as well
  const round = (/** @type {any} */ x) => ["p", "x"].reduce((was, id) => tested(was, id, 3), x);
  assert.deepEqual([round(usual).over, round(c).over, round(round(c)).over], [["p"], null, ["p"]]);
  assert.deepEqual(round(byHand(c, limit, false)).over, ["p"]);
  // what holds beside every other rule has no other way to be
  const beside = rulesFrom([{ rule: "fail", on: "all", join: "or", hand: true }]);
  assert.deepEqual(joinOf(beside, beside[0], true), { join: "and", why: "beside", hand: false });
});

void test("what is over goes on again from the pen, and ends again by what still holds", () => {
  const c = start([row("p", "b", 1), row("x", "a", 2)], [all("fail")]);
  const over = placed(c, "x", "caught");
  assert.deepEqual(over.over, ["p"]);
  const again = opened(over);
  assert.deepEqual([again.over, again.open], [null, true]);
  assert.deepEqual(closed(again, []).over, ["p"]);
  assert.equal(closed(dropped(again, "x", { to: "a" }), []).over, null);
});

void test("between two fleets, one wins once the other's points are gone and whoever is marked is defeated", () => {
  const rows = [row("ours", "b", null), row("theirs", "a", null, { sail: true }), row("chief", "a", 4, { aboard: "theirs", skull: true })];
  let c = start(rows, [all("sail"), { rule: "pool", on: "b" }, { rule: "foe", on: "b", n: 1 }]);
  c = tested(c, "ours", 1, { dry: ["a"] });
  assert.deepEqual([c.over, stillStands(c)?.who.map((r) => r.id)], [null, ["chief"]]);
  assert.deepEqual(placed(c, "chief", "caught").over, ["ours"]);
});

void test("more to defeat than are marked means all of them", () => {
  const c = start([row("p", "b", 1), row("x", "a", 2, { skull: true }), row("y", "a", 3)], [{ rule: "foe", on: "b", n: 4 }]);
  assert.deepEqual(placed(c, "x", "caught").over, ["p"]);
});

void test("whoever the other side beats by enough is out once everyone has tested", () => {
  const c = start([row("beast", "a", 1), row("p", "b", 2), row("q", "b", 3)], [{ rule: "beat", on: "b", n: 3 }]);
  const one = run(c, ["beast", 4], ["p", 1]);
  assert.equal(at(one, "p").out, null);
  const next = run(one, ["q", 2]);
  assert.deepEqual([at(next, "p").out, at(next, "q").out, next.round], [{ round: 1, why: "lost" }, null, 2]);
});

void test("points come back after so many tests of a side, so many times", { tags: ["@antagonist.chase-on-beat.5"] }, () => {
  const rule = { rule: "back", on: "a", n: 10, tests: 2, times: 1 };
  let c = start([row("theirs", "a", null), row("ours", "b", null)], [rule]);
  const got = [];
  for (const id of ["theirs", "ours", "theirs", "ours", "theirs", "ours", "theirs"]) {
    const next = tested(c, id, 0);
    got.push(givesBack(c, next, id));
    c = next;
  }
  assert.deepEqual(got, [0, 0, 10, 0, 0, 0, 0]);
});

const RACE = [all("rounds", { n: 2 }), all("fail")];

void test("a race: everyone on one side, the best lead after the last round, and one round more on a tie", () => {
  let c = run(start([row("x", "b", 1), row("y", "b", 2)], RACE), ["x", 3], ["y", 1]);
  assert.deepEqual([c.both, c.round, c.over], [false, 2, null]);
  c = run(c, ["x", 0], ["y", 2]);
  assert.deepEqual([c.over, isTie(c)], [["x", "y"], true]);
  c = oneMore(c);
  assert.deepEqual([c.round, c.up], [3, "x"]);
  c = run(c, ["x", 1], ["y", 0]);
  assert.deepEqual([c.over, isTie(c)], [["x"], false]);
  assert.deepEqual(run(start([row("x", "b", 1), row("y", "b", 2)], RACE), ["x", -3], ["y", -1]).over, []);
});

void test("ended early, a race goes by the leads so far, and any other chase has no winner of its own", () => {
  assert.deepEqual(ended(run(start([row("x", "b", 1), row("y", "b", 2)], RACE), ["x", 3])).over, ["x"]);
  const c = start([row("x", "b", 1), row("y", "a", 2)]);
  assert.deepEqual([ended(c).over, ended(c, "a").over], [["x", "y"], ["y"]]);
});

void test("leads that nothing counted start at 0 with the rule that does, and a limit counts from its round", () => {
  const was = run(start([row("r", "a", 1), row("p", "b", 2)]), ["r", 4], ["p", 2]);
  const rules = moved(was.rules, { rule: "rounds", from: "", to: "all" }, { fresh: { n: 1 }, round: was.round });
  const now = counting(was, { ...was, rules });
  assert.deepEqual([now.from, bestLead(now, "a")], [2, 0]);
  assert.deepEqual(run(now, ["r", 1], ["p", 3]).over, ["p"]);
});

void test("a typed lead and a test raised after it counted move the end", () => {
  const c = run(start([row("r", "a", 1), row("p", "b", 2)], [{ rule: "lead", on: "a", n: 8 }]), ["r", 3]);
  assert.deepEqual(leadSet(c, "r", 8).over, ["r"]);
  const with_ = tested(start([row("r", "a", 1), row("p", "b", 2)], [{ rule: "lead", on: "a", n: 8 }]), "r", 6, { test: "card" });
  assert.deepEqual(raised(with_, "card", 2).over, ["r"]);
});

void test("the quarry scatters: whoever nobody follows gets away, with all aboard", () => {
  const c = start([row("cart", "a", 1, { sail: true }), row("kid", "a", 2, { aboard: "cart" }), row("r", "a", 3), row("p", "b", 4)], GROUPS);
  const next = scattered(c, ["r"]);
  assert.deepEqual(["cart", "kid"].map((id) => at(next, id).out.why), ["away", "away"]);
  assert.equal(next.up, "r");
});

void test("those who lost say what they do, and asked again have not", { tags: ["@antagonist.contests.9"] }, () => {
  const c = run(start([row("r", "a", 1), row("p", "b", 2)]), ["r", -1]);
  assert.equal(chose(c, "r", "hide").choices.r, "hide");
  assert.equal(chose(chose(c, "r", "hide"), "r", "hide").choices.r, "");
  assert.equal(chose(c, "p", "hide"), c);
});

void test("a round is fresh until anyone does anything in it", () => {
  const c = start([row("r", "a", 1), row("p", "b", 2)]);
  assert.deepEqual([isFresh(c), isFresh({ ...c, more: 1 }), isFresh(run(c, ["r", 1]))], [true, false, false]);
});

void test("the line of leads: each side that wins by one goes to its own end", () => {
  const c = run(start([row("r", "a", 1), row("p", "b", 2)], [{ rule: "lead", on: "a", n: 10 }]), ["r", 4]);
  assert.deepEqual(leadLine(c, () => 5), { runs: [{ side: "a", n: 4, from: 0, long: 0.4 }], ticks: [{ n: 0, at: 0 }, { n: 5, at: 0.5 }, { n: 10, at: 1 }] });
  assert.equal(leadLine(start([row("r", "a", 1), row("p", "b", 2)]), () => 5), null);
});

void test("a rule goes from the bucket to one side, both or Everyone, and stays while a box is left for it", () => {
  const fresh = { fresh: { n: 4 } };
  let rules = moved([], { rule: "diff", from: "", to: "a" }, fresh);
  assert.ok(inBucket(rules).includes("diff"));
  rules = moved(rules, { rule: "diff", from: "", to: "b" }, { fresh: { n: 6 } });
  assert.deepEqual([inBucket(rules).includes("diff"), ruleFor(rules, "diff", "a")?.n, ruleFor(rules, "diff", "b")?.n], [false, 4, 6]);
  rules = moved(rules, { rule: "diff", from: "b", to: "all" }, fresh);
  assert.deepEqual(rules.map((x) => [x.rule, x.on, x.n]), [["diff", "all", 6]]);
  assert.deepEqual(moved(rules, { rule: "diff", from: "all", to: "" }, fresh), []);
  assert.deepEqual(moved([], { rule: "rounds", from: "", to: "b" }, fresh), []);
});

void test("Start waits for someone on each side there is, every empty box, a skull, and with one side for a way to win", { tags: ["@antagonist.chase-on-beat.14"] }, () => {
  const says = (/** @type {any[]} */ rules, /** @type {any[]} */ rows, one = false) => {
    const c = sided(setUp(rows, rules), one);
    const m = missingOf(c.rules, c.rows, c);
    return m && [m.key, m.box, m.tab];
  };
  const pair = [row("r", "a", 1), row("p", "b", 2)];
  assert.deepEqual(says([], [row("r", "", 1)]), ["someone", "", "who"]);
  assert.deepEqual(says([all("fail"), all("diff")], pair), ["empty", "all", "rules"]);
  assert.deepEqual(says([all("fail")], [row("r", "a", 1, { difficulty: null }), row("p", "b", 2)]), ["empty", "a", "who"]);
  assert.deepEqual(says([{ rule: "foe", on: "b", n: 1 }], pair), ["skull", "b", "who"]);
  assert.deepEqual(says([all("fail")], [row("x", "b", 1)]), ["side", "a", "who"]);
  assert.deepEqual(says([all("fail")], [row("x", "a", 1)]), ["side", "b", "who"]);
  assert.deepEqual(says([all("fail")], pair, true), ["win", "", "rules"]);
  assert.deepEqual(says([{ rule: "pool", on: "b" }], pair, true), ["win", "", "rules"], "there is no other side whose points could run out");
  assert.equal(says([all("lead", { n: 9 })], pair, true), null);
  assert.equal(says([all("rounds", { n: 3 })], pair, true), null);
});

void test("of two sides either wins once nobody is left on the other, so no way to win has to be put in (SotS p. 59)", () => {
  const pair = [row("r", "a", 1), row("p", "b", 2)];
  for (const rules of [[], [{ rule: "fail", on: "a" }], [{ rule: "fail", on: "b" }], [{ rule: "lead", on: "a", n: 9 }], [all("fail")]]) {
    const c = setUp(pair, rules);
    assert.equal(missingOf(c.rules, c.rows, c), null, JSON.stringify(rules));
    assert.deepEqual(placed(started(c), "r", "caught").over, ["p"], "the GM's word that the quarry is caught ends it");
  }
});

void test("on one side everyone stands together, and only the rules that need no other side stay, for all", () => {
  const rows = [row("r", "a", 1, { skull: true }), row("p", "b", 2), row("x", "", 3)];
  const c = sided(setUp(rows, [{ rule: "lead", on: "a", n: 9 }, { rule: "pool", on: "b" }, { rule: "foe", on: "b", n: 1 }, { rule: "beat", on: "b", n: 3 }, { rule: "bolt", on: "a" }, all("fail")]), true);
  assert.deepEqual(c.rows.map((r) => [r.side, r.skull]), [["b", false], ["b", false], ["", false]]);
  assert.deepEqual(c.rules.map((x) => [x.rule, x.on]), [["lead", "all"], ["bolt", "all"], ["fail", "all"]]);
  assert.deepEqual(["pool", "foe", "beat"].filter((x) => inBucket(c.rules, "chase", true).includes(/** @type {any} */ (x))), []);
  assert.deepEqual([isOne(c), isOne(sided(c, false)), isOne(started(c))], [true, false, true]);
  const on = started(setUp(rows));
  assert.equal(sided(on, true), on, "one under way keeps its sides");
});

void test("turned back to two sides, whoever had a side and each rule stand where they did, and nobody gets a side by it", { tags: ["@antagonist.chase-sides.2", "@antagonist.chase-sides.3"] }, () => {
  const was = setUp([row("r", "a", 1, { skull: true }), row("p", "b", 2), row("q", "b", 2), row("x", "", 3)], [{ rule: "lead", on: "b", n: 15 }, { rule: "pool", on: "a" }, all("diff", { n: 4 }), all("fail")]);
  assert.deepEqual(sided(sided(was, true), false), was);
  // what changed in between stays changed
  let one = dropped(sided(was, true), "x", { to: "b" });
  one = dropped(typedIn(one, { rule: "diff", on: "all" }, "n", 6), "q", { to: "" });
  one = { ...one, rules: moved(one.rules, { rule: "fail", from: "all", to: "" }, { fresh: {} }) };
  one = { ...one, rules: moved(one.rules, { rule: "rounds", from: "", to: "all" }, { fresh: { n: 3 } }) };
  const back = sided(one, false);
  assert.deepEqual(Object.fromEntries(back.rows.map((r) => [r.id, r.side])), { r: "a", p: "b", q: "", x: "" });
  assert.deepEqual(back.rules.map((x) => [x.rule, x.on, x.n]), [["lead", "b", 15], ["pool", "a", null], ["diff", "all", 6], ["rounds", "all", 3]]);
  // one that never had two sides guesses none
  assert.deepEqual(sided(contestFrom({ one: true, rows: [row("p", "b", 1)], rules: [] }), false).rows.map((r) => r.side), [""]);
});

void test("a number a running chase can't have changes nothing, and an emptied one waits while it is set up", () => {
  const at = { rule: "rounds", on: "all" };
  const on = contestFrom({ round: 4, rules: [{ ...at, n: 4 }, { rule: "diff", on: "all", n: 4 }], rows: [{ id: "x", side: "b" }, { id: "y", side: "b" }], up: "x" });
  for (const n of [3, 0, null]) assert.equal(typedIn(on, at, "n", n), on);
  assert.equal(typedIn(on, at, "n", 6).rules[0].n, 6);
  assert.equal(typedIn(on, { rule: "diff", on: "all" }, "n", 0).rules[1].n, 0);
  assert.deepEqual([0, null, 1].map((n) => typedIn({ ...on, round: 0 }, at, "n", n).rules[0].n), [null, null, 1]);
});

void test("those of one name are told apart by a number, and nobody gets a name another has", () => {
  const as = (/** @type {string[]} */ ...names) => toldApart(names.map((name) => ({ name }))).map((r) => r.name);
  assert.deepEqual(as("guard", "ash", "guard", "guard"), ["guard 1", "ash", "guard 2", "guard 3"]);
  assert.deepEqual(as("guard", "guard 1", "guard"), ["guard 2", "guard 1", "guard 3"]);
  assert.deepEqual(as("guard", "ash"), ["guard", "ash"]);
});

void test("an Investigative point is a side's, and in a race each racer's own", () => {
  const two = [row("x", "b", 1), row("y", "b", 2)];
  const used = (/** @type {any[]} */ rows) => {
    const c = tested(start(rows), "x", 1, { point: "Law" });
    return ["x", "y"].map((id) => c.used[partyOf(c, id)] ?? "");
  };
  assert.deepEqual(used([...two, row("r", "a", 9)]), ["Law", "Law"]);
  assert.deepEqual(used(two), ["Law", ""]);
});

void test("a rule taken out halfway brings nobody back, and holds for no test after it", () => {
  const c = tested(start([row("r", "a", 1), row("s", "a", 2), row("p", "b", 3), row("q", "b", 4)]), "r", 1);
  const before = tested(tested(c, "s", 1), "p", -1);
  const after = tested(ruled(before, before.rules.filter((/** @type {any} */ x) => x.rule !== "fail")), "q", -1);
  assert.deepEqual(["p", "q"].map((id) => at(after, id).out?.why ?? "in"), ["behind", "in"]);
});

void test("with the pen on nothing goes on or ends; off, it goes on from what is there", () => {
  const rules = [{ rule: "lead", on: "a", n: 8 }, { rule: "fail", on: "all" }];
  const c = opened(start([row("r", "a", 1), row("p", "b", 2)], rules));
  const typed = leadSet(c, "r", 15);
  assert.equal(typed.over, null);
  assert.equal(closed(leadSet(typed, "r", 5), []).over, null, "corrected before the pen is off");
  assert.deepEqual(closed(typed, []).over, ["r"], "left standing, it wins");
  const without = dropped(c, "r", { to: "" });
  assert.equal(without.over, null, "a side may be empty for a while");
  assert.equal(closed(dropped(without, "r", { to: "a" }), []).over, null);
  assert.deepEqual(closed(without, []).over, ["p"]);
  assert.equal(closed(c, ["b"]).over, null, "no rule asks for a pool");
  assert.deepEqual(closed(opened(start([row("r", "a", 1), row("p", "b", 2)], [{ rule: "pool", on: "a" }])), ["b"]).over, ["r"], "a pool typed down to nothing counts");
});

void test("a turn is made anew by hand: who is up, the round and the lead go back, and the next test adds to that", () => {
  const rules = [{ rule: "rounds", on: "all", n: 3 }];
  // both have tested, so round 2 has begun
  const c = run(start([row("x", "b", 1), row("y", "b", 2)], rules), ["x", 2], ["y", 3]);
  assert.deepEqual([c.round, c.up], [2, "x"]);
  const back = closed(leadSet(upSet(roundSet(opened(c), 1), "y"), "y", 0), []);
  assert.deepEqual([back.round, back.up, back.rows.map((r) => r.done)], [1, "y", [true, false]]);
  const again = tested(back, "y", 1);
  assert.deepEqual([again.round, again.up, again.rows.map((r) => leadBy(again, r))], [2, "x", [2, 1]]);
  // a lead typed for a round whose test is made again is added to
  const typed = tested(closed(leadSet(upSet(opened(c), "x"), "x", 7), []), "x", 1);
  assert.equal(leadBy(typed, typed.rows[0]), 8);
  assert.equal(roundSet(opened(c), 9).round, 3, "no later than the last");
  assert.equal(roundSet(opened(c), 0).round, 1);
});

void test("a lead stays what it was when the round goes back before the leads began to count", () => {
  const c = { ...start([row("x", "b", 1)], []), round: 4, from: 3 };
  const now = roundSet({ ...c, rows: c.rows.map((r) => ({ ...r, hist: { 1: 5, 3: 2 } })) }, 2);
  assert.deepEqual([now.from, leadBy(now, now.rows[0])], [2, 2]);
  // a rule that counts leads, taken out and put back under the pen, finds them; one that is new starts at 0
  const led = opened({ ...start([row("x", "b", 1)], [{ rule: "rounds", on: "all", n: 5 }]), round: 3 });
  const has = { ...led, rows: led.rows.map((r) => ({ ...r, hist: { 1: 5 } })) };
  const again = ruled(ruled(has, []), led.rules);
  assert.equal(leadBy(again, again.rows[0]), 5);
  const fresh = ruled({ ...has, led: false, rules: [] }, led.rules);
  assert.equal(leadBy(fresh, fresh.rows[0]), 0);
  const none = { ...c, rows: c.rows.map((r) => ({ ...r, hist: { 1: 5 } })) };
  assert.equal(leadBy(leadSet(opened(none), "x", 4), leadSet(opened(none), "x", 4).rows[0]), 4, "a lead typed before any counted");
});

void test("the tally can be set: tests made, a point not spent, how someone left, and who was caught comes back unasked", () => {
  const caught = tested(start([row("r", "a", 1), row("s", "a", 2), row("p", "b", 3)], [{ rule: "fail", on: "all" }]), "r", -1, { point: "Law" });
  assert.equal(caught.ask?.what, "stay");
  const open = opened(caught);
  assert.deepEqual(madeSet(open, "a", 4).made, { a: 4, b: 0 });
  assert.deepEqual(unspent(open, "a").used, {});
  assert.equal(whySet(open, "r", "away").rows.find((r) => r.id === "r")?.out?.why, "away");
  const back = closed(dropped(open, "r", { to: "a" }), []);
  assert.equal(back.ask, null);
  assert.equal(closed(open, []).ask?.what, "stay", "else it is still asked");
  assert.equal(closed(upSet(dropped(open, "r", { to: "a" }), "r"), []).up, "r");
});

/** A contest of two sides, begun. */
const contest = (/** @type {any[]} */ ...rows) => started(contestFrom({ kind: "contest", rules: [all("fail")], rows }));

void test("a contest of two sides: in turn by rank, a foe first with none, until whoever fails leaves a side with nobody", () => {
  let c = contest(row("ada", "b", 3), row("guard", "a", 8, { foe: true }), row("stranger", "a", null));
  assert.deepEqual(order(c), ["stranger", "ada", "guard"]);
  c = run(c, ["stranger", 0], ["ada", 2], ["guard", -1]);
  assert.deepEqual([at(c, "guard").out.why, c.ask, c.over, c.round, c.up], ["out", null, null, 2, "stranger"]);
  c = run(c, ["stranger", -3]);
  assert.deepEqual(c.over, ["ada"]);
  assert.equal(chose(c, "guard", "fight"), c, "nobody was chased, so nobody says what they do now");
});

void test("a contest needs someone on each side, and offers only the rules it has", () => {
  assert.deepEqual(missingOf(rulesFrom([all("fail")]), [], { kind: "contest" })?.key, "someone");
  const single = contestFrom({ kind: "contest", rules: [all("fail")], rows: [row("ada", "b", 3)] });
  assert.deepEqual(missingOf(single.rules, single.rows, single), { key: "side", box: "a", tab: "who" });
  assert.equal(missingOf(single.rules, contestFrom({ rows: [row("ada", "b", 3), row("sly", "a", 1)] }).rows, single), null);
  assert.deepEqual(inBucket(single.rules, "contest"), ["key", "diff", "link"]);
});

void test("everyone put on one side is no win in a contest: the pen stays on until the other has someone", () => {
  const open = opened(contest(row("ada", "b", 3), row("sly", "a", 1)));
  const gone = dropped(open, "sly", { to: "b" });
  assert.equal(closed(gone, []), gone);
  assert.deepEqual([closed(dropped(gone, "sly", { to: "a" }), []).open, closed(dropped(gone, "sly", { to: "a" }), []).over], [false, null]);
  assert.deepEqual(closed(dropped(open, "sly", { to: "" }), []).over, ["ada"], "taken out is out of it");
});
