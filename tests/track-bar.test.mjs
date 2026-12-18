import { test } from "node:test";
import assert from "node:assert/strict";
import { trackBar } from "../scripts/sheet/track-bar.mjs";

const edges = { hurt: 1, wounded: 6, out: 11 };

test("a track's bands run left to right, worst first, and cover the whole bar", () => {
  const { segments } = trackBar(5, 10, -12, edges);
  assert.deepEqual(segments.map((s) => s.band), [3, 2, 1, 0]);
  assert.equal(segments[0].from, 0);
  assert.equal(segments.at(-1)?.to, 1);
  for (let i = 1; i < segments.length; i++) assert.equal(segments[i].from, segments[i - 1].to);
});

test("the fill reaches the value's own step, and 0 sits where the bar says", () => {
  // 23 steps from -12 to 10: the value 10 fills the bar, -12 fills one step
  assert.equal(trackBar(10, 10, -12, edges).fill, 1);
  assert.equal(trackBar(-12, 10, -12, edges).fill, 1 / 23);
  assert.equal(trackBar(0, 10, -12, edges).zero, 12 / 23);
});

test("without band edges a track is unharmed from 0 up and out below it", () => {
  assert.deepEqual(trackBar(3, 6, -12, null).segments.map((s) => s.band), [3, 0]);
});

test("a value outside the floor and rating widens the bar instead of spilling", () => {
  const bar = trackBar(-14, 4, -12, edges);
  assert.ok(bar.fill > 0 && bar.fill < 1);
  assert.equal(bar.segments[0].from, 0);
});
