import { test } from "node:test";
import assert from "node:assert/strict";
import { bandColumns, bandOf, bandPenalty, bandsEntered, edgesOf, heldBand } from "../scripts/rules/bands.mjs";

// made-up edges; the book's come by import
const EDGES = { hurt: 2, wounded: 5, out: 8 };

void test("a value's band: unharmed, two bands, then out below the last edge", () => {
  assert.deepEqual([3, 0, -1, -2, -4, -5, -8, -9].map((v) => bandOf(v, EDGES)), [0, 0, 0, 1, 1, 2, 2, 3]);
});

void test("whoever was in the second band stays there until the track is back at 0", () => {
  assert.deepEqual([[1, 0], [1, 1], [1, 2], [1, 3], [0, 2], [2, 3], [3, 2]].map(([band, had]) => heldBand(band, had)), [1, 1, 2, 2, 0, 2, 3]);
});

void test("a fall enters each band it passes; a rise enters none", () => {
  assert.deepEqual(bandsEntered(4, -6, EDGES), [1, 2]);
  assert.deepEqual(bandsEntered(-3, -3, EDGES), []);
  assert.deepEqual(bandsEntered(-9, 0, EDGES), []);
  assert.deepEqual(bandsEntered(-6, -20, EDGES), [3]);
});

void test("edges and penalties come only from the band rows", () => {
  const rows = [{ edge: null, penalty: null }, { edge: 2, penalty: 3 }, { edge: 5, penalty: 4 }, { edge: 8, penalty: null }];
  assert.deepEqual(edgesOf(rows), EDGES);
  assert.equal(edgesOf(rows.slice(0, 3)), null);
  assert.equal(edgesOf([]), null);
  assert.deepEqual([0, 1, 2, 3].map((b) => bandPenalty(b, rows)), [0, 3, 4, 0]);
});

void test("each band's span, for a reader", () => {
  const rows = [{ name: "a" }, { name: "b", edge: 2 }, { name: "c", edge: 4 }, { name: "d", edge: 9 }];
  assert.deepEqual(bandColumns(rows).map((b) => [b.from, b.to]), [[null, -1], [-2, -3], [-4, -9], [-9, null]]);
  assert.deepEqual(bandColumns([{}, {}, {}, {}]), []);
});
