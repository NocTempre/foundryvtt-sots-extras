import { test } from "node:test";
import assert from "node:assert/strict";
import { add, move, read, remove, update } from "../scripts/sheet/lists.mjs";

test("a list starts empty and holds exactly what was kept", () => {
  assert.deepEqual(read("allegiances", undefined), []);
  const two = add("allegiances", add("allegiances", undefined, "a1"), "a2", { name: "Typed by hand" });
  assert.deepEqual(two.map((e) => e.name), ["", "Typed by hand"]);
  assert.deepEqual(remove("allegiances", two, "a1").map((e) => e.id), ["a2"]);
});

test("an entry keeps its pool within its rating and its side to the two the sheet offers", () => {
  const list = update("allegiances", [{ id: "x", rating: 2 }], "x", { pool: 9, side: "sideways" });
  assert.deepEqual([list[0].rating, list[0].pool, list[0].side], [2, 2, "for"]);
  assert.equal(update("allegiances", list, "x", { side: "against" })[0].side, "against");
});

test("a dropped document keeps its link and a name that can still be typed over", () => {
  let list = add("spheres", [], "s1", { name: "From the compendium", uuid: "Compendium.x.y.Item.abc" });
  list = update("spheres", list, "s1", { name: "Renamed", health: true });
  assert.deepEqual(list[0], { id: "s1", name: "Renamed", uuid: "Compendium.x.y.Item.abc", health: true, morale: false });
});

test("a pool is named by its keeper and never goes below 0", () => {
  const pools = update("pools", add("pools", [], "p1", { name: "Tokens", value: 2 }), "p1", { value: -3 });
  assert.deepEqual(pools[0], { id: "p1", name: "Tokens", value: 0, max: 0 });
});

test("a dragged entry lands where it is dropped, up or down", () => {
  const list = ["a", "b", "c", "d"].map((id) => ({ id, text: id }));
  const ids = (/** @type {any[]} */ l) => l.map((e) => e.id).join("");
  assert.equal(ids(move("best", list, "d", "b")), "adbc");
  assert.equal(ids(move("best", list, "a", "c")), "bcad");
  assert.equal(ids(move("best", list, "a", "gone")), "abcd");
});
