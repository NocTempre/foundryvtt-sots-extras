import { test } from "node:test";
import assert from "node:assert/strict";
import { columnsOf, rowOf } from "../scripts/rules/table-schema.mjs";
import abilityGroups from "../scripts/rules/tables/abilityGroups.mjs";
import { INVESTIGATIVE, groupRows } from "../scripts/sheet/layout.mjs";
import { ABILITIES } from "../scripts/sheet/abilities.mjs";

void test("the ability groups seed is the blank sheet's own, and fits its table", () => {
  const rows = groupRows();
  assert.deepEqual(rows.map((r) => r.name), [...INVESTIGATIVE.map((g) => g.group), "General"]);
  const keys = rows.flatMap((r) => r.abilities.map((a) => a.key));
  assert.deepEqual(new Set(keys), new Set(ABILITIES.filter((a) => a.kind !== "track").map((a) => a.key)));
  const columns = columnsOf(abilityGroups);
  for (const row of rows) assert.deepEqual(rowOf(columns, row), row);
});
