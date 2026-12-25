import assert from "node:assert/strict";
import { test } from "node:test";
import { alone, contestFrom, crewOf, ended, givesBack, goesNow, inOrder, isFresh, leadBy, leadLine, leadSet, oneMore, partsOf, placed, raised, saysLeads, scattered, sideLead, startsOf, started, stays, switched, tested, toRace, together, chose, stillStands } from "../scripts/rules/chase-math.mjs";

const row = (/** @type {string} */ id, /** @type {string} */ side, /** @type {number|null} */ rank, more = {}) => ({ id, name: id, uuid: id, side, rank, foe: rank === null, difficulty: 5, ...more });
const start = (/** @type {any} */ kind, /** @type {any[]} */ rows, more = {}) => started(contestFrom({ kind, rows, act: 2, ...more }));
const order = (/** @type {any} */ c) => inOrder(c).map((r) => r.id);
const at = (/** @type {any} */ c, /** @type {string} */ id) => c.rows.find((/** @type {any} */ r) => r.id === id);

void test("whoever bolts goes first, then the lowest rank across both sides, a foe first on a tie or with no rank", () => {
  const rows = [row("ash", "b", 8), row("bram", "b", 3), row("sly", "a", 3, { foe: true }), row("thief", "a", null), row("runner", "a", 9)];
  assert.deepEqual(order(start("chase", rows, { bolt: "runner" })), ["runner", "thief", "sly", "bram", "ash"]);
  assert.deepEqual(order(start("race", rows.map((r) => ({ ...r, side: "a" })), { bolt: "runner" })), ["thief", "sly", "bram", "ash", "runner"]);
});

void test("the GM settles a tie by letting one go now, and that holds", () => {
  let c = start("chase", [row("x", "b", 3), row("y", "b", 3), row("r", "a", 9)]);
  assert.equal(c.up, "x");
  c = goesNow(c, "y");
  assert.equal(c.up, "y");
  assert.deepEqual(order(c), ["y", "x", "r"]);
});

void test("a chase goes turn by turn and only the one who is up tests", () => {
  let c = start("chase", [row("run", "a", 1), row("p", "b", 2)]);
  assert.equal(tested(c, "p", 3), c);
  c = tested(c, "run", 0);
  assert.equal(c.up, "p");
  c = tested(c, "p", 2);
  assert.deepEqual([c.round, c.up], [2, "run"]);
  c = tested(c, "run", -1);
  assert.deepEqual([c.over, at(c, "run").out], [["p"], { round: 2, why: "caught" }]);
  assert.deepEqual(tested(tested(start("chase", [row("run", "a", 1), row("p", "b", 2)]), "run", 1), "p", -2).over, ["run"]);
});

void test("with others still running, the GM says who stays with the one caught", () => {
  let c = start("chase", [row("r1", "a", 1), row("r2", "a", 2), row("p", "b", 3), row("q", "b", 4)]);
  c = tested(c, "r1", -2);
  assert.deepEqual([c.ask, c.up, c.over], [{ what: "stay", id: "r1" }, null, null]);
  c = stays(c, "q");
  assert.deepEqual([at(c, "q").out, c.up], [{ round: 1, why: "with", by: "r1" }, "r2"]);
});

void test("something else done makes the test harder, and what worked touches the others or the next test", () => {
  let c = start("chase", [row("run", "a", 1), row("p", "b", 2)], { more: 0 });
  c = { ...c, acts: [{ id: "m", text: "Sway", won: true, does: "harder", by: 3 }], more: 1 };
  assert.deepEqual(partsOf(c, "run", () => true, 2), [{ key: "acts", n: 4 }]);
  assert.deepEqual(partsOf({ ...c, where: "act" }, "run", () => true, 2), []);
  c = tested(c, "run", 1);
  assert.deepEqual([at(c, "p").next, c.acts, c.more], [3, [], 0]);
  assert.equal(at(tested(c, "p", 0), "p").next, 0);
});

void test("what hinders those who have tested already waits for their next test, and for that one alone", () => {
  let c = start("chase", [row("p", "b", 1), row("q", "b", 2), row("run", "a", 5)]);
  const raised = () => ["p", "q"].map((id) => partsOf(c, id, () => true, 2));
  c = tested(tested(c, "p", 1), "q", 1);
  c = tested({ ...c, acts: [{ id: "m", text: "Sway", won: true, does: "harder", by: 2 }] }, "run", 0);
  assert.equal(c.round, 2);
  assert.deepEqual(raised(), [[{ key: "next", n: 2 }], [{ key: "next", n: 2 }]]);
  c = tested(tested(tested(c, "p", 0), "q", 0), "run", 0);
  assert.deepEqual([c.round, raised()], [3, [[], []]]);
});

void test("those who go together make one test, those who cannot pay raise it, and they leave it together", () => {
  let c = start("chase", [row("ash", "b", 5), row("bram", "b", 2), row("run", "a", 1), row("two", "a", 9)]);
  assert.equal(together(c, "bram", "run"), c);
  c = together(c, "bram", "ash");
  assert.deepEqual(order(c), ["run", "ash", "two"]);
  assert.deepEqual(partsOf(c, "ash", (x) => x.id !== "bram", 2), [{ key: "cannot", n: 2, name: "bram" }]);
  const lost = tested(tested(c, "run", 0), "ash", -1);
  assert.deepEqual([at(lost, "ash").out?.why, at(lost, "bram").out?.why], ["behind", "behind"]);
  c = alone(c, "ash");
  assert.deepEqual([order(c), crewOf(c, "bram").length], [["run", "bram", "ash", "two"], 1]);
});

void test("a side spends one Investigative point a round", () => {
  let c = start("chase", [row("run", "a", 1), row("p", "b", 2), row("q", "b", 3)]);
  c = tested(tested(c, "run", 0), "p", 0, { point: "Charm" });
  assert.deepEqual(c.used, { b: "Charm" });
  assert.deepEqual(tested(c, "q", 0).used, {});
});

void test("a pursuer beaten by enough loses the trail, where the GM says so", () => {
  const c = start("chase", [row("run", "a", 1), row("p", "b", 2), row("q", "b", 3)], { trail: 3 });
  assert.equal(at(tested(tested(c, "run", 4), "p", 1), "p").out?.why, "lost");
  assert.equal(at(tested(tested(c, "run", 4), "p", 2), "p").out, null);
});

void test("runners scatter, and whoever nobody follows gets away", () => {
  const c = start("chase", [row("r1", "a", 1), row("r2", "a", 2), row("p", "b", 3)]);
  const next = scattered(c, ["r2"]);
  assert.deepEqual([at(next, "r1").out?.why, next.up], ["away", "r2"]);
});

void test("a race adds up the leads, marks where each round started, and a tie takes one round more", () => {
  let c = start("race", [row("x", "a", 1), row("y", "a", 2)], { rounds: 2 });
  c = tested(tested(tested(c, "x", 4), "y", 0), "x", 0);
  assert.deepEqual(startsOf(c, at(c, "x")), [{ at: 0, rounds: [1] }, { at: 4, rounds: [2] }]);
  assert.deepEqual(startsOf(c, at(c, "y")), [{ at: 0, rounds: [1, 2] }]);
  c = tested(c, "y", 4);
  assert.deepEqual(c.over, ["x", "y"]);
  c = oneMore(c);
  assert.deepEqual([c.round, c.rounds, c.up, c.over], [3, 3, "x", null]);
  assert.deepEqual(tested(tested(c, "x", 1), "y", -1).over, ["x"]);
});

void test("a side that wins by its lead travels to its own end, from the other or from between them", () => {
  const line = (/** @type {any} */ a, /** @type {any} */ b) => leadLine(contestFrom({ rows: [row("run", "a", 1, { hist: { 1: 2, 2: 3 } }), row("p", "b", 1, { hist: { 1: 4 } })], wins: { a: { wins: "", at: 0, ...a }, b: { wins: "", at: 0, ...b } } }), () => 5);
  const one = line({ wins: "lead", at: 20 }, { wins: "empty" });
  // the other side's lead takes nothing off it
  assert.deepEqual(one?.runs, [{ side: "a", n: 5, from: 0, long: 0.25 }]);
  assert.deepEqual(one.ticks.map((x) => [x.n, x.at]), [[0, 0], [5, 0.25], [10, 0.5], [15, 0.75], [20, 1]]);
  assert.deepEqual(line({ wins: "lead", at: 12 }, { wins: "lead", at: 8 })?.runs, [{ side: "b", n: 4, from: 0.2, long: 0.2 }, { side: "a", n: 5, from: 0.4, long: 0.25 }]);
  assert.deepEqual(line({ wins: "lead", at: 12 }, { wins: "lead", at: 8 })?.ticks.map((x) => x.n), [5, 8, 0, 5, 12]);
  // where no side wins by a lead, or nobody has said by what number, there is none to show
  assert.deepEqual([line({}, {}), line({ wins: "empty" }, {}), line({}, { wins: "lead" })], [null, null, null]);
});

void test("a racer who failed wins nothing by an old lead, and a race with nobody left is over", () => {
  const race = () => start("race", [row("x", "a", 1), row("y", "a", 2), row("z", "a", 3)], { rounds: 2 });
  let c = tested(tested(tested(race(), "x", 8), "y", 1), "z", 2);
  c = tested(tested(tested(c, "x", -1), "y", 0), "z", 0);
  assert.deepEqual(c.over, ["z"]);
  c = tested(tested(race(), "x", -1), "y", -2);
  assert.deepEqual([tested(c, "z", 1).round, tested(c, "z", 1).up, tested(c, "z", 1).over], [2, "z", null]);
  assert.deepEqual(tested(c, "z", -1).over, []);
});

void test("a lead may win a race at once, and the GM may write it", () => {
  const c = start("race", [row("x", "a", 1), row("y", "a", 2)], { rounds: 9, goal: 10 });
  assert.equal(leadBy(at(leadSet(c, "y", 6), "y")), 6);
  assert.deepEqual(leadSet(c, "y", 10).over, ["y"]);
});

void test("a test raised once it had counted adds to its lead, and may turn a race already won", () => {
  let c = start("race", [row("x", "a", 1), row("y", "a", 2)], { rounds: 1 });
  c = tested(tested(c, "x", 2, { test: "t1" }), "y", 1, { test: "t2" });
  assert.deepEqual(c.over, ["x"]);
  assert.deepEqual(raised(c, "t2", 1).over, ["x", "y"]);
  assert.equal(raised(c, "t3", 1), c);
});

void test("a chase turned into a race takes who is still in it, with every lead at 0", () => {
  const c = toRace(tested(start("chase", [row("r1", "a", 1), row("r2", "a", 2), row("p", "b", 3)]), "r1", 2), 4);
  assert.deepEqual([c.kind, c.round, c.rounds, c.up, c.rows.map(leadBy)], ["race", 1, 4, "r1", [0, 0, 0]]);
});

void test("before anyone acts in a round an ability may change: the ranks sort again, and a boost waits with its own", () => {
  const to = (/** @type {string} */ key, /** @type {number} */ rank) => ({ key, ability: key, rank });
  let c = start("chase", [row("run", "a", 8, { key: "athletics", extra: 2, had: 3 }), row("p", "b", 5, { key: "athletics" })]);
  assert.equal(c.up, "p");
  c = switched(c, { run: to("burglary", 3) });
  assert.deepEqual([c.up, order(c), at(c, "run").extra, at(c, "run").had], ["run", ["run", "p"], 0, 0]);
  c = switched(c, { run: to("athletics", 8), p: to("athletics", 5) });
  assert.deepEqual([c.up, at(c, "run").extra, at(c, "run").had], ["p", 2, 3]);
  assert.equal(isFresh({ ...c, more: 1 }), false);
  c = tested(c, "p", 1);
  assert.equal(isFresh(c), false);
  assert.equal(switched(c, { run: to("burglary", 3) }), c);
  c = tested(c, "run", 1);
  assert.deepEqual([c.round, isFresh(c)], [2, true]);
});

void test("the GM puts someone back in, and a chase that was over goes on", () => {
  let c = tested(start("chase", [row("run", "a", 1), row("p", "b", 2)]), "run", -1);
  c = placed(c, "run", "");
  assert.deepEqual([c.over, c.up], [null, "p"]);
  assert.deepEqual(ended(c, "b").over, ["p"]);
});

void test("between two pools a lead or an empty pool wins, and nobody falls out by failing", () => {
  const wins = { a: { wins: "empty", at: 0 }, b: { wins: "lead", at: 15 } };
  const back = { of: "b", after: 2, to: "b", n: 10 };
  const c = start("chase", [{ id: "fleet", side: "a", rank: 1 }, { id: "pirates", side: "b", rank: 2 }], { wins, back });
  const failed = tested(c, "fleet", -3);
  assert.equal(failed.over, null);
  assert.equal(failed.rows[0].out, null);
  assert.equal(givesBack(c, failed), false);
  const ahead = tested(tested(tested(failed, "pirates", 9), "fleet", 2), "pirates", 5);
  // each side has its own, whatever the other did, and a failure adds nothing
  assert.deepEqual([sideLead(ahead, "b"), sideLead(ahead, "a"), ahead.over], [14, 2, null]);
  assert.deepEqual(ahead.made, { a: 2, b: 2 });
  assert.deepEqual(tested(tested(ahead, "fleet", 0), "pirates", 1).over, ["pirates"]);
  assert.deepEqual(tested(ahead, "fleet", 0, { dry: "b" }).over, ["fleet"]);
  assert.equal(tested(ahead, "fleet", 0, { dry: "a" }).over, null);
});

void test("an empty pool wins only once whoever has to be beaten as well is out", () => {
  const wins = { a: { wins: "empty", at: 0, beaten: "captain" }, b: { wins: "lead", at: 15 } };
  const c = start("chase", [{ id: "fleet", side: "a", rank: 1 }, { id: "pirates", side: "b", rank: 2 }, { id: "captain", side: "b", rank: 3 }], { wins });
  const dry = tested(c, "fleet", 0, { dry: "b" });
  assert.deepEqual([dry.over, stillStands(dry, "a")?.id, stillStands(dry, "b")], [null, "captain", null]);
  assert.deepEqual(placed(dry, "captain", "out").over, ["fleet"]);
  // beaten first, the pool still has to be emptied
  const first = placed(c, "captain", "out");
  assert.equal(first.over, null);
  assert.deepEqual(tested(first, "fleet", 0, { dry: "b" }).over, ["fleet"]);
});

void test("each one caught says alone what they do, and may take it back", { tags: ["@antagonist.contests.9"] }, () => {
  const c = start("chase", [{ id: "one", side: "a", rank: 1 }, { id: "two", side: "a", rank: 2 }, { id: "ada", side: "b", rank: 3 }]);
  assert.equal(chose(c, "one", "fight"), c);
  const over = placed(placed(c, "one", "caught"), "two", "caught");
  const both = chose(chose(chose(over, "one", "fight"), "two", "hide"), "ada", "fight");
  assert.deepEqual(both.choices, { one: "fight", two: "hide" });
  assert.equal(chose(both, "one", "fight").choices.one, "");
});

void test("points come back once the chase goes on past that many tests, not at one that ends it", { tags: ["@antagonist.chase-on-beat.5"] }, () => {
  const wins = { a: { wins: "empty", at: 0 }, b: { wins: "lead", at: 15 } };
  const c = { ...start("chase", [row("fleet", "a", 1), row("pirates", "b", 2)], { wins, back: { of: "b", after: 7, to: "b", n: 10 }, made: { a: 6, b: 6 } }), up: "pirates" };
  assert.equal(givesBack(c, tested(c, "pirates", 3)), true);
  // the test that empties the pool, or reaches the lead, ends it there
  assert.equal(givesBack(c, tested(c, "pirates", 3, { dry: "b" })), false);
  assert.equal(givesBack(c, tested(c, "pirates", 15)), false);
});

void test("a side that wins by a lead waits for its number", { tags: ["@antagonist.chase-on-beat.14"] }, () => {
  const says = (/** @type {any} */ a) => saysLeads(contestFrom({ rows: [], wins: { a: { wins: "", at: 0, ...a }, b: { wins: "", at: 0 } } }));
  assert.deepEqual([says({}), says({ wins: "empty" }), says({ wins: "lead" }), says({ wins: "lead", at: 1 })], [true, true, false, true]);
});
