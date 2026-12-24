import { test } from "node:test";
import assert from "node:assert/strict";
import { PICKS, SIZES, START, apart, changedStyle, contrast, faceFor, fitsStyle, framed, styleVars, styleWarnings, wholeStyle } from "../scripts/style/style-math.mjs";

void test("a style keeps only what fits and differs from the start", () => {
  assert.deepEqual(changedStyle({ ...START }), {});
  assert.deepEqual(changedStyle({ "paper": "#ffffff", "text": "red", "box": "round", "banner": "wavy", "cut": 40, "gap": 6, "other": 1, "font-all": "", "font-hero": "foundry" }), { "paper": "#ffffff", "box": "round", "gap": 6, "font-hero": "foundry" });
  assert.equal(wholeStyle({ gap: 6 }).gap, 6);
  assert.equal(wholeStyle({}).paper, START.paper);
});

void test("every start is a value its key may have", () => {
  for (const [key, value] of Object.entries(START)) assert.ok(fitsStyle(key, value), key);
});

void test("the corner of a box is cut, round or square", () => {
  const vars = (/** @type {string} */ box) => styleVars({ ...START, box, cut: 16 }, ["box"]);
  assert.match(vars("cut")["--sots-extras-shape-box"] ?? "", /calc\(100% - 1rem\)/u);
  assert.deepEqual([vars("round")["--sots-extras-shape-box"], vars("round")["--sots-extras-shape-round"], vars("round")["--sots-extras-shape-mark"]], ["none", "1rem", "none"]);
  assert.equal(vars("square")["--sots-extras-shape-round"], "0");
  assert.deepEqual(styleVars({ ...START, cut: 16 }, ["cut"]), styleVars({ ...START, cut: 16 }, ["box"]));
});

void test("only the values asked for are set, and space scales with the gap", () => {
  assert.deepEqual(styleVars({ ...START, paper: "#ffffff" }, ["paper"]), { "--sots-extras-c-paper": "#ffffff" });
  const wide = styleVars({ ...START, gap: 16 }, ["gap"]);
  assert.equal(wide["--sots-extras-space-8"], "1rem");
  assert.equal(wide["--sots-extras-space-4"], "0.5rem");
});

void test("every pick and size gives each of its properties a value", () => {
  for (const [key, options] of Object.entries(PICKS)) for (const v of options) assert.ok(Object.values(styleVars({ ...START, [key]: v }, [key])).every((x) => x && !x.includes("undefined")), `${key} ${v}`);
  for (const [key, { min, max }] of Object.entries(SIZES)) for (const v of [min, max]) assert.ok(Object.values(styleVars({ ...START, [key]: v }, [key])).every((x) => !/undefined|NaN/u.test(x)), `${key} ${v}`);
});

void test("a player's lettering stands over the world's start", () => {
  const world = wholeStyle({ "font-all": "foundry", "font-hero": "book" });
  assert.equal(faceFor("hero", {}, world), "book");
  assert.equal(faceFor("foe", {}, world), "foundry");
  assert.equal(faceFor("hero", { all: "foundry" }, world), "foundry");
  assert.equal(faceFor("foe", { all: "foundry", foe: "book" }, world), "book");
  assert.equal(faceFor("foe", {}, START), "book");
});

void test("a frame keeps its colour wherever a title can be read on it, and moves just enough where none can", () => {
  const [light, dark] = ["#f8f1e4", "#2b1a14"];
  assert.deepEqual(framed("#721449", light, dark), { frame: "#721449", title: light });
  assert.deepEqual(framed("#e0b040", light, dark), { frame: "#e0b040", title: dark });
  for (const [color, title] of /** @type {const} */ ([["#747474", light], ["#808080", dark], ["#6d8139", light], ["#9e66ab", dark]])) {
    const got = framed(color, light, dark);
    const reads = contrast(got.frame, got.title);
    assert.equal(got.title, title, color);
    assert.ok(reads >= 4.5 && reads < 4.75, `${color} ${got.frame} ${reads}`);
    assert.ok(apart(color, got.frame) < 0.1, `${color} moved little`);
  }
});

void test("contrast and distance", () => {
  assert.equal(Math.round(contrast("#000000", "#ffffff")), 21);
  assert.equal(apart("#336699", "#336699"), 0);
  assert.ok(Math.abs(apart("#000000", "#ffffff") - 1) < 0.001);
});

void test("a changed colour is warned of when it is too close or hard to read, one left alone never", () => {
  const started = { ink: "#6c1f17", foe: "#721449", good: "#535f2c" };
  assert.deepEqual(styleWarnings(started, started, START), {});
  assert.deepEqual(styleWarnings({ ...started, good: "#701448" }, started, START), { good: { near: "foe" } });
  assert.deepEqual(styleWarnings(started, started, { ...START, paper: "#40302a" }), { paper: { read: true } });
  assert.deepEqual(styleWarnings({ ...started, ink: "#e0c8c0" }, started, { ...START, cream: "#f0f0f0" }), { cream: { read: true } });
});
