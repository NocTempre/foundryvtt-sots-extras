import assert from "node:assert/strict";
import { test } from "node:test";
import { pageRefs } from "../scripts/importer/page-refs.mjs";

const SHORTS = { AB: "ab", CD: "cd" };
const read = (/** @type {string} */ text, own = "") => pageRefs(text, own, SHORTS).map((r) => [text.slice(r.start, r.end), r.book, r.page]);

void test("a page is the book's it is printed in, or the one named in front of it", () => {
  assert.deepEqual(read("Gates (see p. 217), then CD p. 9 and pp. 12-14.", "ab"), [["p. 217", "ab", 217], ["CD p. 9", "cd", 9], ["pp. 12-14", "ab", 12]]);
  assert.deepEqual(read("SotS p. 1, AB pp. 63 to 77, 3 guards", ""), [["AB pp. 63 to 77", "ab", 63]]);
  assert.deepEqual(read("See p. 4. AB p. 5"), [["AB p. 5", "ab", 5]]);
});

void test("words that only look like a page are left alone", () => {
  assert.deepEqual(read("Step. 4, 3 pp, p. x, Help p. 7", "ab"), [["p. 7", "ab", 7]]);
});
