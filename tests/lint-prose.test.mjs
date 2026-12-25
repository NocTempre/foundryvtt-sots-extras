import { test } from "node:test";
import assert from "node:assert/strict";
import { SURE, printsOf, proseIn } from "../tools/lint-prose.mjs";

const SAID = "When the old heron lands on the roof of the mill, the miller has to leave his grain for the day and row to the other bank.";
const known = new Set(printsOf(SAID).map(({ hash }) => hash));

void test("the hashes hold no word", () => {
  assert.ok(known.size > 3);
  assert.ok([...known].every((h) => /^[\da-f]{10}$/u.test(h)));
});

void test("a stretch long enough is found wherever it starts, in any case and over a line's end", () => {
  const words = SAID.split(" ");
  for (let i = 0; i + SURE <= words.length; i++) assert.deepEqual(proseIn(`one\n * ${words.slice(i, i + SURE).join("\n * ").toUpperCase()}`, known).length > 0, true, `from word ${i}`);
  assert.deepEqual(proseIn(`First.\nSecond: ${SAID}`, known)[0], 2);
});

void test("a few words in common are no sentence, nor is a list", () => {
  assert.deepEqual(proseIn("the roof of the mill has to be mended before the rain", known), []);
  assert.deepEqual(printsOf("Heron Mill Roof Grain Bank Row Day Miller Old Boat"), []);
});
