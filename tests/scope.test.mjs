import { test } from "node:test";
import assert from "node:assert/strict";
import { bookIn, leftIn, reviewKey, scopeOf } from "../scripts/adventure/scope.mjs";

const one = { book: { id: "one" }, entries: { adventure1: { kind: "adventure" }, hero1: { kind: "hero" } } };
const two = { book: { id: "two" }, entries: { adventure1: { kind: "adventure" }, adventure2: { kind: "adventure" } } };

void test("a book's only adventure goes by the book's name, and one of several by its own", () => {
  assert.equal(scopeOf(one, "adventure1"), "one");
  assert.equal(scopeOf(two, "adventure2"), "two.adventure2");
  assert.equal(bookIn(scopeOf(one, "adventure1")), "one");
  assert.equal(bookIn(scopeOf(two, "adventure2")), "two");
});

void test("a scene left unchecked in one adventure is not left out of another", () => {
  assert.equal(reviewKey(one, "adventure1", "scene:1"), "scene:1");
  const unchecked = new Set([reviewKey(two, "adventure1", "scene:1"), reviewKey(two, "adventure2", "clue:clue9"), "hero1"]);
  assert.deepEqual([...leftIn(two, "adventure1", unchecked)], ["scene:1"]);
  assert.deepEqual([...leftIn(two, "adventure2", unchecked)], ["clue:clue9"]);
  assert.deepEqual([...leftIn(one, "adventure1", new Set(["scene:1"]))], ["scene:1"]);
});
