import { test } from "node:test";
import assert from "node:assert/strict";
import { addLink, advancement, dropLink, lifestyleLevels, wealthOf } from "../scripts/sheet/homes.mjs";

test("only the Lifestyle levels the GM has named are offered, in order, with the hero's pick marked", () => {
  const levels = lifestyleLevels({ lifestyle1Name: "Low", lifestyle3Name: " Middle ", lifestyle5Name: "" }, 3);
  assert.deepEqual(levels, [
    { n: 1, name: "Low", picked: false },
    { n: 3, name: "Middle", picked: true },
  ]);
  assert.deepEqual(lifestyleLevels({}, 1), []);
});

test("Wealth is a count; an older sheet's typed text keeps its leading number", () => {
  assert.equal(wealthOf(4), 4);
  assert.equal(wealthOf("3 in the bank"), 3);
  assert.equal(wealthOf("plenty"), 0);
  assert.equal(wealthOf(undefined), 0);
});

test("Advancement points show what is earned, each spend and what is left", () => {
  const points = advancement({ advanceEarned: 4, advances: [{ id: "a", text: "rank", cost: 3 }] });
  assert.deepEqual([points.earned, points.advances.length, points.left], [4, 1, 1]);
  assert.equal(advancement(undefined).left, 0);
});

test("a link list takes each key or uuid once and drops one by its value", () => {
  const list = addLink(addLink(addLink(undefined, "ability3"), "Item.abc"), "ability3");
  assert.deepEqual(list, ["ability3", "Item.abc"]);
  assert.deepEqual(dropLink(list, "ability3"), ["Item.abc"]);
  assert.deepEqual(addLink(["", 4, "x"], ""), ["x"]);
});
