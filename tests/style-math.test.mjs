import { test } from "node:test";
import assert from "node:assert/strict";
import { PICKS, SIZES, START, changedStyle, contrast, faceFor, fitsStyle, framed, styleVars, styleWarnings, wholeStyle } from "../scripts/style/style-math.mjs";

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
  assert.deepEqual(styleVars({ ...START, paper: "#ffffff" }, ["paper"]), { "--sots-extras-c-paper": "#ffffff", "--sots-extras-size-pale": "0.3", "--sots-extras-shape-scheme": "light" });
  // on dark paper no colour needs a dark line, and the browser's own fields go dark
  const dark = styleVars({ ...START, paper: "#0b0a13", text: "#efe6d8" }, ["paper"]);
  assert.deepEqual([dark["--sots-extras-size-pale"], dark["--sots-extras-shape-scheme"]], ["1", "dark"]);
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

void test("a changed colour is warned of when it looks like another or is hard to read, one left alone never", () => {
  const started = { ink: "#6c1f17", foe: "#721449", good: "#526e57", bar: "#2c3536" };
  assert.deepEqual(styleWarnings(started, started, START), {});
  assert.deepEqual(styleWarnings({ ...started, good: "#701448" }, started, START), { good: { near: "foe" } });
  assert.deepEqual(styleWarnings({ ...started, bar: "#711548" }, started, START), { bar: { near: "foe" } });
  assert.deepEqual(styleWarnings(started, started, { ...START, paper: "#40302a" }), { paper: { read: true } });
  assert.deepEqual(styleWarnings({ ...started, ink: "#e0c8c0" }, started, { ...START, cream: "#f0f0f0" }), { ink: { read: true } });
  // a band neither the light words nor the dark ones can be read on
  assert.deepEqual(styleWarnings({ ...started, ink: "#808080" }, started, { ...START, cream: "#d0d0d0", text: "#404040" }).cream, { read: true });
  // headings in the paper's own colour
  assert.deepEqual(styleWarnings({ ...started, ink: String(START.paper) }, started, START), { ink: { read: true } });
});

void test("a frame keeps its colour where a title reads on it, and grows lighter where none does", () => {
  const [light, dark] = [String(START.cream), String(START.text)];
  assert.deepEqual(framed("#721449", light, dark), { frame: "#721449", title: light });
  assert.deepEqual(framed("#6fd8ee", light, dark), { frame: "#6fd8ee", title: dark });
  for (const color of ["#9e66ab", "#be7129", "#667482", "#808080"]) {
    const { frame, title } = framed(color, light, dark);
    assert.equal(title, dark);
    assert.ok(contrast(frame, title) >= 4.5 && contrast(frame, title) < 4.8, `${color} ${frame}`);
  }
});
