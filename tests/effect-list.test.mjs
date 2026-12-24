import { test } from "node:test";
import assert from "node:assert/strict";
import { effectsFrom } from "../scripts/importer/effect-list.mjs";

/** @type {any} */
const op = { op: "text" };

void test("an effect takes its name from the page, and one that is not found is named as missing", () => {
  const rows = [
    { key: "effect1", page: 3, name: op, icon: "aura", stat: "armor", how: "least" },
    { key: "effect2", page: 4, name: op, icon: "aura", stat: "note" },
  ];
  assert.deepEqual(effectsFrom(rows, (_, page) => (page === 3 ? "made-up glow" : "")), {
    rows: [{ key: "effect1", name: "Made-up glow", icon: "icons/svg/aura.svg", stat: "armor", how: "least" }],
    misses: ["effect2"],
  });
});
