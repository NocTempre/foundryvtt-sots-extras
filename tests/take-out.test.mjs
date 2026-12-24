import assert from "node:assert/strict";
import { test } from "node:test";
import { planOf, wholeOf } from "../scripts/importer/take-out-math.mjs";

const foe = { name: "Ash Warden", ownership: { default: 0 }, _stats: { modifiedTime: 1 }, system: { notes: "", health: { value: 6, max: 6 } }, effects: [], items: [{ name: "Cinders", sort: 1000 }], flags: { "sots-extras": { said: [["name", "x"]], foe: { goon: true } } } };

void test("play, sharing and tidying leave a document as the import left it", () => {
  const played = { ...foe, effects: [{ name: "Dazed" }], ownership: { default: 2 }, _stats: { modifiedTime: 9 }, folder: "f", system: { notes: "", health: { max: 6, value: 1 } }, flags: { "sots-extras": { said: [], whole: "k", foe: { goon: true, refreshed: true, given: { pool: "party", n: 3 } } } } };
  assert.equal(wholeOf(played), wholeOf(foe));
});

void test("a value typed, a blank filled or a thing added shows", () => {
  for (const other of [{ ...foe, name: "Ash Reeve" }, { ...foe, system: { ...foe.system, notes: "Owes the miller." } }, { ...foe, system: { ...foe.system, health: { value: 6, max: 7 } } }, { ...foe, items: [...foe.items, { name: "Bell" }] }]) {
    assert.notEqual(wholeOf(other), wholeOf(foe));
  }
});

void test("what stays keeps what it uses, down the line", () => {
  const row = (/** @type {string} */ id, /** @type {string[]} */ usedBy = [], /** @type {string[]} */ reasons = []) => ({ id, usedBy, reasons });
  const plan = planOf([row("journal", ["scene"]), row("scene", [], ["changed"]), row("special", ["foe"]), row("foe", ["scene"]), row("spare", ["other"]), row("free", ["gone"]), row("gone")]);
  assert.deepEqual([...plan].filter(([, p]) => p.goes).map(([id]) => id), ["free", "gone"]);
  assert.equal(plan.get("special")?.by, "foe");
  assert.equal(plan.get("spare")?.by, "other", "a user the book did not bring stays");
  assert.equal(plan.get("scene")?.by, "", "one with its own reason names no user");
});
