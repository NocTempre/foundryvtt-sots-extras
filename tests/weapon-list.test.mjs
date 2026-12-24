import { test } from "node:test";
import assert from "node:assert/strict";
import { weaponList } from "../scripts/importer/weapon-list.mjs";

const run = (/** @type {number} */ x, /** @type {number} */ y, /** @type {string} */ str) => /** @type {any} */ ({ x, y, str, w: str.length * 5, h: 10 });

test("a weapon's row takes what stands around its size", () => {
  const list = weaponList(
    [run(10, 20, "Stick"), run(100, 20, "Small"), run(150, 20, "Near"), run(250, 20, "+0"), run(10, 41, "Long stick (for"), run(10, 54, "washing)"), run(100, 47, "Large"), run(150, 41, "Near/"), run(150, 54, "Far"), run(200, 47, "Hard +2"), run(250, 47, "-1"), run(300, 41, "Wet 1;"), run(300, 54, "Odd")],
    { page: 1, rows: [10, 60], columns: { name: [0, 90], size: [95, 140], range: [145, 190], price: [195, 240], modifier: [245, 290], tags: [295, 400] }, bands: { near: 1, far: 2 }, thrown: { names: "^Long", to: "far" } },
  );
  assert.deepEqual(list, [
    { name: "Stick", size: "Small", ranges: [1], price: "", modifier: 0, tags: [] },
    { name: "Long stick (for washing)", size: "Large", ranges: [1, 2], price: "Hard +2", modifier: -1, tags: ["Wet 1", "Odd", "Thrown 2"] },
  ]);
});
