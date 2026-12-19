import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { TABLES } from "../scripts/rules/table-store.mjs";

test("every rules table's file is one the rules know, under its own name", () => {
  const files = fs.readdirSync(new URL("../scripts/rules/tables/", import.meta.url)).map((f) => f.replace(".mjs", "")).sort();
  assert.deepEqual(Object.keys(TABLES).sort(), files);
  for (const [id, spec] of Object.entries(TABLES)) assert.equal(spec.id, id);
});
