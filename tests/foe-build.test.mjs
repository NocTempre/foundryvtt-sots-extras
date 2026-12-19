import { test } from "node:test";
import assert from "node:assert/strict";
import { figuresFor, thresholdFor } from "../scripts/sheet/foe-build.mjs";
import { runOp } from "../scripts/importer/register.mjs";

const rules = { thresholdRank: 20, thresholdHigh: 7, thresholdLow: 5 };
const track = (/** @type {string} */ key, max = 0, threshold = 0, none = false) => ({ key, max, threshold, none });
const brief = (/** @type {ReturnType<typeof figuresFor>} */ list) => list.map((f) => [f.what, f.name, f.n]);

test("the book's figures a foe lacks: an empty track, its Threshold, an attack's bonus", () => {
  const foe = { tracks: [track("health"), track("morale", 25, 5)], attacks: [{ id: "a", name: "Bite", bonus: 0 }, { id: "b", name: "Glare", bonus: 3 }] };
  assert.deepEqual(brief(figuresFor({ name: "Grim", tracks: 2, bonus: 3 }, foe, rules)), [["track", "Health", 2], ["threshold", "Health", 5], ["threshold", "Morale", 7], ["bonus", "Bite", 3]]);
});

test("a level with ranges offers no number, a track the foe has none of is left out, and no rules values mean no Threshold", () => {
  assert.deepEqual(figuresFor({ name: "Odd" }, { tracks: [track("health"), track("morale", 25, 5, true)], attacks: [{ id: "a", name: "Bite", bonus: 0 }] }, rules), []);
  assert.deepEqual(figuresFor(undefined, { tracks: [track("health", 25, 5)], attacks: [] }, {}), []);
  assert.equal(thresholdFor(20, rules), 7);
});

test("a paragraph that opens with its name reads as the name or the rest", () => {
  const box = { x0: 0, x1: 100, y0: 0, y1: 50 };
  const runs = [{ x: 1, y: 10, w: 30, h: 10, str: "Grim (a few):" }, { x: 40, y: 10, w: 30, h: 10, str: "Two: or" }, { x: 1, y: 20, w: 30, h: 10, str: "three." }];
  assert.equal(runOp({ op: "text", box, part: "label" }, runs), "Grim (a few)");
  assert.equal(runOp({ op: "text", box, part: "rest" }, runs), "Two: or\nthree.");
});
