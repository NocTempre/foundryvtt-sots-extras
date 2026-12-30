import { test } from "node:test";
import assert from "node:assert/strict";
import { exitsOf, playersView, recordFor, stateOf, withFacts, withFound, withLeads, withoutFound, writtenLeads } from "../scripts/dashboard/clue-flow.mjs";
import { coreOwed, finders, freeLeads, gapsOf, goneWith, halves, isOpen, openersFrom, reachable, stuck, tries } from "../scripts/dashboard/clue-state.mjs";

/** @param {Partial<import("../scripts/importer/clues.mjs").Clue>} c */
const clue = (c) => ({ id: "x", abilities: [], allegiances: [], general: false, core: false, together: false, text: "", ...c });
/** @type {import("../scripts/dashboard/clue-state.mjs").Hero[]} */
const HEROES = [{ id: "a", name: "Ada", ratings: { charm: 2, lore: 1 }, allies: [] }];
const mapOf = (/** @type {any[]} */ list) => new Map(list.map((c) => [c.id, c]));

void test("a clue's halves: anyone's with no lead is all lead, a printed clue is all answer, and a written lead splits it", () => {
  assert.deepEqual(halves(clue({ general: true, text: "a" })), { lead: "a", learn: "" });
  assert.deepEqual(halves(clue({ abilities: ["charm"], text: "a" })), { lead: "", learn: "a" });
  assert.deepEqual(halves(clue({ general: true, lead: "b", text: "a" })), { lead: "b", learn: "a" });
});

void test("a lead found is never a clue found, whichever way the state is set", () => {
  const c = clue({ id: "1", text: "a" });
  assert.deepEqual(["none", "lead", "clue"].map((s) => recordFor(c, /** @type {any} */ (s))), [{ found: false, led: false }, { found: false, led: true }, { found: true, led: false }]);
  assert.deepEqual(recordFor(clue({ general: true, text: "a" }), "lead"), { found: true, led: false });
  assert.deepEqual([stateOf(c, {}, {}), stateOf(c, {}, { 1: true }), stateOf(c, { 1: {} }, { 1: true })], ["none", "lead", "clue"]);
  assert.equal(stateOf(clue({ id: "1", general: true, text: "a" }), { 1: {} }, {}), "lead");
  assert.equal(isOpen(clue({ id: "2", after: "1" }), {}), false);
});

void test("any one of the clues that open a clue is enough", () => {
  const c = clue({ id: "3", after: "1", also: ["2"] });
  assert.deepEqual([isOpen(c, {}), isOpen(c, { 2: {} }), isOpen(c, { 1: {} })], [false, true, true]);
});

void test("a clue is stuck only when nothing that opens it can ever be found", () => {
  const all = mapOf([clue({ id: "1" }), clue({ id: "2", after: "3" }), clue({ id: "3", after: "2" }), clue({ id: "4", after: "gone", also: ["1"] })]);
  assert.equal(stuck(clue({ id: "5", after: "2", also: ["1"] }), all), undefined);
  assert.equal(stuck(clue({ id: "2", after: "3", also: ["4"] }), all), undefined);
  assert.equal(stuck(clue({ id: "2", after: "3" }), all), "loop");
  assert.equal(stuck(clue({ id: "5", after: "gone", also: ["lost"] }), all), "gone");
});

void test("the clue that opened first stays first when the GM picks more", () => {
  assert.deepEqual(openersFrom(["2", "1"], { after: "1" }), { after: "1", also: ["2"], must: [] });
  assert.deepEqual(openersFrom(["2", "3"], { after: "1" }), { after: "2", also: ["3"], must: [] });
  assert.deepEqual(openersFrom([], { after: "1" }), { after: "", also: [], must: [] });
});

void test("a clue with a lead of its own is not given whole, and needs no answer to be complete", () => {
  assert.deepEqual(freeLeads([clue({ id: "1", general: true, lead: "a", text: "b" })], {}), []);
  assert.deepEqual(gapsOf(clue({ lead: "a", abilities: ["charm"] }), { all: new Map(), names: { charm: "Charm" }, placed: true, heroes: HEROES }), []);
});

void test("clues that teach one fact are settled together", () => {
  const all = [clue({ id: "1", fact: "who" }), clue({ id: "2", fact: "who" }), clue({ id: "3" })];
  assert.deepEqual(withFacts(all, { 1: { by: "a" } }), { 1: { by: "a" }, 2: {} });
  assert.deepEqual(withFacts(all, { 3: {} }), { 3: {} });
  assert.deepEqual(withFacts([clue({ id: "1", fact: "The  Face" }), clue({ id: "2", fact: "the face " }), clue({ id: "3" }), clue({ id: "4", fact: " " })], { 1: {}, 4: {} }), { 1: {}, 2: {}, 4: {} });
});

void test("a clue may ask for a higher rating", () => {
  assert.equal(reachable(clue({ abilities: ["lore"], rank: 2 }), HEROES), false);
  assert.equal(reachable(clue({ abilities: ["charm"], rank: 2 }), HEROES), true);
  assert.deepEqual(finders(clue({ abilities: ["lore"], rank: 2 }), HEROES, {}), []);
  assert.deepEqual(tries([{ title: "", clues: [clue({ id: "1", abilities: ["lore"], rank: 2 })] }], {}, HEROES, {}).tries, []);
});

void test("one core clue is enough to move on", () => {
  const sections = [{ title: "", clues: [clue({ id: "1", core: true }), clue({ id: "2", core: true })] }];
  assert.equal(coreOwed(sections, {}, HEROES, [], {})?.missing.length, 2);
  assert.equal(coreOwed(sections, { 2: {} }, HEROES, [], {}), null);
});

void test("each way out says whether the heroes can get there, and where it stops", () => {
  const list = [
    clue({ id: "1", abilities: ["charm"], core: true }),
    clue({ id: "2", abilities: ["nobility"], after: "1", scenes: [3] }),
    clue({ id: "3", abilities: ["prophecy"], core: true, scenes: [2] }),
    clue({ id: "4", abilities: ["lore"], after: "1", scenes: [4] }),
    clue({ id: "5", abilities: ["charm"], after: "6", scenes: [6] }),
    clue({ id: "6", abilities: ["charm"], after: "5" }),
  ];
  const at = (/** @type {any} */ found) => exitsOf([{ clues: list }], [2, 5], mapOf(list), HEROES, found).map((e) => [e.n, e.state, e.by.map((c) => c.id), e.stops?.map((c) => c.id), e.core]);
  assert.deepEqual(at({}), [
    [2, "no", ["3"], undefined, true],
    [3, "part", ["2"], ["1"], false],
    [4, "yes", ["4"], undefined, false],
    [5, "unset", [], undefined, false],
    [6, "no", ["5"], undefined, false],
  ]);
  assert.deepEqual(at({ 2: {} })[1], [3, "open", ["2"], undefined, false]);
});

void test("a written lead is there to give while its clue is open, has no condition and is not led to", () => {
  const list = [clue({ id: "1", lead: "a" }), clue({ id: "2", lead: "a", note: "only if asked" }), clue({ id: "3" }), clue({ id: "4", lead: "a" }), clue({ id: "5", lead: "a" })];
  assert.deepEqual(writtenLeads(list, { 5: {} }, { 4: true }).map((c) => c.id), ["1"]);
});

void test("the first finder's mark stays unless it is to be replaced, and a clue taken back leaves nothing", () => {
  /** @type {import("../scripts/dashboard/table-record.mjs").Progress} */
  const progress = { found: { a: { by: "h", kept: true } }, led: { b: true }, given: ["a"], scene: 2 };
  assert.equal(withFound(progress, "a", { by: "i" }), progress);
  assert.deepEqual(withFound(progress, "a", { by: "h", kept: false }, true).found, { a: { by: "h", kept: false } });
  assert.deepEqual(withFound(progress, "c", {}), { ...progress, found: { ...progress.found, c: {} } });
  assert.deepEqual(withoutFound(progress, "a"), { ...progress, found: {} });
  assert.deepEqual(withoutFound(progress, "b"), { ...progress, led: {} });
  assert.equal(withoutFound(progress, "c"), progress);
  assert.deepEqual(withLeads(progress, ["a", "d"], ["e"]), { ...progress, found: { ...progress.found, d: {} }, led: { b: true, e: true } });
});

void test("players read their leads and what they learned, and nothing of an answer they lack", () => {
  const sections = [{ title: "The body", clues: [
    clue({ id: "1", abilities: ["charm"], core: true, text: "SECRET", gm: "SECRET", note: "SECRET" }),
    clue({ id: "2", abilities: ["lore"], text: "SECRET" }),
    clue({ id: "3", lead: "A scent", text: "SECRET", showSkills: true, abilities: ["lore"] }),
    clue({ id: "4", text: "Learned", gm: "SECRET" }),
    clue({ id: "5", text: "SECRET" }),
  ] }];
  const show = { skills: false, core: false, from: (/** @type {any} */ _c, /** @type {string} */ title) => `More from ${title}`, nameOf: (/** @type {string} */ k) => k, who: () => "Ada" };
  const led = /** @type {const} */ ({ 1: true, 2: true, 3: true });
  const got = playersView(sections, { 4: { by: "a" } }, led, show);
  assert.deepEqual(got, { open: [{ text: "More from The body", skills: [], core: false }, { text: "A scent", skills: ["lore"], core: false }], known: [{ text: "Learned", by: "Ada" }] });
  assert.ok(!JSON.stringify(got).includes("SECRET"));
  assert.deepEqual(playersView(sections, {}, led, { ...show, skills: true, core: true }).open[0], { text: "More from The body", skills: ["charm", "lore"], core: true });
});

void test("a clue deleted takes its links, and what only it led to is out of reach until something leads there", () => {
  const all = [clue({ id: "1", scenes: [2, 3], beats: ["x"] }), clue({ id: "2", after: "1", must: ["1"] }), clue({ id: "3", after: "2" }), clue({ id: "4", after: "1", also: ["5"] }), clue({ id: "5", scenes: [3] })];
  const { leads, changes, lost, scenes } = goneWith("1", all);
  assert.equal(leads, 5);
  assert.deepEqual(changes, [{ id: "2", after: "", also: [], must: [], adrift: true }, { id: "4", after: "5", also: [], must: [], adrift: false }]);
  assert.deepEqual([lost.map((c) => c.id), scenes], [["2", "3"], [2]]);
  const cut = clue({ id: "2", adrift: true });
  const next = clue({ id: "3", after: "2" });
  assert.deepEqual([isOpen(cut, {}), stuck(cut, mapOf([cut, next])), stuck(next, mapOf([cut, next]))], [false, "adrift", undefined]);
  assert.equal(isOpen({ ...cut, after: "9" }, { 9: {} }), true);
});
