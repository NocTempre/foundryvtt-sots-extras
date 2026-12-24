import { test } from "node:test";
import assert from "node:assert/strict";
import { byTheOne, doesBefore, held, lentOf, losses, paidFor, rowChanges, standing, wholeRow, withStanding } from "../scripts/rules/does-math.mjs";

const row = (/** @type {string} */ stat, /** @type {number|null} */ n = null, lasts = "") => wholeRow({ stat, n, lasts });

void test("a row is made whole: a length its kind has, a number only where it takes one", () => {
  assert.deepEqual(wholeRow({ stat: "armor", n: 4, lasts: "each" }), { stat: "armor", n: 4, lasts: "round", of: "" });
  assert.deepEqual(wholeRow({ stat: "linger", n: 4, lasts: "always" }), { stat: "linger", n: null, lasts: "always", of: "" });
  assert.deepEqual(wholeRow({ stat: "chase", n: /** @type {any} */ (""), of: "athletics" }), { stat: "chase", n: null, lasts: "", of: "athletics" });
});

void test("what is lent to an ally is theirs, not the foe's", () => {
  const lent = row("giveArmor", 6, "next");
  assert.deepEqual([lent.lasts, lentOf(lent.stat), held([lent]).length, byTheOne([lent])], ["next", "armor", 0, false]);
  assert.equal(lentOf("giveHealth"), "");
});

void test("an older version's fields become rows", () => {
  assert.deepEqual(doesBefore({ round: { threshold: 1, half: true }, bonus: 2, ability: "", damage: { fixed: 3 }, tracks: ["morale"] }), [row("thresholds", 1, "round"), row("half", null, "round"), row("chase", 2), row("loseMorale", 3)]);
  assert.deepEqual(doesBefore({ round: { threshold: 0, half: false }, bonus: 0, damage: { fixed: 0 }, tracks: [] }), []);
});

void test("what always holds adds to what adds, and of the rest the most counts", () => {
  const now = { stealth: 1, armor: 2 };
  const got = withStanding(now, [row("stealth", 3, "always"), row("armor", 4, "always"), row("linger", null, "always"), row("healHealth", 1, "each")]);
  assert.deepEqual([got.stealth, got.armor, got.linger], [4, 4, true]);
  assert.deepEqual(now, { stealth: 1, armor: 2 });
});

void test("a foe that pays has it only once it is used", () => {
  const paid = paidFor([row("armor", 5, "always"), row("chase", 2)], 6);
  assert.deepEqual([standing(paid), held(paid).map(([lasts]) => lasts)], [[], ["removed"]]);
  assert.equal(standing(paidFor([row("armor", 5, "always")], 0)).length, 1);
});

void test("rows group by how long they hold, and losses by their number", () => {
  assert.deepEqual(held([row("armor", 5, "round"), row("grit", 1, "round"), row("apart", null, "fight"), row("testMorale", 5, "scene")]).map(([l, r]) => [l, r.length]), [["round", 2], ["fight", 1]]);
  assert.deepEqual(losses([row("loseMorale", 3), row("loseHealth", 3), row("loseHealth", null)]), [{ n: 3, tracks: ["morale", "health"] }]);
  assert.equal(byTheOne([row("dice", 1)]), true);
  assert.equal(rowChanges(row("stealthPaid")).length, 0);
});
