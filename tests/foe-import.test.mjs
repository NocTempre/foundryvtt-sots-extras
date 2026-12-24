import { test } from "node:test";
import assert from "node:assert/strict";
import { foeFields } from "../scripts/importer/foe.mjs";
import { foeAt } from "../scripts/importer/foes.mjs";

/** A foe whose ops are what they read. */
const fieldsFor = (/** @type {any} */ row) => foeFields(foeAt({ page: 1, boxes: [], fields: {}, ...row }, (op) => /** @type {any} */ (op).says));
const says = (/** @type {any} */ value) => /** @type {any} */ ({ says: value });

void test("a foe's values land on the foe sheet's own fields, its tracks full", () => {
  const { update } = fieldsFor({ fields: { name: says("A foe"), hitThreshold: says(4), health: says(7), healthPerHero: says(true), refresh: says(2) }, none: ["morale"] });
  for (const [key, value] of Object.entries({ "name": "A foe", "system.stats.hitThreshold": 4, "system.resources.health.min": 0, "system.resources.health.max": 7, "system.resources.health.value": 7, "flags.sots-extras.foe.perHero.health": true, "flags.sots-extras.foe.refresh": 2 })) assert.equal(update[key], value, key);
});

void test("a name printed over two lines reads as one", () => {
  assert.equal(fieldsFor({ fields: { name: says("First line\nsecond line") } }).update.name, "First line second line");
});

void test("a foe's pool named after a General ability is that ability, by key", () => {
  const pools = [{ name: says("Menace"), n: says(6) }, { name: says("Burglary"), n: says(10) }];
  const { update, specials } = fieldsFor({ pools, specials: [{ name: says("Loom"), cost: says(2) }] });
  assert.deepEqual(update["flags.sots-extras.foe.pools"], [{ id: "imported", name: "Menace", value: 6, max: 6 }, { id: "imported2", name: "Burglary", value: 10, max: 10, key: "burglary" }]);
  assert.equal(specials[0].pool, "imported", "its own pool pays for its specials");
});
