import { test } from "node:test";
import assert from "node:assert/strict";
import { claimed, earned, moved, putIn, putSoFar, renewed, sanctumFrom, stepped, weigh, without } from "../scripts/rules/sanctum-math.mjs";

// numbers of the test's own, not the article's
const RULES = { general: 2, generalMost: 4, rank: 5, rankMost: 2, raise: 1, adventure: 3, life: 2, wealth: 7 };
const ids = () => {
  let n = 0;
  return () => `id${++n}`;
};
const lore = { key: "lore", name: "Lore", kind: /** @type {const} */ ("investigative"), ranks: 1, place: "Attic" };
const climb = { key: "climb", name: "Climbing", kind: /** @type {const} */ ("general"), ranks: 2 };

void test("points buy ranks at each kind's price, and an Investigative rank has its place", () => {
  const id = ids();
  const s = putIn(putIn({ ...claimed("Mill"), points: 20 }, climb, RULES, id), { ...lore, person: true, sphere: "Fog" }, RULES, id);
  assert.equal(s.points, 20 - 4 - 5);
  assert.deepEqual(s.abilities.map((e) => [e.name, e.ranks, e.pool, e.places.map((p) => [p.name, p.person, p.sphere])]), [["Climbing", 2, 2, []], ["Lore", 1, 1, [["Attic", true, "Fog"]]]]);
  assert.equal(putSoFar(s), 9);
  assert.deepEqual(sanctumFrom(JSON.parse(JSON.stringify(s))), s);
});

void test("each limit is found: too high, too fast, too dear", () => {
  const s = putIn({ ...claimed("Mill"), points: 12 }, lore, RULES, ids());
  const again = weigh(s, lore, RULES);
  assert.deepEqual([again.from, again.to, again.over, again.fast, again.short], [1, 2, false, true, false]);
  assert.equal(weigh({ ...s, abilities: renewed(s) }, lore, RULES).fast, false);
  assert.equal(weigh(s, { ...climb, ranks: 5 }, RULES).over, true);
  assert.equal(weigh(s, { ...climb, ranks: 4 }, RULES).short, true);
});

void test("a lost room takes its points along, and a move gives back the rest, free of the limit", () => {
  const id = ids();
  const s = putIn(putIn(putIn({ ...claimed("Mill"), points: 20 }, climb, RULES, id), lore, RULES, id), { ...lore, key: "songs" }, RULES, id);
  const place = s.abilities[1]?.places[0]?.id ?? "";
  const less = without(s, place);
  assert.deepEqual(less.abilities.map((e) => e.key), ["climb", "songs"]);
  const next = moved(less, "Tower");
  assert.deepEqual([next.name, next.points, next.free, next.abilities.length], ["Tower", 6 + 9, 9, 0]);
  const once = putIn(next, lore, RULES, id);
  assert.deepEqual([once.free, once.abilities[0]?.raised, weigh({ ...once, free: 5 }, lore, RULES).fast], [4, 0, false]);
});

void test("points go down and up between none and the ranks", () => {
  const s = putIn({ ...claimed("Mill"), points: 20 }, climb, RULES, ids());
  assert.deepEqual([stepped(s, "id1", -1)?.now, stepped(s, "id1", -9)?.now, stepped(s, "id1", 1), stepped(s, "none", -1)], [1, 0, null, null]);
});

void test("an adventure gives its points, and more for each hero who lived well", () => {
  assert.deepEqual(earned([{ name: "Ada", cost: 7 }, { name: "Bo", cost: 6 }, { name: "Cy", cost: 9 }], RULES), { n: 7, rich: ["Ada", "Cy"] });
  assert.equal(sanctumFrom({ points: 4 }), null);
});
