import { test } from "node:test";
import assert from "node:assert/strict";
import { splitFields } from "../scripts/importer/rules-fields.mjs";

test("a single value keeps its key; a table cell lands in its row and column", () => {
  assert.deepEqual(splitFields({ critMargin: 3, "difficulty.1.n": 5, "difficulty.0.name": "Light", "healthBands.2.edge": 4 }), {
    values: { critMargin: 3 },
    tables: { difficulty: [{ name: "Light" }, { n: 5 }], healthBands: [{}, {}, { edge: 4 }] },
  });
});
