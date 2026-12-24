import { test } from "node:test";
import assert from "node:assert/strict";
import { CUSTOM, OFF, picked } from "../scripts/pick-math.mjs";

const entries = [{ id: "low", name: "Low wall", n: 1 }, { id: "open", name: "In the open", n: -1 }];

void test("a pick is off, one of the table's, or one of the user's own", () => {
  assert.equal(picked({ pick: OFF }, entries, "Custom"), null);
  assert.equal(picked({ pick: "gone" }, entries, "Custom"), null);
  assert.deepEqual(picked({ pick: "open", label: "x", n: 9 }, entries, "Custom"), entries[1]);
  assert.deepEqual(picked({ pick: CUSTOM, label: " A cart ", n: "2" }, entries, "Custom"), { id: CUSTOM, name: "A cart", n: 2 });
  assert.deepEqual(picked({ pick: CUSTOM, label: "", n: "" }, entries, "Custom"), { id: CUSTOM, name: "Custom", n: 0 });
});
