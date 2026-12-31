import { test } from "node:test";
import assert from "node:assert/strict";
import { complete, groupKey, reckon, takes, turns, wholeRow } from "../scripts/rules/ranks-math.mjs";

const own = [{ key: "nobility", group: "Social", rank: 3 }, { key: "servility", group: "Social", rank: 1 }, { key: "taunt", group: "Social", rank: 0 }];
const row = (/** @type {any} */ r) => ({ ...wholeRow(r), by: "rag" });
const n = (/** @type {any[]} */ rows) => Object.fromEntries(Object.entries(reckon(own, rows.map(row))).map(([k, r]) => [k, r.n]));

void test("ranks that count as another's are only that other's, with what is lent to them", () => {
  assert.deepEqual(n([]), { nobility: 3, servility: 1, taunt: 0 });
  assert.deepEqual(n([{ kind: "counts", from: "nobility", to: "servility" }]), { nobility: 0, servility: 4, taunt: 0 });
  assert.deepEqual(n([{ kind: "counts", from: "nobility", to: "servility" }, { kind: "rank", to: "nobility", n: 1 }]), { nobility: 0, servility: 5, taunt: 0 });
  // two that trade places do not go round and round
  assert.deepEqual(n([{ kind: "counts", from: "nobility", to: "servility" }, { kind: "counts", from: "servility", to: "nobility" }]), { nobility: 1, servility: 3, taunt: 0 });
});

void test("a lent rank counts without one of the hero's own, and a spend changes no rank", () => {
  assert.deepEqual(n([{ kind: "rank", to: "liars-tell", n: 1 }, { kind: "spends", from: "nobility", to: "taunt" }]), { "nobility": 3, "servility": 1, "taunt": 0, "liars-tell": 1 });
  assert.equal(reckon(own, [row({ kind: "rank", to: "taunt", n: 2 })]).taunt.lent, 2);
});

void test("a row for a whole group takes all of it but what it gives", () => {
  const all = row({ kind: "spends", from: groupKey("Social"), to: "servility" });
  assert.deepEqual([takes(all, "nobility", "Social"), takes(all, "servility", "Social"), takes(all, "vigilance", "Sentinel")], [true, false, false]);
});

void test("a row still being filled in does nothing, and only Repute goes below 0", () => {
  assert.deepEqual([{}, { kind: "counts", from: "a", to: "a" }, { kind: "rank", to: "a" }, { kind: "repute", n: -2 }, { kind: "repute", n: 0 }].map((r) => complete(wholeRow(r))), [false, false, true, true, false]);
  assert.deepEqual([wholeRow({ kind: "rank", n: -2 }).n, wholeRow({ kind: "repute", n: "-2" }).n, wholeRow({ kind: "?" }).kind], [0, -2, "counts"]);
});

void test("a row that puts on an effect or opens something needs to say which, and no other row gains a field", () => {
  assert.deepEqual([{ kind: "self" }, { kind: "self", what: "effect1" }, { kind: "target", what: "effect1" }, { kind: "opens", what: "burn" }].map((r) => complete(wholeRow(r))), [false, true, true, true]);
  assert.equal("what" in wholeRow({ kind: "rank", to: "taunt", what: "effect1" }), false);
  assert.deepEqual([wholeRow({ kind: "opens", what: "burn", fire: "burns2" }).fire, "fire" in wholeRow({ kind: "opens", what: "damp", fire: "burns2" })], ["burns2", false]);
  assert.deepEqual([{ kind: "opens", what: "cover" }, { kind: "opens", what: "damp" }, { kind: "self", what: "effect1" }, { kind: "points", to: "taunt" }, { kind: "repute", n: 1 }].map((r) => turns(wholeRow(r))), [false, false, false, false, true]);
});
