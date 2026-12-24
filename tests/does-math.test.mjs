import { test } from "node:test";
import assert from "node:assert/strict";
import { byTheOne, doesBefore, held, lentOf, losses, paidFor, rowChanges, standing, wholeRow, withStanding } from "../scripts/rules/does-math.mjs";
import { foeUpdate } from "../scripts/importer/foe.mjs";
import { besideOf, besidesOf } from "../scripts/importer/foes.mjs";

const row = (/** @type {string} */ stat, /** @type {number|null} */ n = null, lasts = "") => wholeRow({ stat, n, lasts });

test("a row is made whole: a length its kind has, a number only where it takes one", () => {
  assert.deepEqual(wholeRow({ stat: "armor", n: 4, lasts: "each" }), { stat: "armor", n: 4, lasts: "round", of: "" });
  assert.deepEqual(wholeRow({ stat: "linger", n: 4, lasts: "always" }), { stat: "linger", n: null, lasts: "always", of: "" });
  assert.deepEqual(wholeRow({ stat: "chase", n: /** @type {any} */ (""), of: "athletics" }), { stat: "chase", n: null, lasts: "", of: "athletics" });
});

test("what is lent to an ally is theirs, not the foe's", () => {
  const lent = row("giveArmor", 6, "next");
  assert.deepEqual([lent.lasts, lentOf(lent.stat), held([lent]).length, byTheOne([lent])], ["next", "armor", 0, false]);
  assert.equal(lentOf("giveHealth"), "");
});

test("an older version's fields become rows", () => {
  assert.deepEqual(doesBefore({ round: { threshold: 1, half: true }, bonus: 2, ability: "", damage: { fixed: 3 }, tracks: ["morale"] }), [row("thresholds", 1, "round"), row("half", null, "round"), row("chase", 2), row("loseMorale", 3)]);
  assert.deepEqual(doesBefore({ round: { threshold: 0, half: false }, bonus: 0, damage: { fixed: 0 }, tracks: [] }), []);
});

test("what always holds adds to what adds, and of the rest the most counts", () => {
  const now = { stealth: 1, armor: 2 };
  const got = withStanding(now, [row("stealth", 3, "always"), row("armor", 4, "always"), row("linger", null, "always"), row("healHealth", 1, "each")]);
  assert.deepEqual([got.stealth, got.armor, got.linger], [4, 4, true]);
  assert.deepEqual(now, { stealth: 1, armor: 2 });
});

test("a foe that pays has it only once it is used", () => {
  const paid = paidFor([row("armor", 5, "always"), row("chase", 2)], 6);
  assert.deepEqual([standing(paid), held(paid).map(([lasts]) => lasts)], [[], ["removed"]]);
  assert.equal(standing(paidFor([row("armor", 5, "always")], 0)).length, 1);
});

test("rows group by how long they hold, and losses by their number", () => {
  assert.deepEqual(held([row("armor", 5, "round"), row("grit", 1, "round"), row("apart", null, "fight"), row("testMorale", 5, "scene")]).map(([l, r]) => [l, r.length]), [["round", 2], ["fight", 1]]);
  assert.deepEqual(losses([row("loseMorale", 3), row("loseHealth", 3), row("loseHealth", null)]), [{ n: 3, tracks: ["morale", "health"] }]);
  assert.equal(byTheOne([row("dice", 1)]), true);
  assert.equal(rowChanges(row("stealthPaid")).length, 0);
});

test("what stands beside a foe's special", () => {
  const foe = { health: 9, morale: null, modifier: 2 };
  assert.deepEqual(["2 uses", "one use", "twice only", "up to five times", "5 uses total; more besides", "by night"].map((n) => besideOf("Hum", n, foe).uses?.most ?? 0), [2, 1, 2, 5, 5, 0]);
  assert.deepEqual(besideOf("Regenerate", "1 Health per round until it stops", foe).does, [{ stat: "healHealth", n: 1, lasts: "each" }]);
  assert.deepEqual(besideOf("Regenerate", "regenerates it all, end of scene", foe).does, [{ stat: "healHealth", n: 9, lasts: "eachScene" }]);
  assert.deepEqual(besideOf("Regenerate", "regenerates by the end of an adventure", foe), {});
  assert.deepEqual(besideOf("Sting", "Daze", foe).does, [{ stat: "dazed", lasts: "removed" }]);
  assert.deepEqual(besideOf("Sting", "beak only: Difficulty 5 Health test vs a nap", foe).does, [{ stat: "testHealth", n: 5, lasts: "scene" }]);
  assert.deepEqual(besideOf("Sting", "beak only: Difficulty 4 Health test vs unconsciousness each round for 2 rounds", foe).does, [{ stat: "testHealth", n: 4, lasts: "once" }, { stat: "testRounds", n: 2 }, { stat: "failOut" }]);
  assert.deepEqual(besideOf("Hum", "cost special; requires 4 owls humming, each paying 2 Malus", foe), { together: 4, cost: 2, asks: false });
  assert.deepEqual(besideOf("Mist", "turns to mist for one round", foe), { lasts: "round" });
});

test("what a block says outside its specials comes to one of its own", () => {
  assert.deepEqual(besidesOf(["plus a peck, or the Topple Maneuver at +2 Difficulty (wings)", "The owl's boots give it a –4 penalty to Athletics tests while trying to skate", "It hoots."]), [
    { name: "Topple", does: [{ stat: "maneuver", n: 2 }] },
    { name: "Skate", does: [{ stat: "test", n: -4, of: "athletics" }] },
  ]);
});

test("a foe read field by field has what stands beside its specials too", () => {
  const { specials } = foeUpdate({ health: 7, morale: null, pool: "Hum 4", specials: "Special Abilities: Regenerate (regenerates it all, end of scene)" });
  assert.deepEqual(specials.map((s) => s.does), [[{ stat: "healHealth", n: 7, lasts: "eachScene" }]]);
});
