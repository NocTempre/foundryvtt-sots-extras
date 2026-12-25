import assert from "node:assert/strict";
import { test } from "node:test";
import { against, inOrder, mayTest, raised, tested } from "../scripts/rules/contest-math.mjs";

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

void test("the lowest rank goes first, then a foe, and one with no rank before them all; whoever bolts is before those", () => {
  const p = (/** @type {string} */ uuid, /** @type {number|null} */ rank, foe = false) => ({ uuid, rank, foe });
  const all = [p("hero", 3), p("last", 8), p("foe", 3, true), p("slow", 9, true), p("unranked", null, true), p("new", 0)];
  assert.deepEqual(inOrder(all).map((r) => r.uuid), ["unranked", "new", "foe", "hero", "last", "slow"]);
  assert.deepEqual(inOrder(all, "last").map((r) => r.uuid), ["last", "unranked", "new", "foe", "hero", "slow"]);
});
