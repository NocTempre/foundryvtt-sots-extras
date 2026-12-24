import { test } from "node:test";
import assert from "node:assert/strict";
import { byScene } from "../scripts/adventure/found-list.mjs";

void test("found clues group by scene, in scene order, unplaced last", () => {
  const got = byScene([
    { scene: 3, name: "b" },
    { scene: null, name: "z" },
    { scene: 1, name: "c" },
    { scene: 3, name: "a" },
    { scene: 0, name: "y" },
  ]);
  assert.deepEqual(got.map((g) => [g.scene, g.clues.map((c) => c.name)]), [
    [1, ["c"]],
    [3, ["a", "b"]],
    [null, ["y", "z"]],
  ]);
});

void test("no clues, no groups", () => {
  assert.deepEqual(byScene([]), []);
});
