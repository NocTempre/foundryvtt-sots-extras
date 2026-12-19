import assert from "node:assert/strict";
import { test } from "node:test";
import { against, inOrder, mayTest, tested } from "../scripts/rules/contest-math.mjs";

const row = (/** @type {string} */ id, /** @type {"a"|"b"} */ side) => ({ id, name: id, uuid: id, side, difficulty: 5, extra: 0, acts: false, out: false, done: false, lead: 0, last: null });
/** @returns {import("../scripts/rules/contest-math.mjs").Contest} */
const start = (/** @type {any} */ kind, /** @type {any[]} */ rows, rounds = 0) => ({ kind, key: "k", ability: "K", rounds, round: 1, rows, over: null });

test("a contest of two goes turn by turn until one fails", () => {
  let c = start("contest", [row("x", "a"), row("y", "b")]);
  assert.deepEqual(mayTest(c), ["x"]);
  assert.equal(tested(c, "y", 3), c);
  c = tested(c, "x", 0);
  assert.deepEqual(mayTest(c), ["y"]);
  c = tested(c, "y", 2);
  assert.equal(c.round, 2);
  c = tested(c, "x", -1);
  assert.deepEqual(c.over, ["y"]);
  assert.deepEqual(mayTest(c), []);
});

test("a chase ends when a side has no one left, and a round clears what it changed", () => {
  let c = start("chase", [row("run", "a"), row("p", "b"), row("q", "b")]);
  c.rows[0].acts = true;
  c.rows[1].extra = 2;
  assert.equal(against(c.rows[0], 2), 7);
  assert.equal(against(c.rows[1], 2), 7);
  c = tested(tested(tested(c, "q", -2), "run", 1), "p", 0);
  assert.equal(c.round, 2);
  assert.deepEqual(c.rows.map((r) => [r.out, r.acts, r.extra]), [[false, false, 0], [false, false, 0], [true, false, 0]]);
  assert.deepEqual(tested(c, "p", -1).over, ["run"]);
  assert.deepEqual(tested(c, "run", -1).over, ["p"]);
});

test("a race adds up what each beat its Difficulty by, and a tie is shared", () => {
  let c = start("race", [row("x", "a"), row("y", "b")], 2);
  c = tested(tested(c, "x", 4), "y", 1);
  c = tested(tested(c, "x", 0), "y", 3);
  assert.deepEqual(c.over, ["x", "y"]);
  assert.deepEqual(c.rows.map((r) => r.lead), [4, 4]);
  assert.deepEqual(tested(start("race", [row("x", "a"), row("y", "b")], 3), "x", -1).over, ["y"]);
});

test("the one who runs goes first, then the lowest rank, then a foe", () => {
  const p = (/** @type {string} */ id, /** @type {"a"|"b"} */ side, /** @type {number} */ rank, foe = false) => ({ id, side, rank, foe });
  const all = [p("hero", "b", 3), p("runner", "a", 8), p("foe", "b", 3, true)];
  assert.deepEqual(inOrder(all, "chase").map((r) => r.id), ["runner", "foe", "hero"]);
  assert.deepEqual(inOrder(all, "contest").map((r) => r.id), ["foe", "hero", "runner"]);
});
