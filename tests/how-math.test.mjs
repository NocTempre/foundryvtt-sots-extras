import { test } from "node:test";
import assert from "node:assert/strict";
import { finalOf, signed, split, sumLine } from "../scripts/sheet/how-math.mjs";

const rows = [{ text: "hurt", n: 2 }, { text: "a point", n: -3 }, { text: "typed", n: 1 }, { text: "a note" }];

void test("the values that went in are what the total is made from", () => {
  assert.deepEqual(split(rows), { up: 3, down: 3 });
  assert.equal(sumLine(4, rows), "4 + 3 − 3");
  assert.equal(sumLine("1d6", []), "1d6");
  const { up, down } = split(rows);
  assert.equal(finalOf(4, down - up), 4);
});

void test("a bonus never takes a Difficulty below 1, nor raises one set lower", () => {
  assert.equal(finalOf(3, 9), 1);
  assert.equal(finalOf(0, 2), 0);
  assert.equal(finalOf(3, -2), 5);
});

void test("a number shows its sign", () => {
  assert.deepEqual([signed(2), signed(0), signed(-2)], ["+2", "+0", "−2"]);
});
