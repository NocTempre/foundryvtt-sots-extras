import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { circles, clickValue, keyOf, trackCircles, routeFrom, routed } from "../scripts/sheet/layout.mjs";
import { packDocuments, PACKS } from "../scripts/sheet/pack.mjs";

void test("circles show the pool filled and the rest of the rating spent", () => {
  assert.deepEqual(circles(5, 3, 1).map((c) => c.state), ["filled", "spent", "spent", "open", "open"]);
  assert.deepEqual(circles(3, 1, 4).map((c) => c.state), ["filled", "open", "open"]);
});

void test("a second click on the value takes the point back, never below the floor", () => {
  assert.equal(clickValue(3, 1), 3);
  assert.equal(clickValue(3, 3), 2);
  assert.equal(clickValue(-12, -12, -12), -12);
});

void test("the track runs from its low end to 15 and marks current and maximum", () => {
  const t = trackCircles(-2, 10, -12);
  assert.equal(t.length, 28);
  assert.deepEqual([t[0].n, t.at(-1)?.n], [-12, 15]);
  assert.equal(t.find((c) => c.current)?.n, -2);
  assert.equal(t.find((c) => c.max)?.n, 10);
  // filled from the low end through the current value; a track with no maximum is empty
  assert.deepEqual(t.filter((c) => c.held).map((c) => c.n), [-12, -11, -10, -9, -8, -7, -6, -5, -4, -3, -2]);
  assert.equal(trackCircles(0, 0, -12).some((c) => c.held), false);
  assert.equal(trackCircles(3, 10, 0)[0].n, 0);
  // a value already past a raised low end still shows
  assert.equal(trackCircles(-8, 10, -5)[0].n, -8);
  // and one past the high end
  const high = trackCircles(17, 18, -12);
  assert.deepEqual([high.find((c) => c.current)?.n, high.at(-1)?.n, high.at(-1)?.max], [17, 18, true]);
});

void test("keys are plain and unique", () => {
  assert.equal(keyOf("Liar’s Tell"), "liars-tell");
  assert.equal(keyOf("Laws & Traditions"), "laws-and-traditions");
  const keys = packDocuments().map((d) => d.flags["sots-extras"].key);
  assert.equal(new Set(keys).size, keys.length);
});

void test("the committed pack source matches the layout (run tools/sheet-pack.mjs)", () => {
  for (const [pack, documents] of Object.entries(PACKS)) {
    const dir = new URL(`../packs/_source/${pack}/`, import.meta.url);
    const docs = documents();
    assert.equal(fs.readdirSync(dir).length, docs.length);
    for (const doc of docs) assert.deepEqual(JSON.parse(fs.readFileSync(new URL(`${doc.flags["sots-extras"].key}.json`, dir), "utf8")), doc);
  }
});

void test("a route is read from words or lists, and kept off a card when it does nothing", () => {
  assert.deepEqual(routeFrom({ drain: "highest-general, sorcery", tags: ["fire", " "] }), { drain: ["highest-general", "sorcery"], tags: ["fire"] });
  assert.deepEqual(routeFrom(undefined), { drain: [], tags: [] });
  assert.deepEqual(routed({ drain: [] }), {});
  assert.deepEqual(routed({ tags: ["fire"] }), { route: { drain: [], tags: ["fire"] } });
});
