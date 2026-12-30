import assert from "node:assert/strict";
import { test } from "node:test";
import { fitted, pinsOf, placesOf } from "../scripts/importer/setting.mjs";

/** @type {import("../scripts/importer/setting.mjs").Row[]} */
const ROWS = [
  { key: "p1", page: 5, x: 100, y: 100 },
  { key: "p2", page: 5, x: 60, y: 300, under: "p1", pins: [[0, 10, 20], [7, 30, 40]] },
  { key: "p3", page: 6, x: 60, y: 100, under: "p2", pins: [[8, 50, 60]] },
  { key: "p4", page: 6, x: 60, y: 400, of: "p3" },
  { key: "p5", page: 7, x: 60, y: 100, under: "p2" },
];
const BLOCKS = [
  { level: 0, text: "Before anything.", page: 5, x: 60, y: 80 },
  { level: 1, text: "Parts of Town", page: 5, x: 101, y: 100 },
  { level: 0, text: "There are parts.", page: 5, x: 60, y: 120 },
  { level: 2, text: "Low Town", page: 5, x: 60, y: 301.5 },
  { level: 0, text: "It is low.", page: 5, x: 60, y: 320 },
  { level: 2, text: "The Mill", page: 6, x: 60, y: 100 },
  { level: 0, text: "It grinds.", page: 6, x: 60, y: 120 },
  { level: 3, text: "Any words at all", page: 6, x: 60, y: 400 },
  { level: 0, text: "It stops.", page: 6, x: 60, y: 420, bullet: "\u2022" },
  { level: 0, text: "It speaks.", page: 6, x: 60, y: 440, bullet: "\u2022" },
  { level: 0, text: "The miller sleeps.", page: 6, x: 60, y: 460 },
  { level: 3, text: "An aside", page: 6, x: 320, y: 100 },
  { level: 0, text: "Not a hook.", page: 6, x: 320, y: 120, bullet: "\u2022" },
];

void test("a chapter is cut at the headings listed, by where they stand", () => {
  const { places, misses } = placesOf(BLOCKS, ROWS, "The town");
  assert.deepEqual(places.map((p) => [p.key, p.name, p.group.key, p.group.name, p.page]), [["intro", "The town", "intro", "The town", 5], ["p1", "Parts of Town", "p1", "Parts of Town", 5], ["p2", "Low Town", "p2", "Low Town", 5], ["p3", "The Mill", "p2", "Low Town", 6]]);
  assert.equal(places[3].html, "<p>It grinds.</p><p>The miller sleeps.</p><h3>An aside</h3><p>\u2022 Not a hook.</p>");
  // a heading that has moved is said, not guessed at
  assert.deepEqual(misses, ["p5"]);
});

void test("hooks belong to the place their row names", () => {
  assert.deepEqual(placesOf(BLOCKS, ROWS, "The town").hooks, [{ key: "p4.1", of: "p3", text: "It stops.", page: 6 }, { key: "p4.2", of: "p3", text: "It speaks.", page: 6 }]);
});

void test("a pin says the map's number and the page it opens", () => {
  assert.deepEqual(pinsOf(placesOf(BLOCKS, ROWS, "The town").places), [
    { key: "p2.1", place: "p2", text: "Low Town", x: 10, y: 20 },
    { key: "p2.2", place: "p2", text: "7. Low Town", x: 30, y: 40 },
    { key: "p3.1", place: "p3", text: "8. The Mill", x: 50, y: 60 },
  ]);
});

void test("a person is met on the page of the place their paragraph is in", () => {
  const name = /** @type {import("../scripts/importer/register.mjs").Op} */ ({ op: "name", word: [0, 1] });
  const { people, misses } = placesOf(BLOCKS, ROWS.slice(0, 4), "The town", [{ key: "n1", page: 6, x: 60, y: 460, name }, { key: "n2", page: 6, x: 60, y: 700, name }]);
  assert.deepEqual(people.map((p) => [p.row.key, p.of, p.text]), [["n1", "p3", "The miller sleeps."]]);
  assert.deepEqual(misses, ["n2"]);
});

void test("a pin goes where a map of its own prints the place, and keeps the rest", () => {
  assert.deepEqual(fitted([{ key: "p2.1", x: 10, y: 20 }], { scale: 1.5, x: -5, y: 2 }), [{ key: "p2.1", x: 10, y: 32 }]);
});
