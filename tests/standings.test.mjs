import { test } from "node:test";
import assert from "node:assert/strict";
import { reputes, standings, stepPoint } from "../scripts/sheet/standings.mjs";

const line = (/** @type {string} */ id, /** @type {string} */ name, more = {}) => ({ id, name, side: "against", ...more });

void test("the adventure's factions stand first, then the world's, then any other a hero has points with", () => {
  const heroes = [
    { allegiances: [line("a", "Rope makers", { uuid: "J.r2", rating: 2, pool: 1, unranked: 1 }), line("b", "The Baker", { side: "for", rating: 1, pool: 0, unranked: 2 }), line("c", "Bakers", { rating: 1, pool: 1 })] },
    { allegiances: [line("d", "Lantern stalls", { unranked: 1 }), line("e", "Nobody yet"), line("f", "", { rating: 1 })] },
  ];
  const { adventure, world } = standings(heroes, { adventure: [{ name: "Rope guild", uuid: "J.r2" }], world: [{ name: "Bakers", uuid: "J.b" }, { name: "Rope guild", uuid: "J.r1" }, { name: "Clerks" }] });
  assert.deepEqual(adventure, [{ name: "Rope guild", uuid: "J.r2", none: true, cells: [[{ kind: "enemy", entry: "a", now: 1, most: 2 }, { kind: "grudge", entry: "a", now: 1, most: 1 }], []] }]);
  assert.deepEqual(world.map((r) => [r.name, r.none]), [["Bakers", false], ["Clerks", true], ["Lantern stalls", true]]);
  assert.deepEqual(world[0]?.cells[0]?.map((p) => p.kind), ["ally", "favor", "enemy"]);
});

void test("a hero's Repute stands on its own", () => {
  assert.deepEqual(reputes([{ repute: { kind: "low", most: 2, now: 1 } }, { repute: { kind: "", most: 0, now: 0 } }, {}]), [[{ kind: "low", entry: "", now: 1, most: 2 }], [], []]);
});

void test("a point is spent and given back, and never past what there is", () => {
  const sheet = { allegiances: [line("r", "Rope makers", { rating: 2, pool: 1, unranked: 1 })], repute: /** @type {const} */ ({ kind: "low", most: 2, now: 2 }) };
  const step = (/** @type {import("../scripts/sheet/standings.mjs").Kind} */ kind, /** @type {1|-1} */ by, entry = "r") => /** @type {any} */ (stepPoint(sheet, kind, entry, by));
  assert.deepEqual([step("enemy", -1).was, step("enemy", -1).now, step("enemy", -1).value[0].pool], [1, 0, 0]);
  assert.equal(step("enemy", 1).value[0].pool, 2);
  assert.equal(step("grudge", -1).value[0].unranked, 0);
  assert.equal(stepPoint({ allegiances: [line("r", "Rope makers", { rating: 2, pool: 2 })] }, "enemy", "r", 1), null);
  assert.equal(stepPoint({ allegiances: [line("r", "Rope makers")] }, "grudge", "r", -1), null);
  assert.equal(step("enemy", -1, "gone"), null);
  assert.deepEqual(step("low", -1).value, { kind: "low", most: 2, now: 1 });
  assert.equal(step("low", 1), null);
  assert.equal(step("high", -1), null);
});
