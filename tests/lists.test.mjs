import { test } from "node:test";
import assert from "node:assert/strict";
import { marked, add, counted, move, owe, read, remove, unspent, update } from "../scripts/sheet/lists.mjs";

void test("a Favor or Grudge goes to the hero's line with that faction, or makes one", () => {
  const key = (/** @type {string} */ s) => s.toLowerCase();
  const had = [{ id: "a", name: "Rope makers", side: "for", rating: 2, pool: 1, unranked: 1 }];
  const told = (/** @type {any[]} */ list) => list.map((e) => [e.id, e.name, e.side, e.rating, e.pool, e.unranked]);
  assert.deepEqual(told(owe(had, "n", { name: "rope Makers", side: "for", points: 2 }, key)), [["a", "Rope makers", "for", 2, 1, 3]]);
  assert.deepEqual(told(owe(had, "n", { name: "Rope makers", side: "against", points: 1 }, key)), [["a", "Rope makers", "for", 2, 1, 1], ["n", "Rope makers", "against", 0, 0, 1]]);
  assert.deepEqual(told(owe(had, "n", { name: "Rope makers", side: "for", points: 1, ranks: true }, key)), [["a", "Rope makers", "for", 3, 2, 1]]);
  assert.deepEqual(told(owe([], "n", { name: "Rope makers", side: "against", points: 2, ranks: true }, key)), [["n", "Rope makers", "against", 2, 2, 0]]);
});

void test("a list starts empty and holds exactly what was kept", () => {
  assert.deepEqual(read("allegiances", undefined), []);
  const two = add("allegiances", add("allegiances", undefined, "a1"), "a2", { name: "Typed by hand" });
  assert.deepEqual(two.map((e) => e.name), ["", "Typed by hand"]);
  assert.deepEqual(remove("allegiances", two, "a1").map((e) => e.id), ["a2"]);
});

void test("an entry keeps its pool within its rating and its side to the two the sheet offers", () => {
  const list = update("allegiances", [{ id: "x", rating: 2 }], "x", { pool: 9, side: "sideways" });
  assert.deepEqual([list[0].rating, list[0].pool, list[0].side], [2, 2, "for"]);
  assert.equal(update("allegiances", list, "x", { side: "against" })[0].side, "against");
});

void test("a dropped document keeps its link and a name that can still be typed over", () => {
  let list = add("spheres", [], "s1", { name: "From the compendium", uuid: "Compendium.x.y.Item.abc" });
  list = update("spheres", list, "s1", { name: "Renamed", health: true });
  assert.deepEqual(list[0], { id: "s1", name: "Renamed", uuid: "Compendium.x.y.Item.abc", health: true, morale: false });
});

void test("a pool is named by its keeper and never goes below 0", () => {
  const pools = update("pools", add("pools", [], "p1", { name: "Tokens", value: 2 }), "p1", { value: -3 });
  assert.deepEqual(pools[0], { id: "p1", name: "Tokens", value: 0, max: 0 });
});

void test("a dragged entry lands where it is dropped, up or down", () => {
  const list = ["a", "b", "c", "d"].map((id) => ({ id, text: id }));
  const ids = (/** @type {any[]} */ l) => l.map((e) => e.id).join("");
  assert.equal(ids(move("best", list, "d", "b")), "adbc");
  assert.equal(ids(move("best", list, "a", "c")), "bcad");
  assert.equal(ids(move("best", list, "a", "gone")), "abcd");
});

void test("an Allegiance keeps points with no rank apart from its pool, which stays within its rating", () => {
  const list = update("allegiances", [{ id: "x", rating: 0 }], "x", { pool: 3, unranked: 2 });
  assert.deepEqual([list[0].pool, list[0].unranked], [0, 2]);
  assert.equal(read("allegiances", [{ id: "old", rating: 1, pool: 1 }])[0].unranked, 0);
});

void test("Advancement points left are those earned less what each spend cost, never below 0", () => {
  const spends = add("advances", add("advances", [], "s1", { text: "a rank", cost: 1 }), "s2", { text: "three ranks", cost: 3 });
  assert.equal(unspent(5, spends), 1);
  assert.equal(unspent(2, spends), 0);
  assert.equal(unspent(undefined, undefined), 0);
});

void test("lines with a name are counted beside what the rules give, when they say", () => {
  const list = [{ name: "One" }, { name: " " }, { name: "Two" }];
  assert.deepEqual([counted(list, 1), counted(list, 3), counted([], 0), counted(list, null)].map((c) => [c.have, c.over, c.shown]), [[2, true, true], [2, false, true], [0, false, false], [2, false, false]]);
});

void test("the tracks a hero's Spheres are marked with, each once", () => {
  const sphere = (/** @type {boolean} */ health, /** @type {boolean} */ morale) => ({ id: "a", name: "A", uuid: "", health, morale });
  assert.deepEqual(marked([]), []);
  assert.deepEqual(marked([sphere(true, false), sphere(true, false)]), ["health"]);
  assert.deepEqual(marked([sphere(true, false), sphere(false, true)]), ["health", "morale"]);
});

void test("an ability for one adventure keeps whether each hero has it and what it is good for, and says nothing where it has neither", () => {
  assert.deepEqual(read("temporary", [{ id: "a", name: "Old songs", group: "Bard", ranks: 3, each: true, good: "Wards" }, { id: "b", name: "Rowing", ranks: 2 }]), [
    { id: "a", name: "Old songs", group: "Bard", ranks: 3, each: true, good: "Wards" },
    { id: "b", name: "Rowing", group: "General", ranks: 2 },
  ]);
});
