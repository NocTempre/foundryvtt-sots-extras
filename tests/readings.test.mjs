import assert from "node:assert/strict";
import { test } from "node:test";
import { kindOfOp, typedIn, valueOf, withReading } from "../scripts/importer/readings.mjs";

void test("a typed reading is a value of the kind its op reads", () => {
  assert.equal(valueOf(kindOfOp("number"), " 7 "), 7);
  assert.equal(valueOf(kindOfOp("dots"), "seven"), null);
  assert.equal(valueOf(kindOfOp("flag"), "false"), false);
  assert.deepEqual(valueOf(kindOfOp("bullets"), "one\n\n two "), ["one", "two"]);
  assert.equal(valueOf(kindOfOp("text"), "  "), null);
});

void test("a reading is kept by book, entry and field, and a blank one is dropped", () => {
  const one = withReading([], "a", "x", "name", "Ann");
  const two = withReading(one, "b", "x", "name", "Bea");
  assert.deepEqual(typedIn(two, "a", "x"), { name: "Ann" });
  assert.deepEqual(typedIn(withReading(two, "a", "x", "name", "Eve"), "a", "x"), { name: "Eve" });
  assert.deepEqual(typedIn(withReading(two, "a", "x", "name", null), "a", "x"), {});
});
