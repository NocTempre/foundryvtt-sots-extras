/** The list of the books' rules, held to the tests it names (tools/coverage.mjs). */
import { test } from "node:test";
import assert from "node:assert/strict";
import { faults, load } from "../../tools/coverage.mjs";

void test("every rule on the list has a page, a state, and a live test or a reason", () => {
  const { rows, tags } = load();
  assert.ok(rows.length > 400, "the list was read");
  assert.deepEqual(faults(rows, tags), []);
});
