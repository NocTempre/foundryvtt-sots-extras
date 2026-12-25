import assert from "node:assert/strict";
import { test } from "node:test";
import { against, closed, inOrder, joined, lastSet, mayTest, opened, raised, tested, upSet } from "../scripts/rules/contest-math.mjs";

const row = (/** @type {string} */ id, /** @type {"a"|"b"} */ side) => ({ id, name: id, uuid: id, side, difficulty: 5, extra: 0, out: false, done: false, last: null });
/** @returns {import("../scripts/rules/contest-math.mjs").Contest} */
const start = (/** @type {any[]} */ ...rows) => ({ kind: "contest", key: "k", ability: "K", round: 1, rows, over: null });

void test("a contest goes turn by turn until one fails, and a round clears what it changed", () => {
  let c = start(row("x", "a"), { ...row("y", "b"), extra: 2 });
  assert.equal(against(c.rows[1]), 7);
  assert.equal(mayTest(c), "x");
  assert.equal(tested(c, "y", 3), c);
  c = tested(c, "x", 0);
  assert.equal(mayTest(c), "y");
  c = tested(c, "y", 2);
  assert.equal(c.round, 2);
  assert.equal(against(c.rows[1]), 5);
  c = tested(c, "x", -1);
  assert.deepEqual(c.over, ["y"]);
  assert.equal(mayTest(c), null);
});

void test("a test raised once it had counted says so, and one that is not in it changes nothing", () => {
  const c = tested(start(row("x", "a"), row("y", "b")), "x", 2, "t1");
  assert.equal(raised(c, "t1", 1).rows[0].last, 3);
  assert.equal(raised(c, "t3", 1), c);
});

void test("with the pen on nothing goes on or ends, and a turn is made anew by hand", { tags: ["@antagonist.contest-pen.6"] }, () => {
  // both have tested, so round 2 has begun
  const c = tested(tested(start(row("x", "a"), row("y", "b")), "x", 1), "y", 2);
  const back = closed(upSet({ ...opened(c), round: 1 }, "y"));
  assert.deepEqual([back.round, mayTest(back), back.rows.map((r) => r.last)], [1, "y", [1, null]]);
  assert.equal(tested(back, "y", 0).round, 2);
  const lost = lastSet(opened(c), "y", -1);
  assert.equal(lost.over, null);
  assert.equal(closed(lastSet(lost, "y", 3)).over, null, "corrected before the pen is off");
  assert.deepEqual(closed(lost).over, ["x"]);
  assert.equal(closed(upSet(lost, "y")).rows[1].out, false, "whoever tests next is in it");
  const alone = { ...opened(c), rows: c.rows.map((r) => ({ ...r, side: /** @type {"a"} */ ("a") })) };
  assert.equal(closed(alone), alone, "nobody wins for want of another side");
  assert.equal(opened(closed(lost)).open, false, "one that is over stays so");
});

void test("someone who comes in stands behind those who go before them, and tests from the next round on", () => {
  const c = opened(start(row("x", "a"), row("y", "b")));
  const now = closed(joined(c, row("z", "b"), (r) => r.id === "x"));
  assert.deepEqual(now.rows.map((r) => r.id), ["x", "z", "y"]);
  const round = tested(tested(now, "x", 0), "y", 0);
  assert.deepEqual([round.round, mayTest(tested(round, "x", 0))], [2, "z"]);
});

void test("the lowest rank goes first, then a foe, and one with no rank before them all; whoever bolts is before those", () => {
  const p = (/** @type {string} */ uuid, /** @type {number|null} */ rank, foe = false) => ({ uuid, rank, foe });
  const all = [p("hero", 3), p("last", 8), p("foe", 3, true), p("slow", 9, true), p("unranked", null, true), p("new", 0)];
  assert.deepEqual(inOrder(all).map((r) => r.uuid), ["unranked", "new", "foe", "hero", "last", "slow"]);
  assert.deepEqual(inOrder(all, "last").map((r) => r.uuid), ["last", "unranked", "new", "foe", "hero", "slow"]);
});
