import { test } from "node:test";
import assert from "node:assert/strict";
import { allegianceLines, normalize, setAllegiance } from "../scripts/sheet/allegiance.mjs";

test("five lines, unknown slots dropped, pools kept within ratings", () => {
  const a = normalize({ lines: [{ slot: "faction13" }, { slot: "faction2", side: "enemy" }], slots: { faction2: { enemy: { rating: 2, pool: 5 } }, bogus: {} } });
  assert.equal(a.lines.length, 5);
  assert.equal(a.lines[0].slot, "");
  assert.deepEqual(a.lines[1], { slot: "faction2", side: "enemy" });
  assert.deepEqual(a.slots.faction2.enemy, { rating: 2, pool: 2 });
  assert.equal(a.slots.bogus, undefined);
});

test("a line writes its own slot and side; two lines on one slot share it", () => {
  let a = setAllegiance(undefined, 0, { slot: "faction3", side: "ally", rating: 3, pool: 3 });
  a = setAllegiance(a, 1, { slot: "faction3", side: "enemy", rating: 1, pool: 1 });
  a = setAllegiance(a, 0, { pool: 2 });
  const lines = allegianceLines(a, { faction3: "X" });
  assert.deepEqual([lines[0].rating, lines[0].pool, lines[0].name], [3, 2, "X"]);
  assert.deepEqual([lines[1].rating, lines[1].pool], [1, 1]);
});

test("a line with no slot stores nothing", () => {
  assert.deepEqual(setAllegiance(undefined, 2, { rating: 4 }).slots, {});
});
