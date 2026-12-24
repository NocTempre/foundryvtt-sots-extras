import { test } from "node:test";
import assert from "node:assert/strict";
import { addLink, advancement, dropLink, inGroups, wealthOf } from "../scripts/sheet/homes.mjs";

void test("Wealth is a count; an older sheet's typed text keeps its leading number", () => {
  assert.equal(wealthOf(4), 4);
  assert.equal(wealthOf("3 in the bank"), 3);
  assert.equal(wealthOf("plenty"), 0);
  assert.equal(wealthOf(undefined), 0);
});

void test("Advancement points show what is earned, each spend and what is left", () => {
  const points = advancement({ advanceEarned: 4, advances: [{ id: "a", text: "rank", cost: 3 }] });
  assert.deepEqual([points.earned, points.advances.length, points.left], [4, 1, 1]);
  assert.equal(advancement(undefined).left, 0);
});

void test("points fall into groups of what one thing costs, and say how many the next is short of", () => {
  assert.deepEqual(inGroups(11, 4), { groups: 2, over: 3, short: 1 });
  assert.deepEqual(inGroups(8, 4), { groups: 2, over: 0, short: 4 });
  assert.deepEqual(inGroups(0, 4), { groups: 0, over: 0, short: 4 });
  assert.deepEqual(inGroups(5, 0), { groups: 0, over: 5, short: 0 });
});

void test("a link list takes each key or uuid once and drops one by its value", () => {
  const list = addLink(addLink(addLink(undefined, "ability3"), "Item.abc"), "ability3");
  assert.deepEqual(list, ["ability3", "Item.abc"]);
  assert.deepEqual(dropLink(list, "ability3"), ["Item.abc"]);
  assert.deepEqual(addLink(["", 4, "x"], ""), ["x"]);
});
