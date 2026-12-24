import { test } from "node:test";
import assert from "node:assert/strict";
import { comeTo, landsOf } from "../scripts/sheet/lands.mjs";

const ally = { id: "a", name: "Rope makers", side: "for", rating: 2, pool: 1 };
const enemy = { id: "b", name: "Bell ringers", side: "against", rating: 1, pool: 1 };

void test("Allegiances wait at home while the hero is away, and come back as they were", () => {
  const home = { allegiances: [ally, enemy] };
  assert.equal(landsOf(home), null);
  assert.deepEqual(comeTo(home, " "), {});
  const away = { ...home, ...comeTo(home, "The coast") };
  assert.deepEqual([away.land, away.allegiances], ["The coast", []]);
  assert.deepEqual(landsOf(away), { land: "The coast", aside: [{ land: "", names: "Rope makers +2, Bell ringers −1" }], allies: 2, enemies: 1 });
  const placed = { ...away, allegiances: [{ id: "c", name: "Pilots", side: "for", rating: 1, pool: 1 }] };
  assert.equal(landsOf(placed)?.allies, 1);
  const back = { ...placed, ...comeTo(placed, "") };
  assert.deepEqual(back.allegiances.map((/** @type {any} */ a) => [a.name, a.rating, a.pool]), [["Rope makers", 2, 1], ["Bell ringers", 1, 1]]);
  assert.deepEqual(landsOf(back), { land: "", aside: [{ land: "The coast", names: "Pilots +1" }], allies: 0, enemies: 0 });
  // a second visit finds what was placed there
  assert.equal(comeTo(back, "The coast").allegiances?.[0].name, "Pilots");
});
