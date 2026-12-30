import { test } from "node:test";
import assert from "node:assert/strict";
import { chaptersOf, flowOf } from "../scripts/importer/adventure.mjs";
import { edgesOf, mapSvg } from "../scripts/adventure/scene-map.mjs";

/** A made-up run. */
const run = (x, y, str, w = str.length * 5, h = 10) => ({ x, y, w, h, str });
/** @type {import("../scripts/importer/adventure.mjs").Flow} */
const FLOW = { pages: [1, 2], split: 300, top: 50, bottom: 700, headings: [30, 14] };

void test("text flows column by column and page to page into headings and paragraphs", () => {
  const pages = {
    1: [
      run(60, 40, "Running head", 60, 20),
      run(60, 100, "Part One", 120, 30),
      run(70, 130, "An indented first line that", 220),
      run(60, 143, "runs on to here.", 80),
      run(70, 156, "A second paragraph that runs", 220),
      run(320, 100, "on into the next column.", 120),
      run(320, 113, "\u{2022}", 4),
      run(338, 113, "A bullet that wraps its", 200),
      run(338, 126, "words.", 30),
      run(320, 150, "Sub head", 60, 14),
    ],
    2: [run(60, 100, "Text after the page turn.", 140), run(60, 200, "Boxed", 30), run(60, 113, "Huge", 50, 50)],
  };
  const blocks = flowOf(pages, FLOW, { 2: [{ x0: 50, y0: 190, x1: 100, y1: 210 }] });
  assert.deepEqual(blocks.map((b) => b.page), [1, 1, 1, 1, 1, 2]);
  assert.equal(blocks[3].bullet, "\u{2022}");
  assert.deepEqual(blocks.map(({ level, text }) => ({ level, text })), [
    { level: 1, text: "Part One" },
    { level: 0, text: "An indented first line that runs on to here." },
    { level: 0, text: "A second paragraph that runs on into the next column." },
    { level: 0, text: "A bullet that wraps its words." },
    { level: 2, text: "Sub head" },
    { level: 0, text: "Text after the page turn." },
  ]);
});

void test("a page's gutter moves with its margins, and a column finishes what the last one left open", () => {
  // this page's margins sit further right: its right column starts at 324, past the split
  const pages = {
    1: [
      run(72, 100, "\u{2022}", 4),
      run(90, 100, "A bullet whose words run", 210),
      run(90, 113, "past the split and on", 200),
      run(300, 113, "to", 8),
      run(324, 100, "the next column", 100),
      run(324, 113, "and stop here.", 80),
      run(324, 126, "\u{2022}", 4),
      run(342, 126, "Another.", 40),
      run(324, 139, "\u{2022}", 4),
      run(342, 139, "And one more.", 60),
    ],
  };
  const blocks = flowOf(pages, { ...FLOW, pages: [1, 1] });
  assert.deepEqual(blocks.map((b) => b.text), ["A bullet whose words run past the split and on to the next column and stop here.", "Another.", "And one more."]);
});

void test("a box across both columns is read after them, and the columns run on past it", () => {
  const box = (/** @type {number} */ y, /** @type {string} */ s) => run(86, y, s, 460);
  const pages = {
    1: [
      run(208, 60, "A Box Head", 200, 14),
      box(80, "The box's first line runs right across"),
      box(93, "the gutter, and so does its second,"),
      box(106, "and its third, and then"),
      run(86, 119, "its short last line.", 100),
      run(60, 200, "Column text that the box", 220),
      run(60, 213, "did not cut.", 60),
    ],
  };
  const blocks = flowOf(pages, { ...FLOW, pages: [1, 1] });
  assert.deepEqual(blocks.map(({ level, text }) => [level, text]), [
    [0, "Column text that the box did not cut."],
    [2, "A Box Head"],
    [0, "The box's first line runs right across the gutter, and so does its second, and its third, and then its short last line."],
  ]);
});

void test("a first line indented from the line above starts a paragraph, inside a box too", () => {
  const pages = {
    1: [
      run(338, 100, "A boxed paragraph that runs", 205),
      run(338, 113, "to its end.", 50),
      run(351, 126, "Its next paragraph, indented", 194),
      run(338, 139, "from the box's edge.", 90),
    ],
  };
  const blocks = flowOf(pages, { ...FLOW, pages: [1, 1] });
  assert.deepEqual(blocks.map((b) => b.text), ["A boxed paragraph that runs to its end.", "Its next paragraph, indented from the box's edge."]);
});

void test("chapters are pages; a heading naming an imported document links it", () => {
  const pages = chaptersOf(
    [{ level: 0, text: "Intro & more" }, { level: 1, text: "One" }, { level: 2, text: "Ogre", page: 3, x: 50, y: 70 }, { level: 0, text: "Big." }],
    "Start",
    [{ page: 3, x: 50, y: 71, uuid: "Actor.abc" }],
  );
  assert.deepEqual(pages, [
    { name: "Start", html: "<p>Intro &#38; more</p>", page: 0 },
    { name: "One", html: "<h2>Ogre</h2><p>@UUID[Actor.abc]{Ogre}</p><p>Big.</p>", page: 0 },
  ]);
});

void test("one-sided links fade, a scene with none is flagged", () => {
  const scenes = /** @type {[number, number[], number[], boolean][]} */ ([[1, [], [2, 3], true], [2, [1], [4], true], [3, [2], [], true], [4, [2], [], true], [5, [], [], false]]).map(([n, ins, outs, leads]) => ({ n, title: `Part ${n}`, ins, outs, leads }));
  assert.deepEqual(edgesOf(scenes), [
    { from: 1, to: 2, style: "solid", check: false },
    { from: 1, to: 3, style: "faded", check: false },
    { from: 2, to: 4, style: "solid", check: false },
    { from: 2, to: 3, style: "faded", check: false },
    { from: 4, to: 5, style: "dashed", check: true },
  ]);
  const svg = mapSvg(scenes, edgesOf(scenes));
  assert.match(svg, /^<svg /u);
  assert.equal((svg.match(/<rect x=/gu) ?? []).length, 5);
  // no arrowheads: square paths, one per link, the assumed one dashed
  assert.doesNotMatch(svg, /marker/u);
  assert.equal((svg.match(/stroke-linejoin="miter"/gu) ?? []).length, 5);
  assert.equal((svg.match(/stroke-dasharray="22 10"/gu) ?? []).length, 1);
  // read top to bottom: each step from the first scene is a row lower; the scene with no leads is ringed
  const ys = [...svg.matchAll(/<rect x="[\d.]+" y="(?<y>[\d.]+)" width="176"/gu)].map((m) => Number(m[1]));
  assert.ok(ys[0] < ys[1] && ys[1] < ys[2] && ys[2] === ys[3] && ys[3] < ys[4]);
  assert.equal((svg.match(/stroke-dasharray="6 4"/gu) ?? []).length, 1);
  assert.match(mapSvg(scenes, edgesOf(scenes), { solid: "S & s", faded: "F", dashed: "D" }, "Map"), /S &#38; s<\/text>/u);
  // the key's lines are the map's own, or nobody can match them
  const strokes = [...mapSvg(scenes, edgesOf(scenes), { solid: "S", faded: "F", dashed: "D" }).matchAll(/ stroke="(?<ink>[^"]+)" stroke-width="10"/gu)].map((m) => m.groups?.ink);
  assert.deepEqual([...new Set(strokes)], ["var(--sots-extras-c-map)"]);
});

void test("a bullet as tall as a heading is still a bullet", () => {
  const run = (str, x, y, h = 10, w = 100) => ({ str, x, y, w, h });
  const flow = { pages: /** @type {[number, number]} */ ([1, 1]), split: 300, top: 0, bottom: 800, headings: [32, 14, 13] };
  const blocks = flowOf({ 1: [run("Clues", 60, 100, 14), run("\u{2022}", 60, 120, 13, 5), run("The bread is warm.", 72, 120), run("\u{2022}", 60, 134, 13, 5), run("The mill is shut.", 72, 134)] }, flow);
  assert.deepEqual(blocks.map((b) => [b.level, b.text, Boolean(b.bullet)]), [[2, "Clues", false], [0, "The bread is warm.", true], [0, "The mill is shut.", true]]);
});

void test("a title across the page is read after both columns above it", () => {
  const run = (str, x, y, h = 10, w = 200) => ({ str, x, y, w, h });
  const flow = { pages: /** @type {[number, number]} */ ([1, 1]), split: 300, top: 0, bottom: 800, headings: [32, 14, 13] };
  const blocks = flowOf({ 1: [run("Left above.", 60, 100), run("Right above.", 320, 100), run("A Title", 150, 300, 32, 160), run("Goes On", 330, 300, 32, 120), run("Left below.", 60, 340), run("Right below.", 320, 340)] }, flow);
  assert.deepEqual(blocks.map((b) => b.text), ["Left above. Right above.", "A Title Goes On", "Left below.", "Right below."]);
});

void test("a raised ordinal ending joins its number, and a left-out box still shows where the gutter is", () => {
  const boxed = [100, 113, 126].map((y) => run(310, y, "boxed", 25));
  const pages = { 1: [run(60, 100, "Up to the 2", 55), { ...run(115, 96, "nd", 6), h: 6 }, run(125, 100, "floor by", 175), run(302, 100, "a", 4), run(60, 113, "stair.", 30), ...boxed] };
  assert.deepEqual(flowOf(pages, { ...FLOW, pages: [1, 1] }, { 1: [{ x0: 308, y0: 90, x1: 500, y1: 130 }] }).map((b) => b.text), ["Up to the 2nd floor by a stair."]);
});

void test("text back at the margin under a bullet's own wrapped lines is a paragraph of its own", () => {
  const page = [
    run(306, 100, "\u{2022}"), run(324, 100, "The dust on the cart is the kind that", 215), run(324, 113, "gathers where stone is cut", 120),
    run(306, 130, "The carter works for the mason, who owes", 230), run(306, 143, "the guild money.", 80),
  ];
  assert.deepEqual(flowOf({ 1: page }, FLOW).map((b) => [b.text, Boolean(b.bullet)]), [["The dust on the cart is the kind that gathers where stone is cut", true], ["The carter works for the mason, who owes the guild money.", false]]);
});
void test("a lone bullet belongs to the right column its text starts in", () => {
  const run = (/** @type {number} */ x, /** @type {number} */ y, /** @type {string} */ str) => ({ x, y, w: str.length * 4, h: 10, str });
  const runs = [run(54, 100, "The left column"), run(54, 112, "goes on."), run(306, 100, "\u25a0"), run(324, 100, "The item"), run(324, 112, "wraps on"), run(324, 124, "and ends.")];
  const blocks = flowOf({ 1: runs }, { pages: [1, 1], split: 297, top: 55, bottom: 770, headings: [32, 14, 13] });
  assert.deepEqual(blocks.map((b) => b.text), ["The left column goes on.", "The item wraps on and ends."]);
});

void test("a scene no lead goes to stands under the map with what starts it", () => {
  const scene = (n, outs, ins, starts = "") => ({ n, title: `Mill ${n}`, outs, ins, leads: true, starts });
  const scenes = [scene(1, [2], []), scene(2, [], [1]), { ...scene(3, [2], [], "The miller <wakes>"), leads: false }, scene(4, [], [2], "Dusk falls")];
  const svg = mapSvg(scenes, edgesOf(scenes), { solid: "S", faded: "F", dashed: "D", waiting: "Later" });
  // scene 4 has a lead to it and keeps its place on the map
  assert.equal((svg.match(/stroke-linejoin="miter"/gu) ?? []).length, 2);
  assert.equal((svg.match(/stroke-dasharray="2 3"/gu) ?? []).length, 1);
  assert.match(svg, />Later<\/text><g data-sots-scene="3">/u);
  assert.match(svg, /The miller &#60;wakes&#62;/u);
  assert.match(svg, />\u2192 2</u);
});

void test("a lone bullet belongs to the right column its text starts in", () => {
  const run = (/** @type {number} */ x, /** @type {number} */ y, /** @type {string} */ str) => ({ x, y, w: str.length * 4, h: 10, str });
  const runs = [run(54, 100, "The left column"), run(54, 112, "goes on."), run(306, 100, "\u25a0"), run(324, 100, "The item"), run(324, 112, "wraps on"), run(324, 124, "and ends.")];
  const blocks = flowOf({ 1: runs }, { pages: [1, 1], split: 297, top: 55, bottom: 770, headings: [32, 14, 13] });
  assert.deepEqual(blocks.map((b) => b.text), ["The left column goes on.", "The item wraps on and ends."]);
});

void test("a paragraph starts, runs on or waits past a page of its own where the register says so", () => {
  const long = (/** @type {number} */ y, /** @type {string} */ str) => ({ x: 54, y, w: 240, h: 10, str });
  const first = [long(100, "The miller owes"), long(112, "the baker. She"), long(124, "Paid in flour, always.")];
  const flow = { pages: /** @type {[number, number]} */ ([1, 3]), split: 297, top: 55, bottom: 770, headings: [32, 14, 13] };
  assert.deepEqual(flowOf({ 1: first }, { ...flow, breaks: [{ page: 1, x: 54, y: 124 }] }).map((b) => b.text), ["The miller owes the baker. She", "Paid in flour, always."]);
  const set = [long(100, "2. Knead the dough"), { ...long(112, "Slowly, by hand."), x: 80 }];
  assert.deepEqual(flowOf({ 1: set }, { ...flow, joins: [{ page: 1, x: 80, y: 112 }] }).map((b) => b.text), ["2. Knead the dough Slowly, by hand."]);
  const pages = { 1: [long(100, "The debt is owed to the")], 2: [{ ...long(100, "The Oven"), h: 14 }, long(130, "It is hot.")], 3: [long(100, "Guild. (Nobody asks.)")] };
  assert.deepEqual(flowOf(pages, { ...flow, joins: [{ page: 3, x: 54, y: 100 }] }).map((b) => b.text), ["The debt is owed to the Guild. (Nobody asks.)", "The Oven", "It is hot."]);
});
