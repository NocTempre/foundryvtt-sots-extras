import assert from "node:assert/strict";
import { test } from "node:test";
import { around, boxIn, cutOff, goTo, isOpen, known, roomsFrom, shifted, wayOf, withWay, without, withoutNeed } from "../scripts/adventure/room-math.mjs";

const made = () => /** @type {import("../scripts/adventure/room-math.mjs").Rooms} */ (roomsFrom({ here: "a", list: [{ id: "a", n: 1, name: "Yard", shown: true, holds: ["x"] }, { id: "b", n: 2, name: "Barn" }, { id: "c", n: 3, name: "Loft", x: 140 }], ways: [{ a: "a", b: "b", note: "Behind the hay", needs: ["k"] }, { a: "b", b: "gone" }] }));
const none = () => false;
const all = () => true;
const names = (/** @type {{id: string}[]} */ list) => list.map((r) => r.id);

void test("rooms are read whole, and a way to a room that is gone is dropped", () => {
  const rooms = made();
  assert.equal(rooms.ways.length, 1);
  assert.equal(rooms.list[2].x, 100);
  assert.equal(roomsFrom({ list: [] }), null);
  assert.equal(roomsFrom(undefined), null);
});

void test("a way is closed until its clues are found or the GM opens it", () => {
  const [way] = made().ways;
  assert.equal(isOpen(way, none), false);
  assert.equal(isOpen(way, all), true);
  assert.equal(isOpen({ ...way, open: true }, none), true);
  assert.equal(isOpen({ ...way, needs: ["k", "m"] }, (u) => u === "k"), false);
});

void test("players know shown rooms and open ways only, and nothing of a closed one", () => {
  const rooms = goTo(goTo(made(), "b"), "a");
  assert.deepEqual(names(known(made(), all).list), ["a"]);
  assert.deepEqual(known(rooms, none).ways, []);
  assert.equal(JSON.stringify(known(rooms, none)).includes("hay"), false);
  assert.deepEqual(known(rooms, all).ways, [{ a: "a", b: "b", note: "", needs: [], open: true }]);
  assert.deepEqual(known(rooms, all).list[0].holds, []);
});

void test("the menu lists what is near first, and everything while no way is set", () => {
  assert.deepEqual(names(around(made()).near), ["b"]);
  assert.deepEqual(names(around(made()).rest), ["c"]);
  assert.deepEqual(names(around({ ...made(), ways: [] }).rest), ["b", "c"]);
});

void test("ways are the same both ways round, and go with their room", () => {
  const rooms = withWay(made(), "c", "b", { note: "Ladder" });
  assert.equal(wayOf(rooms, "b", "c")?.note, "Ladder");
  assert.equal(withWay(rooms, "b", "c", null).ways.length, 1);
  assert.equal(withWay(rooms, "b", "a", { open: true }).ways[0].open, true);
  assert.equal(without(rooms, "b").ways.length, 0);
  assert.deepEqual(names(shifted(rooms, "c", -1).list), ["a", "c", "b"]);
  assert.equal(shifted(rooms, "a", -1), rooms);
});

void test("a box on a picture is moved back in when it would reach past the edge", () => {
  assert.deepEqual(boxIn({ x: "90", y: 0, w: 30, h: 40 }), { x: 70, y: 0, w: 30, h: 40 });
  assert.deepEqual(boxIn({ x: -5, y: 300, w: 20, h: "" }), { x: 0, y: 100, w: 20, h: 0 });
});

void test("a clue gone takes the ways that needed only it, and the rooms behind them are cut off", () => {
  const rooms = withWay(withWay(made(), "b", "c", {}), "a", "c", { needs: ["k", "m"] });
  const left = withoutNeed(rooms, "k");
  assert.deepEqual(left.ways.map((w) => [w.a, w.b, w.needs]), [["b", "c", []], ["a", "c", ["m"]]]);
  assert.deepEqual(names(cutOff(rooms, left)), []);
  const lone = withWay(made(), "b", "c", {});
  assert.deepEqual(names(cutOff(lone, withoutNeed(lone, "k"))), ["b", "c"]);
  assert.equal(withoutNeed(withWay(made(), "a", "b", { open: true }), "k").ways.length, 1);
});
