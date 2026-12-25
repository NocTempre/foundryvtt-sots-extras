import assert from "node:assert/strict";
import { test } from "node:test";
import { boxIn, cutOff, isOpen, known, wayKey, wayOf, waysFrom, withWay, withoutNeed } from "../scripts/adventure/ways.mjs";

const parts = [{ id: "a", n: "1", title: "Yard", spot: { x: 10, y: 20 } }, { id: "b", n: "2", title: "Barn" }, { id: "c", title: "Loft" }];
const made = () => waysFrom([{ a: "a", b: "b", note: "Behind the hay", needs: ["k", "k"] }, { a: "b", b: "a" }, { a: "b", b: "gone" }, { a: "c", b: "c" }], parts);
const none = () => false;
const all = () => true;

void test("paths are read whole: each once, and one to a part that is gone is dropped", () => {
  assert.deepEqual(made(), [{ a: "a", b: "b", note: "Behind the hay", needs: ["k"] }]);
  assert.deepEqual(waysFrom(undefined, parts), []);
});

void test("a path is closed until its clues are found or the GM opens it", () => {
  const [way] = made();
  assert.deepEqual([isOpen(way, none, []), isOpen(way, all, []), isOpen(way, none, [wayKey({ a: "b", b: "a" })])], [false, true, true]);
  assert.equal(isOpen({ ...way, needs: ["k", "m"] }, (u) => u === "k", []), false);
});

void test("players get the places shown to them and the open paths between those, and not a word more", () => {
  const play = { here: "b", been: ["a", "b"], shown: ["a", "b"], opened: [] };
  const list = [{ id: "a", n: "1", title: "Yard", been: true, x: 10, y: 20 }, { id: "b", n: "2", title: "Barn", been: true, x: null, y: null }];
  assert.deepEqual(known(parts, made(), play, none), { here: "b", list, ways: [] });
  assert.deepEqual(known(parts, made(), play, all), { here: "b", list, ways: [{ a: "a", b: "b" }] });
  assert.deepEqual(known(parts, made(), { ...play, here: "c", shown: ["a"] }, all), { here: "", list: [list[0]], ways: [] });
});

void test("a path is the same both ways round, changed in place and taken away", () => {
  const more = withWay(made(), "c", "b", { note: "Ladder" });
  assert.equal(wayOf(more, "b", "c")?.note, "Ladder");
  assert.deepEqual(withWay(more, "b", "a", { needs: [] }).map((w) => w.needs), [[], []]);
  assert.deepEqual(withWay(more, "b", "c", null), made());
});

void test("a box on a picture is moved back in when it would reach past the edge", () => {
  assert.deepEqual(boxIn({ x: "90", y: 0, w: 30, h: 40 }), { x: 70, y: 0, w: 30, h: 40 });
  assert.deepEqual(boxIn({ x: -5, y: 300, w: 20, h: "" }), { x: 0, y: 100, w: 20, h: 0 });
});

void test("a clue gone takes the paths that needed only it, and the places behind them are cut off", () => {
  const ways = withWay(withWay(made(), "b", "c", {}), "a", "c", { needs: ["k", "m"] });
  const left = withoutNeed(ways, "k", []);
  assert.deepEqual(left.map((w) => [w.a, w.b, w.needs]), [["b", "c", []], ["a", "c", ["m"]]]);
  assert.deepEqual(cutOff("a", ways, left), []);
  const lone = withWay(made(), "b", "c", {});
  assert.deepEqual(cutOff("a", lone, withoutNeed(lone, "k", [])), ["b", "c"]);
  assert.equal(withoutNeed(made(), "k", [wayKey({ a: "a", b: "b" })]).length, 1);
});
