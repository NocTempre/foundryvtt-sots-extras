import { test } from "node:test";
import assert from "node:assert/strict";
import { MIN_SIDE, firstCrop, fitCrop, resizeCrop } from "../scripts/sheet/crop-math.mjs";

void test("a crop stays whole inside its picture", () => {
  assert.deepEqual(fitCrop({ x: -10, y: -5, size: 100 }, 400, 300), { x: 0, y: 0, size: 100 });
  assert.deepEqual(fitCrop({ x: 350, y: 250, size: 100 }, 400, 300), { x: 300, y: 200, size: 100 });
  // never larger than the short side, never smaller than the least side
  assert.deepEqual(fitCrop({ x: 0, y: 0, size: 900 }, 400, 300), { x: 0, y: 0, size: 300 });
  assert.equal(fitCrop({ x: 0, y: 0, size: 1 }, 400, 300).size, MIN_SIDE);
});

void test("the first crop is the largest square, centred across, at the top", () => {
  assert.deepEqual(firstCrop(400, 600), { x: 0, y: 0, size: 400 });
  assert.deepEqual(firstCrop(600, 400), { x: 100, y: 0, size: 400 });
});

void test("a resized crop keeps its centre where the picture allows", () => {
  assert.deepEqual(resizeCrop({ x: 100, y: 100, size: 100 }, 50, 400, 300), { x: 125, y: 125, size: 50 });
  assert.deepEqual(resizeCrop({ x: 0, y: 0, size: 100 }, 200, 400, 300), { x: 0, y: 0, size: 200 });
});
