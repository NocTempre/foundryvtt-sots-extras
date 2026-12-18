import { test } from "node:test";
import assert from "node:assert/strict";
import { kindOf, kindsOf, links, tidy, withClue, withoutClue } from "../scripts/adventure/scene-flag.mjs";

test("links: a list of whole numbers, each once, from a form's strings or an old flag's text", () => {
  assert.deepEqual(links([2, "3", "3", "x", 0, -1, 1.5]), [2, 3]);
  assert.deepEqual(links("2, 3 and 5"), [2, 3, 5]);
  assert.deepEqual(links(""), []);
  assert.deepEqual(links(undefined), []);
  assert.deepEqual(links("4"), [4]);
  assert.deepEqual(links(7), [7]);
});

test("kindOf: trimmed and single-spaced", () => {
  assert.equal(kindOf("  Core   scene "), "Core scene");
  assert.equal(kindOf(null), "");
});

test("tidy: an update's links become numbers and its type trimmed, nested or by path", () => {
  assert.deepEqual(tidy({ adventure: { outs: ["2", "4"], ins: "1", kind: " Hazard ", n: 3 } }), { adventure: { outs: [2, 4], ins: [1], kind: "Hazard", n: 3, leads: true } });
  assert.deepEqual(tidy({ "adventure.outs": "2, 5", "adventure.kind": " Core" }), { "adventure.outs": [2, 5], "adventure.kind": "Core", "adventure.leads": true });
  // links saved as they were leave the map's guess alone
  assert.equal(/** @type {any} */ (tidy({ adventure: { outs: ["4", "2"], kind: "" } }, { outs: "2, 4" })).adventure.leads, undefined);
  // the import says whether the book gave the links
  assert.equal(/** @type {any} */ (tidy({ adventure: { outs: [], leads: false } })).adventure.leads, false);
  // keys the update leaves out stay out
  assert.deepEqual(tidy({ adventure: { revelation: "x" } }), { adventure: { revelation: "x" } });
});

test("kindsOf: each type once, sorted, blanks left out", () => {
  assert.deepEqual(kindsOf([{ kind: "Core" }, { kind: "Alternate" }, { kind: " Core " }, {}, { kind: "" }]), ["Alternate", "Core"]);
});

test("withClue: into the clue's own section, else the first, else a new one; never twice", () => {
  const sections = [{ title: "Scene 2", clues: ["a"] }, { title: "The Cellar", clues: ["b"] }];
  assert.deepEqual(withClue(sections, "c", "The Cellar", "Scene 2"), [{ title: "Scene 2", clues: ["a"] }, { title: "The Cellar", clues: ["b", "c"] }]);
  assert.deepEqual(withClue(sections, "c", "", "Scene 2")[0].clues, ["a", "c"]);
  assert.deepEqual(withClue(sections, "b", "Scene 2", "Scene 2"), sections);
  assert.deepEqual(withClue([], "c", "", "Scene 9"), [{ title: "Scene 9", clues: ["c"] }]);
  // the input is left as it was
  assert.deepEqual(sections[1].clues, ["b"]);
});

test("a beat's own fields, its note among them, survive a clue moving in or out", () => {
  const beats = [{ title: "2.1", clues: ["a"], note: "Keep me" }];
  assert.deepEqual(withClue(beats, "b", "2.1", "Scene 2"), [{ title: "2.1", clues: ["a", "b"], note: "Keep me" }]);
  assert.deepEqual(withoutClue(beats, "a"), [{ title: "2.1", clues: [], note: "Keep me" }]);
});

test("withoutClue: the key leaves every section, the sections stay", () => {
  assert.deepEqual(withoutClue([{ title: "A", clues: ["a", "b"] }, { title: "B", clues: ["b"] }], "b"), [{ title: "A", clues: ["a"] }, { title: "B", clues: [] }]);
});
