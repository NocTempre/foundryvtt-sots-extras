import { test } from "node:test";
import assert from "node:assert/strict";
import { hashed, namesIn } from "../tools/lint-names.mjs";

const known = hashed("# made up\nOld Grey Heron\nHeron’s Rest\nBrill\n~wort\n", "salt");

void test("the hashes hold no name", () => {
  assert.equal(known.hashes.length, 4);
  assert.ok(known.hashes.every((h) => /^[\da-f]{8}$/u.test(h)));
});

void test("a name is found as whole words in its own case, whatever stands between them", () => {
  assert.deepEqual(namesIn("the Old Grey Heron, Heron's Rest and Brill", known), [14, 12, 5]);
  assert.deepEqual(namesIn("an old grey heron, Brilliant, gearBrill", known), []);
});

void test("a marked word is found inside a longer one, in any case", () => {
  assert.deepEqual(["gearWort", "WORT", "wort-root"].map((l) => namesIn(l, known)), [[4], [4], [4]]);
  assert.deepEqual(namesIn("worth", known), []);
});
