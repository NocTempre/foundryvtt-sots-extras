import { test } from "node:test";
import assert from "node:assert/strict";
import { sectionsOf } from "../scripts/importer/sections.mjs";

const flow = { pages: /** @type {[number, number]} */ ([1, 1]), split: 300, top: 0, bottom: 800, headings: [32, 14, 13] };
const run = (/** @type {number} */ y, /** @type {string} */ str, h = 10, x = 50) => ({ x, y, w: 200, h, str });

test("a chapter is cut at the headings that name something; a group's heading ends a section", () => {
  const pages = { 1: [run(20, "Skills", 32), run(60, "Juggling", 14), run(80, "Three things aloft."), run(110, "Knack: Four", 14), run(130, "Four things aloft."), run(160, "Loud skills", 14), run(180, "A group."), run(210, "Whistling", 14), run(230, "Shrill.")] };
  assert.deepEqual(sectionsOf(pages, { flow, ends: "skills$" }, (n) => ["Juggling", "Whistling"].includes(n)), [
    { name: "Juggling", html: "<p>Three things aloft.</p><h2>Knack: Four</h2><p>Four things aloft.</p>", page: 1 },
    { name: "Whistling", html: "<p>Shrill.</p>", page: 1 },
  ]);
});

test("names not known are the headings over the one that opens each; a box is left out or read last", () => {
  const pages = { 1: [run(60, "The Bakers", 14), run(80, "Ranks", 14), run(100, "They bake."), run(130, "Aside", 13, 320), run(150, "Crumbs.", 10, 320), run(200, "More bread.", 10, 310), run(300, "Nobody's note.", 10, 320)] };
  const boxes = [{ page: 1, section: 0, x0: 305, y0: 120, x1: 600, y1: 160 }, { page: 1, x0: 305, y0: 290, x1: 600, y1: 310 }];
  assert.deepEqual(sectionsOf(pages, { flow, opens: "Ranks", boxes }), [
    { name: "The Bakers", html: "<h2>Ranks</h2><p>They bake.</p><p>More bread.</p><h3>Aside</h3><p>Crumbs.</p>", page: 1 },
  ]);
});
