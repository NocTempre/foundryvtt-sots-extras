import { test } from "node:test";
import assert from "node:assert/strict";
import { ABILITIES, CORRUPTION_KEY, DODGE_KEY, abilityKey, birthFlags, healsOf, hurtsOf, keysFor } from "../scripts/sheet/abilities.mjs";

const flagged = (/** @type {unknown} */ key) => ({ flags: { m: { key } } });

test("every printed ability has its own key", () => {
  assert.equal(new Set(ABILITIES.map((a) => a.key)).size, ABILITIES.length);
});

test("an item's key is its flag, never its name", () => {
  assert.equal(abilityKey(flagged("warfare"), "m"), "warfare");
  assert.equal(abilityKey({ name: "Warfare", flags: {} }, "m"), "");
  assert.equal(abilityKey(flagged(""), "m"), "");
});

test("the rules' roles hang on keys", () => {
  assert.deepEqual(hurtsOf("warfare"), ["health"]);
  assert.deepEqual(hurtsOf("burglary"), []);
  assert.equal(healsOf("bind-wounds"), "health");
  assert.equal(healsOf("sway"), "morale");
  assert.equal(healsOf("stealth"), null);
  assert.equal(DODGE_KEY, "athletics");
  assert.equal(CORRUPTION_KEY, "corruption");
});

test("a key is offered only for the item's own kind", () => {
  assert.ok(keysFor("generalAbility").every((a) => a.kind === "general"));
  assert.ok(keysFor("investigativeAbility").some((a) => a.key === "corruption"));
  assert.ok(!keysFor("generalAbility").some((a) => a.key === "health"));
});

test("a copy is born with the flags of the printed ability it was made from", () => {
  assert.deepEqual(birthFlags({ name: "Warfare", type: "generalAbility" }), { key: "warfare", talent: "Cleave", combat: true });
  assert.deepEqual(birthFlags({ name: "Charm", type: "investigativeAbility" }), { key: "charm" });
  assert.deepEqual(birthFlags({ name: "Health", type: "generalAbility", system: { linkToResource: true, resourceId: "health" } }), { key: "health", track: true });
  assert.equal(birthFlags({ name: "Charm", type: "generalAbility" }), null);
  assert.equal(birthFlags({ name: "warfare", type: "generalAbility" }), null);
  assert.equal(birthFlags({ name: "New ability", type: "generalAbility" }), null);
});
