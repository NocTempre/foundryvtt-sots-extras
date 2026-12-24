import { test } from "node:test";
import assert from "node:assert/strict";
import { claimed, earned, givenUp, holdFrom, holdWith, putIn, putSoFar, renewed, reordered, sanctumIn, stepped, takenOut, weigh, without } from "../scripts/rules/sanctum-math.mjs";

// numbers of the test's own, not the article's
const RULES = { general: 2, generalMost: 4, rank: 5, rankMost: 2, raise: 1, adventure: 3, life: 2, wealth: 7, most: 1 };
const ids = () => {
  let n = 0;
  return () => `id${++n}`;
};
const NONE = { points: 0, free: 0, sites: [], abilities: [] };
/** A party with one sanctum and so many points. */
const one = (/** @type {number} */ points) => ({ ...claimed(NONE, "mill", "Mill"), points });
/** @returns {import("../scripts/rules/sanctum-math.mjs").Sanctum} */
const seen = (/** @type {import("../scripts/rules/sanctum-math.mjs").Hold} */ hold, id = "") => {
  const s = sanctumIn(hold, id);
  assert.ok(s);
  return s;
};
const lore = { key: "lore", name: "Lore", kind: /** @type {const} */ ("investigative"), ranks: 1, place: "Attic" };
const climb = { key: "climb", name: "Climbing", kind: /** @type {const} */ ("general"), ranks: 2 };

void test("points buy ranks at each kind's price, and an Investigative rank has its place", () => {
  const id = ids();
  const s = putIn(putIn(seen(one(20)), climb, RULES, id), { ...lore, person: true, sphere: "Fog" }, RULES, id);
  assert.equal(s.points, 20 - 4 - 5);
  assert.deepEqual(s.abilities.map((e) => [e.name, e.ranks, e.pool, e.places.map((p) => [p.name, p.person, p.sphere])]), [["Climbing", 2, 2, []], ["Lore", 1, 1, [["Attic", true, "Fog"]]]]);
  assert.equal(putSoFar(s), 9);
  assert.deepEqual(seen(holdFrom(JSON.parse(JSON.stringify(holdWith(one(20), s))))), s);
});

void test("each limit is found: too high, too fast, too dear", () => {
  const s = putIn(seen(one(12)), lore, RULES, ids());
  const again = weigh(s, lore, RULES);
  assert.deepEqual([again.from, again.to, again.over, again.fast, again.short], [1, 2, false, true, false]);
  assert.equal(weigh({ ...s, abilities: renewed(s) }, lore, RULES).fast, false);
  assert.equal(weigh(s, { ...climb, ranks: 5 }, RULES).over, true);
  assert.equal(weigh(s, { ...climb, ranks: 4 }, RULES).short, true);
});

void test("a lost room takes its points along, and a move gives back the rest, free of the limit", () => {
  const id = ids();
  const s = putIn(putIn(putIn(seen(one(20)), climb, RULES, id), lore, RULES, id), { ...lore, key: "songs" }, RULES, id);
  const place = s.abilities[1]?.places[0]?.id ?? "";
  const less = without(s, place);
  assert.deepEqual(less.abilities.map((e) => e.key), ["climb", "songs"]);
  const next = seen(claimed(givenUp(holdWith(one(20), less), less), "tower", "Tower"));
  assert.deepEqual([next.name, next.points, next.free, next.abilities.length], ["Tower", 6 + 9, 9, 0]);
  const once = putIn(next, lore, RULES, id);
  assert.deepEqual([once.free, once.abilities[0]?.raised, weigh({ ...once, free: 5 }, lore, RULES).fast], [4, 0, false]);
});

void test("points go down and up between none and the ranks", () => {
  const s = putIn(seen(one(20)), climb, RULES, ids());
  assert.deepEqual([stepped(s, "id1", -1)?.now, stepped(s, "id1", -9)?.now, stepped(s, "id1", 1), stepped(s, "none", -1)], [1, 0, null, null]);
});

void test("an adventure gives its points, and more for each hero who lived well", () => {
  assert.deepEqual(earned([{ name: "Ada", cost: 7 }, { name: "Bo", cost: 6 }, { name: "Cy", cost: 9 }], RULES), { n: 7, rich: ["Ada", "Cy"] });
  assert.equal(sanctumIn(holdFrom({ points: 4 })), null);
});

void test("two sanctums share the points, each with its own abilities and people", () => {
  const id = ids();
  const first = holdWith(one(30), { ...putIn(putIn(seen(one(30)), climb, RULES, id), lore, RULES, id), here: ["ada", "bo"] });
  const both = claimed(first, "loft", "Loft", ["cat"]);
  const loft = putIn(seen(both, "loft"), { ...lore, place: "Cellar" }, RULES, id);
  const hold = holdWith(both, { ...loft, here: ["bo"] });
  assert.equal(hold.points, 30 - 4 - 5 - 5);
  assert.deepEqual(hold.sites.map((s) => [s.name, s.here, s.guests]), [["Mill", ["ada"], []], ["Loft", ["bo"], ["cat"]]]);
  assert.deepEqual([seen(hold).abilities.length, seen(hold, "loft").abilities.map((e) => e.places[0]?.name)], [2, ["Cellar"]]);
  assert.deepEqual(reordered(hold, "loft", "mill").sites.map((s) => s.id), ["loft", "mill"]);
  assert.deepEqual(reordered(hold, "none", "mill").sites, hold.sites);
  const left = givenUp(hold, seen(hold));
  assert.deepEqual([left.points, left.sites.length, left.abilities.length], [16 + 9, 1, 1]);
});

void test("ranks taken out of a sanctum that stays bring their points back, and the rest keep theirs", () => {
  const id = ids();
  const s = putIn(putIn(seen(one(20)), { ...climb, ranks: 3 }, RULES, id), lore, RULES, id);
  const [general, investigative] = /** @type {[any, any]} */ (s.abilities);
  const { back, sanctum } = takenOut(s, { ranks: { [general.id]: 2 }, places: investigative.places.map((/** @type {any} */ p) => p.id) });
  assert.deepEqual([back, sanctum.points, sanctum.free], [4 + 5, 9 + 9, 9]);
  assert.deepEqual(sanctum.abilities.map((e) => [e.name, e.ranks, e.pool, e.paid]), [["Climbing", 1, 1, 2]]);
  assert.equal(takenOut(s, { ranks: { [general.id]: 99 }, places: [] }).back, 6);
  assert.deepEqual(takenOut(s, { ranks: {}, places: [] }).sanctum, s);
  // points already spent stay spent: what is left never passes the ranks
  const spent = { ...s, abilities: s.abilities.map((e) => ({ ...e, pool: e.kind === "general" ? 0 : 1 })) };
  assert.deepEqual(takenOut(spent, { ranks: { [general.id]: 2 }, places: [] }).sanctum.abilities.map((e) => [e.ranks, e.pool]), [[1, 0], [1, 1]]);
});
