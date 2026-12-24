import { test } from "node:test";
import assert from "node:assert/strict";
import { ranksIn, sidesIn } from "../scripts/sheet/template-text.mjs";

void test("a template's lists read as names and ranks, over broken lines and group labels", () => {
  assert.deepEqual(ranksIn("Loud Abilities: Juggling 2, Cat’s\nGrin 1\nQuiet Abilities: Napping 1 (vs. Noise)\nOther Abilities: Humming\n3, Hopping 10"), [
    { name: "Juggling", rank: 2 }, { name: "Cat’s Grin", rank: 1 }, { name: "Napping", rank: 1 }, { name: "Humming", rank: 3 }, { name: "Hopping", rank: 10 },
  ]);
  assert.deepEqual(sidesIn("Allegiances: Ally: Lamp\nWardens 2, Enemy: Ferrymen 1"), [{ name: "Lamp Wardens", side: "for", rating: 2 }, { name: "Ferrymen", side: "against", rating: 1 }]);
  assert.deepEqual(ranksIn(undefined), []);
});
