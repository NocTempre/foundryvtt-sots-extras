import assert from "node:assert/strict";
import { test } from "node:test";
import { cluesHad, freshFoe, freshProgress, freshUses } from "../scripts/adventure/reset-math.mjs";

const kept = { stats: {}, tracks: { health: { value: 0, max: 9, min: -5 } }, pools: [{ id: "p", value: 1, max: 4 }], items: [], dead: true };

void test("a foe that was hurt, paid, turned and beaten is whole again", () => {
  const { tracks, foe } = freshFoe({
    tracks: { health: { value: -2, max: 6 }, morale: { value: 5, max: 5 }, armor: undefined },
    foe: { goon: true, refreshed: true, given: { pool: "x", n: 3 }, pools: [{ id: "a", value: 0, max: 3 }, { id: "b", value: 2, max: 0 }], alt: { hitThreshold: { n: 5, when: "in fog", on: true } }, ends: { name: "salt", found: true, broken: true }, forms: [{ id: "1", name: "Man" }, { id: "2", name: "Wolf", spent: true, kept }] },
  });
  assert.deepEqual(tracks, { health: 6 });
  assert.deepEqual(foe, {
    pools: [{ id: "a", value: 3, max: 3 }, { id: "b", value: 2, max: 0 }],
    alt: { hitThreshold: { n: 5, when: "in fog", on: false } },
    ends: { name: "salt", found: false, broken: false },
    forms: [{ id: "1", name: "Man" }, { id: "2", name: "Wolf", kept: { stats: {}, tracks: { health: { value: 9, max: 9, min: -5 } }, pools: [{ id: "p", value: 4, max: 4 }], items: [], alt: {} } }],
    refreshed: false,
    given: null,
  });
});

void test("a foe nobody met has nothing to write", () => {
  const foe = { pools: [{ id: "a", value: 3, max: 3 }], alt: {}, ends: { name: "salt" }, forms: [{ id: "1", name: "" }] };
  assert.deepEqual(freshFoe({ tracks: { health: { value: 6, max: 6 } }, foe }), { tracks: {}, foe: {} });
  assert.deepEqual(freshFoe({ tracks: {}, foe: {} }), { tracks: {}, foe: {} });
  assert.deepEqual(freshUses({ source: "x", used: 0 }), {});
  assert.deepEqual(freshUses({ used: 2, off: true }), { used: 0, off: false });
});

void test("only the ticked part of the progress goes", () => {
  const progress = { found: { a: { by: "h" } }, led: { b: true }, given: ["b"], scene: 3, visited: [1, 3], focus: { 1: "x" } };
  const went = freshProgress(progress, { clues: true, places: false });
  assert.deepEqual([went.found, went.led, went.scene, went.visited], [{}, undefined, 3, [1, 3]]);
  const found = freshProgress(progress, { clues: false, places: true });
  assert.deepEqual([found.found, found.led, found.scene, found.focus], [progress.found, progress.led, undefined, undefined]);
  assert.equal(cluesHad(progress, ["a", "c"]), 3);
});
