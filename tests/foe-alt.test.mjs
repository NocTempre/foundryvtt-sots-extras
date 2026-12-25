import { test } from "node:test";
import assert from "node:assert/strict";
import { altHits, altNow, namesAttack } from "../scripts/rules/foe-alt.mjs";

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

void test("while the GM says a foe's other number holds, its own attacks change with it", () => {
  const shield = { n: 7, when: "lid up", hits: -3 };
  assert.deepEqual(altHits({ hitThreshold: { ...shield, on: true }, grit: { n: 1, on: true } }), { n: -3, when: "lid up" });
  assert.deepEqual(altHits({ hitThreshold: shield }), { n: 0, when: "" });
  assert.deepEqual(altHits(undefined), { n: 0, when: "" });
});
