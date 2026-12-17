import { test } from "node:test";
import assert from "node:assert/strict";
import { bandOf, bandPenalty, bandsEntered, edgesOf } from "../scripts/rules/bands.mjs";

// made-up edges; the book's come by import
const EDGES = { hurt: 2, wounded: 5, out: 8 };

test("a value's band: unharmed, two bands, then out below the last edge", () => {
  assert.deepEqual([3, 0, -1, -2, -4, -5, -8, -9].map((v) => bandOf(v, EDGES)), [0, 0, 0, 1, 1, 2, 2, 3]);
});

test("a fall enters each band it passes; a rise enters none", () => {
  assert.deepEqual(bandsEntered(4, -6, EDGES), [1, 2]);
  assert.deepEqual(bandsEntered(-3, -3, EDGES), []);
  assert.deepEqual(bandsEntered(-9, 0, EDGES), []);
  assert.deepEqual(bandsEntered(-6, -20, EDGES), [3]);
});

test("edges and penalties come only from the rules values", () => {
  const rules = { healthHurt: 2, healthWounded: 5, healthOut: 8, healthPenalty1: 3, healthPenalty2: 4 };
  assert.deepEqual(edgesOf(rules, "health"), EDGES);
  assert.equal(edgesOf(rules, "morale"), null);
  assert.deepEqual([0, 1, 2, 3].map((b) => bandPenalty(b, rules, "health")), [0, 3, 4, 0]);
});
