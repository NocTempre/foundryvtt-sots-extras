import { test } from "node:test";
import assert from "node:assert/strict";
import { checkStep, stepsOf } from "../scripts/sheet/hero-steps.mjs";
import table from "../scripts/rules/tables/heroSteps.mjs";

const facts = { profession: "", adjectives: "", named: true, sorcery: { ranks: 0, both: false, cast: 0, spheres: { have: 0, of: 0 }, aimed: false, learned: false }, languages: { have: 0, of: null, unmet: 0 }, thresholds: [], grit: [], start: [] };
const line = (/** @type {string} */ key, /** @type {number} */ have, /** @type {number} */ of, more = {}) => ({ key, have, of, least: 0, top: 0, ...more });
const says = (/** @type {string} */ check, /** @type {any[]} */ lines = [], more = {}) => {
  const c = checkStep(check, { ...facts, ...more }, lines);
  return [c.state, c.n];
};

void test("a row with no check goes with the step above it, whatever its words", () => {
  const rows = [{ step: "x" }, { step: "9", check: "heroName" }, { step: "a" }, { step: "b" }, { step: "1", check: "gear" }];
  assert.deepEqual(stepsOf(rows).map((s) => [s.row.check, s.under.map((r) => r.step)]), [["heroName", ["a", "b"]], ["gear", []]]);
  assert.deepEqual(stepsOf(/** @type {{step: string, check?: string}[]} */ ([{ step: "1" }, { step: "2" }])).map((s) => s.row.step), ["1", "2"]);
});

void test("a points step is left, done or over, and an ability too high is over with no point too many", () => {
  assert.deepEqual([[7, 9], [9, 9], [11, 9]].map(([a, b]) => says("general", [line("general", a, b)])), [["left", 2], ["done", 0], ["over", 2]]);
  assert.deepEqual(says("general", [line("general", 9, 9, { top: 4 })]), ["over", 0]);
  assert.deepEqual(says("tracks", [line("tracks", 9, 9, { least: 2 })]), ["over", 0]);
  assert.deepEqual(says("allegiances", [line("allies", 2, 2), line("enemies", 0, 1)]), ["left", 1]);
  assert.deepEqual(says("gear", [line("gear", 8, 4)]), ["done", 0]);
  assert.deepEqual(says("investigative"), ["none", 0]);
});

void test("a box is empty until it holds something, and Sorcery asks only a hero with Corruption", () => {
  assert.deepEqual([says("profession"), says("profession", [], { profession: "Baker" }), says("heroName", [], { named: false })], [["empty", 0], ["done", 0], ["empty", 0]]);
  assert.deepEqual(says("character", [line("drives", 2, 2)]), ["empty", 0]);
  const at = (/** @type {number} */ ranks, /** @type {number} */ have, aimed = true, learned = true, both = false) => says("sorcery", [], { sorcery: { ranks, both, cast: 0, spheres: { have, of: ranks }, aimed, learned } });
  assert.deepEqual([at(0, 0, false), at(2, 1), at(1, 2), at(1, 1, false), at(1, 1, true, false), at(1, 1)], [["done", 0], ["left", 1], ["over", 1], ["empty", 0], ["empty", 0], ["done", 0]]);
  // Sorcery with no rank of what gives it, and Spheres left from ranks that are gone
  const none = (/** @type {number} */ cast, /** @type {number} */ have) => checkStep("sorcery", { ...facts, sorcery: { ...facts.sorcery, cast, spheres: { have, of: 0 } } }, []);
  assert.deepEqual([none(4, 0), none(0, 3)].map((c) => [c.state, c.n, c.lines]), [["unmet", 0, []], ["over", 3, [{ key: "spheres", have: 3, of: 0, both: false }]]]);
  // a language still to name is no point left, one too many is one over
  const speaks = (/** @type {number} */ have, unmet = 0) => says("investigative", [line("investigative", 4, 4)], { languages: { have, of: 3, unmet } });
  assert.deepEqual([speaks(1), speaks(4), speaks(1, 1)], [["done", 0], ["over", 1], ["unmet", 1]]);
});

void test("a fixed value the sheet lacks is there to fill in, and one the rules say nothing of is not", () => {
  const grit = [{ key: "grit", now: 0, book: 2 }, { key: "other", now: 5, book: null }];
  assert.deepEqual(checkStep("grit", { ...facts, grit }, []).fill, [grit[0]]);
  assert.deepEqual([says("grit", [], { grit: [{ ...grit[0], now: 2 }] }), says("grit", [], { grit: [grit[1]] })], [["done", 0], ["none", 0]]);
  // the table offers every check there is
  assert.deepEqual(table.choices.check, ["profession", "character", "investigative", "allegiances", "general", "tracks", "thresholds", "sorcery", "gear", "grit", "start", "heroName"]);
});
