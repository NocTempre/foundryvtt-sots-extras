import { test } from "node:test";
import assert from "node:assert/strict";
import { ABILITIES, abilityKey, birthFlags, defaultRole, keysFor, roleOf } from "../scripts/sheet/abilities.mjs";
import { hitTracks, roleFrom } from "../scripts/sheet/layout.mjs";

const flagged = (/** @type {unknown} */ key) => ({ flags: { m: { key } } });

void test("every printed ability has its own key", () => {
  assert.equal(new Set(ABILITIES.map((a) => a.key)).size, ABILITIES.length);
});

void test("an item's key is its flag, never its name", () => {
  assert.equal(abilityKey(flagged("warfare"), "m"), "warfare");
  assert.equal(abilityKey({ name: "Warfare", flags: {} }, "m"), "");
  assert.equal(abilityKey(flagged(""), "m"), "");
});

void test("a printed ability starts with the role the sheet prints for it", () => {
  assert.deepEqual(defaultRole("warfare"), { hurts: ["health"], heals: "", dodgeable: true, corruption: false, languages: false, opens: false, talentUse: "", choose: false, track: "", drain: [], tags: [] });
  assert.deepEqual(defaultRole("sorcery").hurts, ["health", "morale"]);
  assert.deepEqual(defaultRole("sway"), { hurts: ["morale"], heals: "morale", dodgeable: false, corruption: false, languages: false, opens: false, talentUse: "", choose: false, track: "", drain: [], tags: [] });
  assert.equal(defaultRole("bind-wounds").heals, "health");
  assert.equal(defaultRole("athletics").talentUse, "dodge");
  assert.equal(defaultRole("corruption").corruption, true);
  assert.equal(defaultRole("forgotten-lore").languages, true);
  assert.deepEqual(defaultRole("burglary").hurts, []);
});

void test("an item's role is its flag, never its key or name", () => {
  const typed = { name: "Warfare", flags: { m: { key: "warfare" } } };
  assert.deepEqual(roleOf(typed, "m").hurts, []);
  const own = { name: "Knife throwing", flags: { m: { key: "", role: { hurts: ["health", "nonsense"], dodgeable: 1 } } } };
  assert.deepEqual(roleOf(own, "m"), { hurts: ["health"], heals: "", dodgeable: true, corruption: false, languages: false, opens: false, talentUse: "", choose: false, track: "", drain: [], tags: [] });
});

void test("a key is offered only for the item's own kind", () => {
  assert.ok(keysFor("generalAbility").every((a) => a.kind === "general"));
  assert.ok(keysFor("investigativeAbility").some((a) => a.key === "corruption"));
  assert.ok(keysFor("generalAbility").every((a) => a.key !== "health"));
});

void test("a copy is born with the flags of the printed ability it was made from", () => {
  assert.deepEqual(birthFlags({ name: "Warfare", type: "generalAbility" }), { key: "warfare", role: defaultRole("warfare") });
  assert.deepEqual(birthFlags({ name: "Charm", type: "investigativeAbility" }), { key: "charm", role: defaultRole("charm") });
  assert.deepEqual(birthFlags({ name: "Health", type: "generalAbility", system: { linkToResource: true, resourceId: "health" } }), { key: "health", track: true });
  assert.equal(birthFlags({ name: "Charm", type: "generalAbility" }), null);
  assert.equal(birthFlags({ name: "warfare", type: "generalAbility" }), null);
  assert.equal(birthFlags({ name: "New ability", type: "generalAbility" }), null);
});

void test("Sorcery and Spot Frailty ask Health or Morale; Sorcery's hits hurt the pick", () => {
  assert.equal(defaultRole("sorcery").choose, true);
  assert.equal(defaultRole("spot-frailty").choose, true);
  assert.deepEqual(hitTracks(defaultRole("sorcery")), ["health", "morale"]);
  assert.deepEqual(hitTracks(roleFrom({ hurts: ["health", "morale"], choose: true, track: "morale" })), ["morale"]);
  assert.deepEqual(hitTracks(roleFrom({ hurts: ["health"], track: "morale" })), ["health"]);
});
