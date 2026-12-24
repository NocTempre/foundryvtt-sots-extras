import { test } from "node:test";
import assert from "node:assert/strict";
import { dropBeat, endingsAt, isMarked, isTitle, kindOf, kindsOf, links, mergeBeats, mergeQuestions, montageTurns, moveClue, questionsOf, stepBeat, tidy, withClue, withEndings, withoutClue } from "../scripts/adventure/scene-flag.mjs";

void test("links: a list of whole numbers, each once, from a form's strings or an old flag's text", () => {
  assert.deepEqual(links([2, "3", "3", "x", 0, -1, 1.5]), [2, 3]);
  assert.deepEqual(links("2, 3 and 5"), [2, 3, 5]);
  assert.deepEqual(links(""), []);
  assert.deepEqual(links(undefined), []);
  assert.deepEqual(links("4"), [4]);
  assert.deepEqual(links(7), [7]);
});

void test("kindOf: trimmed and single-spaced", () => {
  assert.equal(kindOf("  Core   scene "), "Core scene");
  assert.equal(kindOf(null), "");
});

void test("tidy: an update's links become numbers and its type trimmed, nested or by path", () => {
  assert.deepEqual(tidy({ adventure: { outs: ["2", "4"], ins: "1", kind: " Hazard ", n: 3 } }), { adventure: { outs: [2, 4], ins: [1], kind: "Hazard", n: 3, leads: true } });
  assert.deepEqual(tidy({ "adventure.outs": "2, 5", "adventure.kind": " Core" }), { "adventure.outs": [2, 5], "adventure.kind": "Core", "adventure.leads": true });
  // links saved as they were leave the map's guess alone
  assert.equal(/** @type {any} */ (tidy({ adventure: { outs: ["4", "2"], kind: "" } }, { outs: "2, 4" })).adventure.leads, undefined);
  // the import says whether the book gave the links
  assert.equal(/** @type {any} */ (tidy({ adventure: { outs: [], leads: false } })).adventure.leads, false);
  // keys the update leaves out stay out
  assert.deepEqual(tidy({ adventure: { revelation: "x" } }), { adventure: { revelation: "x" } });
});

void test("kindsOf: each type once, sorted, blanks left out", () => {
  assert.deepEqual(kindsOf([{ kind: "Core" }, { kind: "Alternate" }, { kind: " Core " }, {}, { kind: "" }]), ["Alternate", "Core"]);
});

void test("withClue: into the beat of its id, else the first, else a new one; never twice", () => {
  const make = () => "new";
  const sections = [{ id: "s", title: "Scene 2", clues: ["a"] }, { id: "k", title: "The Cellar", clues: ["b"] }];
  assert.deepEqual(withClue(sections, "c", "k", "Scene 2", make), [{ id: "s", title: "Scene 2", clues: ["a"] }, { id: "k", title: "The Cellar", clues: ["b", "c"] }]);
  assert.deepEqual(withClue(sections, "c", "", "Scene 2", make)[0].clues, ["a", "c"]);
  assert.deepEqual(withClue(sections, "b", "s", "Scene 2", make), sections);
  assert.deepEqual(withClue([], "c", "", "Scene 9", make), [{ id: "new", title: "Scene 9", clues: ["c"] }]);
  // the input is left as it was
  assert.deepEqual(sections[1].clues, ["b"]);
});

void test("a beat's own fields, its note among them, survive a clue moving in or out", () => {
  const beats = [{ id: "b1", title: "2.1", clues: ["a"], note: "Keep me" }];
  assert.deepEqual(withClue(beats, "b", "b1", "Scene 2", () => "new"), [{ id: "b1", title: "2.1", clues: ["a", "b"], note: "Keep me" }]);
  assert.deepEqual(withoutClue(beats, "a"), [{ id: "b1", title: "2.1", clues: [], note: "Keep me" }]);
});

void test("withoutClue: the key leaves every section, the sections stay", () => {
  assert.deepEqual(withoutClue([{ title: "A", clues: ["a", "b"] }, { title: "B", clues: ["b"] }], "b"), [{ title: "A", clues: ["a"] }, { title: "B", clues: [] }]);
});

void test("mergeBeats: the settings' beats keep their clues by id, whatever their title or place; a removed beat's clues go to the kept one before it", () => {
  const before = [{ id: "a", title: "A", clues: ["1"] }, { id: "b", title: "B", clues: ["2"] }, { id: "c", title: "C", clues: ["3"] }];
  assert.deepEqual(mergeBeats([{ id: "c", title: "Renamed", clues: [] }, { id: "a", title: "A", clues: [] }], before), [
    { id: "c", title: "Renamed", clues: ["3"] },
    { id: "a", title: "A", clues: ["1", "2"] },
  ]);
  assert.deepEqual(mergeBeats([{ id: "b", title: "B", clues: [] }], before).map((s) => s.clues), [["2", "1", "3"]]);
  assert.deepEqual(mergeBeats([{ id: "x", title: "New", clues: [] }], []), [{ id: "x", title: "New", clues: [] }]);
});

void test("dropBeat: the beat's clues join the one before it, else the next", () => {
  const beats = [{ id: "a", title: "A", clues: ["1"] }, { id: "b", title: "B", clues: ["2"] }];
  assert.deepEqual(dropBeat(beats, 1), [{ id: "a", title: "A", clues: ["1", "2"] }]);
  assert.deepEqual(dropBeat(beats, 0), [{ id: "b", title: "B", clues: ["2", "1"] }]);
});

void test("moveClue: out of every beat and into the one of that id, else the first", () => {
  const beats = [{ id: "a", title: "A", clues: ["1"] }, { id: "b", title: "B", clues: [] }];
  assert.deepEqual(moveClue(beats, "1", "b").map((s) => s.clues), [[], ["1"]]);
  assert.deepEqual(moveClue(beats, "1", "gone").map((s) => s.clues), [["1"], []]);
});

void test("stepBeat: places are left together, and come back to at the first", () => {
  const beats = [{}, { place: true }, { place: true }, {}];
  assert.deepEqual([0, 1, 2, 3].map((at) => stepBeat(beats, at, 1)), [1, 3, 3, 3]);
  assert.deepEqual([0, 1, 2, 3].map((at) => stepBeat(beats, at, -1)), [0, 0, 0, 1]);
  assert.equal(stepBeat([{}, { place: true }], 1, 1), 1);
});

void test("montageTurns: round the table, on from the last to speak", () => {
  assert.deepEqual(montageTurns(["a", "b", "c", "d"], []), ["a", "b", "c"]);
  assert.deepEqual(montageTurns(["a", "b", "c", "d"], [{ who: ["a", "b", "c"] }]), ["d", "a", "b"]);
  assert.deepEqual(montageTurns(["a", "b"], [{ who: ["a", "b", ""] }]), ["a", "b", "a"]);
  assert.deepEqual(montageTurns([], []), ["", "", ""]);
  assert.deepEqual([isMarked(true), isMarked("true"), isMarked("false"), isMarked(undefined)], [true, true, false, false]);
});

void test("the title scene is scene 0 with its questions, and an import keeps what the table answered", () => {
  assert.deepEqual([isTitle({ n: 0, start: [] }), isTitle({ n: 0 }), isTitle({ n: 1, start: [] })], [true, false, false]);
  // Foundry's form keeps a list by place
  assert.deepEqual(questionsOf({ 0: { text: "Weather?", answer: "Rain" }, 1: { text: "Season?" } }), [{ text: "Weather?", answer: "Rain" }, { text: "Season?", answer: "" }]);
  const had = [{ text: "Weather?", answer: "Rain" }, { text: "Gone from the book?", answer: "x" }, { text: "Ours", answer: "" }];
  assert.deepEqual(mergeQuestions(["Season?", "Weather?"], had), [
    { text: "Season?", answer: "" },
    { text: "Weather?", answer: "Rain" },
    { text: "Gone from the book?", answer: "x" },
    { text: "Ours", answer: "" },
  ]);
});

void test("endings: one of each choice happens, the first until another is picked, and the strip passes the rest", () => {
  const beats = /** @type {{id: string, either?: boolean, out?: boolean}[]} */ ([{ id: "a" }, { id: "b" }, { id: "c", either: true }, { id: "d" }]);
  assert.deepEqual([0, 1, 2, 3].map((at) => endingsAt(beats, at)), [{ from: 0, to: 0 }, { from: 1, to: 2 }, { from: 1, to: 2 }, { from: 3, to: 3 }]);
  const outs = (/** @type {{id: string, out?: boolean}[]} */ all) => all.filter((b) => b.out).map((b) => b.id);
  const picked = withEndings(beats, 2);
  assert.deepEqual([outs(withEndings(beats)), outs(picked), outs(withEndings(picked)), outs(withEndings(picked, 1))], [["c"], ["b"], ["b"], ["c"]]);
  assert.deepEqual([stepBeat(picked, 0, 1), stepBeat(picked, 2, -1)], [2, 0]);
});

void test("mergeBeats: what a beat asks and which ending it is stay through the settings", () => {
  const before = [{ id: "a", title: "A", clues: [], asks: [{ id: "ask1" }], either: true, out: true }];
  assert.deepEqual(mergeBeats([{ id: "a", title: "B", clues: [] }], /** @type {any} */ (before)), [{ ...before[0], title: "B" }]);
});
