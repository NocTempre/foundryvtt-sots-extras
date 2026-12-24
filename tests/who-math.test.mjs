import { test } from "node:test";
import assert from "node:assert/strict";
import { moved, slotted } from "../scripts/adventure/who-math.mjs";

void test("a card goes before the one it is dropped on, or last", () => {
  assert.deepEqual(moved(["a", "b", "c"], "c", "a"), ["c", "a", "b"]);
  assert.deepEqual(moved(["a", "b", "c"], "a", "c"), ["b", "a", "c"]);
  assert.deepEqual(moved(["a", "b", "c"], "a", ""), ["b", "c", "a"]);
  assert.deepEqual(moved(["a", "b"], "a", "a"), ["a", "b"]);
  assert.deepEqual(moved(["a", "b"], "x", "a"), ["a", "b"]);
});

void test("a hero who sits the scene out keeps their place in the party", () => {
  assert.deepEqual(slotted(["a", "away", "b", "c"], ["c", "a", "b"]), ["c", "away", "a", "b"]);
  assert.deepEqual(slotted(["a", "b"], ["b", "gone", "a"]), ["b", "a"]);
});
