import { test } from "node:test";
import assert from "node:assert/strict";
import { altNow, namesAttack } from "../scripts/rules/foe-alt.mjs";

void test("a foe's other number holds when the GM says so, or when its words name the attack", () => {
  assert.equal(altNow({ n: 7, when: "lid up", on: true }), 7);
  assert.equal(altNow({ n: 7, when: "lid up" }, { ability: "warfare" }), null);
  assert.equal(altNow({ n: 0, when: "Sorcery and jam" }, { ability: "sorcery" }), 0);
  assert.equal(altNow({ n: 0, when: "copper spoons" }, { ability: "warfare", tags: ["Copper"] }), 0);
  assert.equal(altNow({ n: null, on: true }), null);
  assert.equal(altNow(undefined, { ability: "sway" }), null);
});

void test("words that make an exception, or only hold part of a word, name no attack", () => {
  assert.ok(!namesAttack("all but Sorcery", { ability: "sorcery" }));
  assert.ok(!namesAttack("swaying", { ability: "sway" }));
  assert.ok(!namesAttack("", { ability: "" }));
});
