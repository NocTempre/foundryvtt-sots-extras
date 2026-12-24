import assert from "node:assert/strict";
import { test } from "node:test";
import { planOf, wholeOf, writtenOf } from "../scripts/importer/take-out-math.mjs";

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

void test("a field a later version adds, blank, is nothing written; a value typed or emptied is", () => {
  const blank = { name: "", system: { notes: "", many: 1, costs: { health: "" }, rows: [] }, flags: {} };
  const was = { name: "Ash", system: { notes: "x", many: 1, rows: [{ stat: "a", n: 0 }] }, flags: { m: { goon: true } } };
  const now = { name: "Ash", system: { notes: "x", many: 1, costs: { health: "" }, rows: [{ stat: "a", n: 0, of: "", more: null }] }, flags: { m: { goon: true, tags: [] } } };
  assert.deepEqual(writtenOf(was, blank), { name: "Ash", system: { notes: "x", rows: [{ stat: "a", n: 0 }] }, flags: { m: { goon: true } } });
  assert.deepEqual(writtenOf(now, blank), writtenOf(was, blank));
  for (const system of [{ ...now.system, notes: "" }, { ...now.system, many: 2 }, { ...now.system, costs: { health: "1" } }, { ...now.system, rows: [] }]) {
    assert.notDeepEqual(writtenOf({ ...now, system }, blank), writtenOf(was, blank));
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
