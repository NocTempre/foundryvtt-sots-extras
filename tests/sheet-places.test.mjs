import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { SCHEMA, findLayout, readFields, readPlaces, typeSize } from "../scripts/importer/sheet-places.mjs";
import { GENERAL, INVESTIGATIVE, keyOf } from "../scripts/sheet/layout.mjs";

const { schema, layouts } = JSON.parse(fs.readFileSync("sheets/places.json", "utf8"));
const run = (/** @type {number} */ x, /** @type {number} */ y, str = "x") => ({ x, y, w: 5, h: 10, str });

/** A white page of 300 by 300 points, one pixel a point, to draw on. */
function paper() {
  const data = new Uint8ClampedArray(300 * 300 * 4).fill(255);
  const ink = (/** @type {number} */ cx, /** @type {number} */ cy, /** @type {number} */ from, /** @type {number} */ to) => {
    for (let y = 0; y < 300; y++) {
      for (let x = 0; x < 300; x++) {
        const far = Math.hypot(x - cx, y - cy);
        if (far >= from && far <= to) data.set([0, 0, 0], (y * 300 + x) * 4);
      }
    }
  };
  const disc = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ r) => {
    ink(x, y, 0, r);
  };
  const ring = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ r) => {
    ink(x, y, r - 1, r + 1);
  };
  return { picture: { width: 300, height: 300, data, scale: 1 }, disc, ring };
}

const LAYOUT = /** @type {import("../scripts/importer/sheet-places.mjs").Layout} */ ({
  id: "made-up",
  marks: [[10, 10], [100, 10], [10, 100]],
  fields: {
    "name": { box: [20, 20, 90, 32] },
    "known": { tick: true, box: [120, 20, 132, 32] },
    "ability.one": { dots: { at: [[20, 50], [34, 50], [48, 50]], r: 5 } },
    "health": { track: { from: -1, at: [[20, 80], [40, 80], [60, 80], [80, 80], [100, 80]], r: 5 } },
    "affects": { loop: [150, 74, 180, 86], clear: true },
  },
});

void test("every layout has each ability the sheet prints, with its circles, and each box once", () => {
  assert.equal(schema, SCHEMA);
  const investigative = INVESTIGATIVE.flatMap((g) => g.abilities).map(keyOf);
  const general = GENERAL.map((g) => keyOf(g.name));
  for (const { id, marks, fields } of layouts) {
    assert.equal(marks.length, 5, id);
    for (const k of investigative) assert.equal(fields[`ability.${k}`]?.dots.at.length, 5, `${id} ${k}`);
    for (const k of general) assert.equal(fields[`ability.${k}`]?.dots.at.length, 15, `${id} ${k}`);
    assert.equal(Object.keys(fields).filter((k) => k.startsWith("ability.")).length, investigative.length + general.length, id);
    const rows = Object.entries(fields).filter(([k]) => k.startsWith("ability.")).map(([, f]) => String(/** @type {any} */ (f).dots.at[0]));
    assert.equal(new Set(rows).size, rows.length, `${id}: two abilities share a row`);
    for (const k of ["health", "morale"]) assert.equal(fields[k].track.at.length, 28, `${id} ${k}`);
    for (const k of ["name", "profession", "adjectives", "best1", "best2", "best3", "wealth", "lifestyle", "gear", "spheres", "hitThreshold", "armor", "moraleThreshold", "grit", "trueName", "allegiance5", "allegiance5Rating"]) assert.ok(fields[k], `${id} ${k}`);
  }
});

void test("a page is known by where its labels stand, wherever the sheet sits, and by no word of it", () => {
  const found = findLayout([LAYOUT], [run(3, 3), run(19, 18), run(109, 18), run(19, 108)]);
  assert.deepEqual(found, { layout: LAYOUT, shift: { x: 9, y: 8 } });
  assert.equal(findLayout([LAYOUT], [run(19, 18), run(109, 18)]), null);
});

void test("no layout is taken for another", () => {
  for (const { id, marks } of layouts) assert.equal(findLayout(layouts, marks.map((/** @type {[number, number]} */ [x, y]) => run(x, y)))?.layout.id, id);
});

void test("text, circles, rings and crosses are read by place", () => {
  const { picture, disc, ring } = paper();
  disc(20, 50, 4);
  disc(34, 50, 4);
  ring(80, 80, 6);
  ring(126, 26, 3);
  ring(165, 80, 17);
  const { values, unsure } = readPlaces(LAYOUT, { x: 0, y: 0 }, [run(22, 30, "A Hero"), run(200, 200, "elsewhere")], picture);
  assert.deepEqual(values, { "name": "A Hero", "known": true, "ability.one": 2, "health": 2, "affects": true });
  assert.deepEqual(unsure, {});
});

void test("a blank sheet says nothing", () => {
  const { values, unsure } = readPlaces(LAYOUT, { x: 0, y: 0 }, [], paper().picture);
  assert.deepEqual(values, { "name": null, "known": false, "ability.one": 0, "health": null, "affects": false });
  assert.deepEqual(unsure, {});
});

void test("a row with a gap and a track with two rings say each number they may mean", () => {
  const { picture, disc, ring } = paper();
  disc(20, 50, 4);
  disc(48, 50, 4);
  ring(40, 80, 6);
  ring(100, 80, 6);
  const { values, unsure } = readPlaces(LAYOUT, { x: 0, y: 0 }, [], picture);
  assert.equal(values["ability.one"], 3);
  assert.deepEqual(unsure["ability.one"], [3, 2]);
  assert.deepEqual([...unsure.health].sort(), [0, 3]);
});

void test("a tick through a circle is one to look at, and none of the empty ones is", () => {
  const { picture, disc } = paper();
  // two strokes, down past the middle and up out of the circle
  for (let i = 0; i <= 4; i++) disc(16 + i / 2, 48 + i, 0.7);
  for (let i = 0; i <= 9; i++) disc(18 + i, 52 - i, 0.7);
  const { values, unsure } = readPlaces(LAYOUT, { x: 0, y: 0 }, [], picture);
  assert.equal(values["ability.one"], 0);
  assert.deepEqual(unsure, { "ability.one": [0, 1] });
});

void test("the module's own form fields are read by their names", () => {
  const field = (/** @type {string} */ name, /** @type {unknown} */ value) => ({ name: `sots.${name}`, value });
  const got = readFields(LAYOUT, [field("name", "A Hero\r\n"), field("known", true), field("ability.one.1", true), field("ability.one.2", false), field("health", "-1"), { name: "other", value: "x" }]);
  assert.deepEqual(got?.values, { "name": "A Hero", "known": true, "ability.one": 1, "health": -1, "affects": false });
  assert.equal(readFields(LAYOUT, [{ name: "other", value: "x" }]), null);
});

void test("letters shrink until the text fits its box, and no further than can be read", () => {
  assert.equal(typeSize("short", 150, 13, false, 9), 9);
  assert.ok(typeSize("a line a good deal longer than its box is wide", 150, 13, false, 9) < 9);
  assert.equal(typeSize("word ".repeat(2000), 150, 50, true, 9), 4);
});
