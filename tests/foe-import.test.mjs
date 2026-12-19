import { test } from "node:test";
import assert from "node:assert/strict";
import { foeUpdate, oneOfAKind } from "../scripts/importer/foe.mjs";

test("a foe's values land on the foe sheet's own fields, its tracks full", () => {
  const { update, attacks, misses } = foeUpdate({ name: "A foe", hitThreshold: 4, health: 7, healthPerHero: true, swayBonus: 2, swayDamage: -1 });
  assert.deepEqual(update, {
    name: "A foe",
    "system.stats.hitThreshold": 4,
    "system.resources.health.min": 0,
    "system.resources.health.max": 7,
    "system.resources.health.value": 7,
    "flags.sots-extras.foe.perHero.health": true,
  });
  // attacks are the foe's ability items, one per combat ability the book gives
  assert.deepEqual(attacks, [{ ability: "sway", bonus: 2, modifier: -1, fixed: 0 }]);
  assert.deepEqual(misses, []);
});

test("a value the book did not yield is reported, never written", () => {
  const { update, misses } = foeUpdate({ armor: null, grit: 1 });
  assert.deepEqual(update, { "system.stats.grit": 1 });
  assert.deepEqual(misses, ["armor"]);
});

test("a name printed over two lines reads as one", () => {
  assert.deepEqual(foeUpdate({ name: "First line\nsecond line" }).update, { name: "First line second line" });
});

test("a foe's pool named after a General ability is that ability, by key", () => {
  assert.deepEqual(foeUpdate({ pool: "Pool: Burglary 10" }).update["flags.sots-extras.foe.pools"], [{ id: "imported", name: "Burglary", value: 10, max: 10, key: "burglary" }]);
  assert.deepEqual(foeUpdate({ pool: "Pool: Menace 6" }).update["flags.sots-extras.foe.pools"], [{ id: "imported", name: "Menace", value: 6, max: 6 }]);
});

test("one person is told from a sort of which several stand on the map", () => {
  const of = (name, max) => oneOfAKind({ name, "system.resources.health.max": max });
  assert.ok(of("Pim, a Baker", 9));
  assert.ok(of("Pim, a Ghost", undefined));
  assert.ok(!of("Bakers (six in all)", 9));
  assert.ok(!of("A baker", 1));
});
