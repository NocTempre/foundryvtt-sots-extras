import { test } from "node:test";
import assert from "node:assert/strict";
import { groupAbilities, placesOf, sortAfter } from "../scripts/sheet/groups.mjs";

const a = (id, category, sort) => ({ id, category, sort });

void test("printed groups come first and keep showing when emptied", () => {
  const groups = groupAbilities([a("x", "Thief", 2), a("y", "Thief", 1)], ["Social", "Thief"]);
  assert.deepEqual(groups.map((g) => [g.group, g.printed, g.rows.map((r) => r.id)]), [
    ["Social", true, []],
    ["Thief", true, ["y", "x"]],
  ]);
});

void test("a group the sheet does not print follows, in the order first met", () => {
  const groups = groupAbilities([a("n", "Ancestry", 1), a("m", "Other", 1), a("o", "Ancestry", 0)], ["Social"]);
  assert.deepEqual(groups.map((g) => [g.group, g.printed, g.rows.map((r) => r.id)]), [
    ["Social", true, []],
    ["Ancestry", false, ["o", "n"]],
    ["Other", false, ["m"]],
  ]);
});

void test("a new ability goes last", () => {
  assert.equal(sortAfter([a("x", "S", 300), a("y", "S", 100)]), 400);
  assert.equal(sortAfter([]), 100);
});

void test("rows that share a place are numbered as shown before one moves, others are left", () => {
  assert.deepEqual(placesOf([{ id: "x", sort: 0 }, { id: "y", sort: 0 }]), [{ _id: "x", sort: 100 }, { _id: "y", sort: 200 }]);
  assert.deepEqual(placesOf([{ id: "x", sort: 5 }, { id: "y", sort: 9 }]), []);
});
