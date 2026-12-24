import { test } from "node:test";
import assert from "node:assert/strict";
import { flowOf } from "../scripts/importer/adventure.mjs";
import { hooksOf } from "../scripts/importer/chapter.mjs";
import { listItem, sectionsOf, valuesOf } from "../scripts/importer/sections.mjs";

const flow = { pages: /** @type {[number, number]} */ ([1, 1]), split: 300, top: 0, bottom: 800, headings: [32, 14, 13] };
const run = (/** @type {number} */ y, /** @type {string} */ str, h = 10, x = 50) => ({ x, y, w: 200, h, str });

test("a chapter is cut where each row's heading stands; an end row ends a section, a heading between stays in it", () => {
  const pages = { 1: [run(20, "Skills", 32), run(60, "Juggling", 14), run(80, "Three things aloft."), run(110, "Knack: Four", 14), run(130, "Four things aloft."), run(160, "Loud skills", 14), run(180, "A group."), run(210, "Whistling", 14), run(230, "Shrill.")] };
  const [juggling, whistling] = [{ key: "a1", page: 1, x: 50, y: 60 }, { key: "a3", page: 1, x: 50, y: 211 }];
  assert.deepEqual(sectionsOf(pages, { flow }, [juggling, { key: "a2", end: true, page: 1, x: 50, y: 160 }, whistling, { key: "a4", page: 1, x: 50, y: 400 }]), [
    { row: juggling, name: "Juggling", html: "<p>Three things aloft.</p><h2>Knack: Four</h2><p>Four things aloft.</p>", page: 1, text: "Three things aloft.\n\nKnack: Four\n\nFour things aloft." },
    { row: whistling, name: "Whistling", html: "<p>Shrill.</p>", page: 1, text: "Shrill." },
  ]);
});

test("a box is left out, or read last in its row; a labelled line is not text", () => {
  const pages = { 1: [run(60, "Bread", 14), run(80, "Price: two."), run(100, "They bake.", 10, 65), run(130, "Aside", 13, 320), run(150, "Crumbs.", 10, 320), run(200, "More bread.", 10, 310), run(300, "Nobody's note.", 10, 320)] };
  const boxes = [{ page: 1, row: "a1", x0: 305, y0: 120, x1: 600, y1: 160 }, { page: 1, x0: 305, y0: 290, x1: 600, y1: 310 }];
  const [found] = sectionsOf(pages, { flow, boxes }, [{ key: "a1", page: 1, x: 50, y: 60, labels: [{ x: 50, y: 80 }] }]);
  assert.equal(found.html, "<p>They bake.</p><p>More bread.</p><h3>Aside</h3><p>Crumbs.</p>");
});

test("a row's fields come from their places: a list set with commas, a tag's number, and what was not there", () => {
  const said = /** @type {Record<string, any>} */ ({ a: "two\nlines", b: 3, c: true, none: null });
  const op = (/** @type {string} */ key) => /** @type {any} */ ({ op: "text", key });
  assert.deepEqual(valuesOf({ key: "a1", page: 1, fields: { price: op("a"), steps: [0, op("b")], gone: op("none") }, weapon: { modifier: op("b"), tags: { Loud: op("c"), Stun: op("b") } } }, (o) => said[String(o.key)]), {
    fields: { price: "two lines", steps: "0, 3" }, weapon: { modifier: 3, tags: ["Loud", "Stun 3"] }, misses: ["gone"],
  });
});

test("what an item does to ranks is read whole or not at all", () => {
  const said = /** @type {Record<string, any>} */ ({ two: 2, mill: "milling", weir: "weirs", none: null });
  const op = (/** @type {string} */ key) => /** @type {any} */ ({ op: "pick", key });
  const { ranks, misses } = valuesOf({ key: "a1", page: 1, ranks: [{ kind: "counts", from: op("mill"), to: op("weir") }, { kind: "repute", n: op("two"), low: true }, { kind: "rank", to: op("none"), n: op("two") }] }, (o) => said[String(o.key)]);
  assert.deepEqual(ranks, [{ kind: "counts", from: "milling", to: "weirs", n: 1 }, { kind: "repute", from: "", to: "", n: -2 }]);
  assert.deepEqual(misses, ["ranks"]);
});

test("a list's item is its name, its text and what it says under it", () => {
  const op = (/** @type {string} */ key) => /** @type {any} */ ({ op: "text", key });
  const row = { key: "a1", page: 1, fields: { name: op("Juggling"), text: op("aloft") }, more: [{ label: op("Trick"), text: op("four & more") }] };
  assert.equal(listItem(row, (o) => o.key).html, "<p>aloft</p><p><strong>Trick:</strong> four &#38; more</p>");
});

test("bullets straight under a place's own heading are its hooks, and no others", () => {
  const b = (/** @type {number} */ level, /** @type {string} */ text, bullet = "") => ({ level, text, page: 7, ...(bullet ? { bullet } : {}) });
  const blocks = [b(2, "The Mill"), b(0, "It turns.", "*"), b(3, "Hooks: The Mill"), b(0, "It stops.", "*"), b(0, "Not a bullet."), b(0, "It speaks.", "*"), b(2, "The Weir"), b(0, "Wet.", "*")];
  assert.deepEqual(hooksOf(blocks, "^Hooks: (.*)$"), [{ place: "The Mill", text: "It stops.", page: 7 }, { place: "The Mill", text: "It speaks.", page: 7 }]);
});

test("one story under another is read whole first; a sidebar in a column and a footnote come last", () => {
  const lines = (/** @type {number} */ x, /** @type {[number, string][]} */ list) => list.map(([y, str]) => run(y, str, 10, x));
  const pages = { 1: [
    run(50, "First", 14), ...lines(50, [[70, "One starts"], [83, "and crosses"], [96, "to"]]), ...lines(320, [[50, "the other side"], [63, "and ends."]]),
    run(300, "Second", 14), ...lines(50, [[320, "Two starts."]]), ...lines(320, [[296, "Two runs on and"]]),
    ...lines(320, [[400, "A sidebar."]]), run(600, "A small note.", 9), ...lines(320, [[500, "ends."]]),
  ] };
  const blocks = flowOf(pages, { ...flow, notes: 9, asides: [{ page: 1, x0: 310, y0: 390, x1: 600, y1: 410 }] });
  assert.deepEqual(blocks.map((b) => b.text).slice(0, 4), ["First", "One starts and crosses to the other side and ends.", "Second", "Two starts. Two runs on and ends."]);
  assert.deepEqual(blocks.map((b) => b.text).slice(-2), ["A sidebar.", "A small note."]);
});
