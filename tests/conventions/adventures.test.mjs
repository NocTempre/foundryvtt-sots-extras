/**
 * Every adventure an import brings is played from its first scene to its last
 * by a live test (tools/e2e/play-book.mjs), so a release plays them all: one
 * more in a register fails here until a spec plays it.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { filesIn, read } from "./source.mjs";
import { scopeOf } from "../../scripts/adventure/scope.mjs";

/** The adventures of the books' registers, and of the sites' articles, by the names their scenes go by. */
function imported() {
  const books = filesIn("register", ".json").filter((f) => !f.includes("web/")).map((f) => JSON.parse(read(f))).filter((reg) => reg.book);
  const sites = filesIn("register/web", ".json").map((f) => JSON.parse(read(f))).filter((reg) => reg.site);
  return [
    ...books.flatMap((reg) => Object.keys(reg.entries).filter((key) => reg.entries[key].kind === "adventure").map((key) => scopeOf(reg, key))),
    ...sites.flatMap((reg) => Object.values(/** @type {Record<string, any>} */ (reg.articles)).filter((a) => a.adventure).map((a) => `web-${reg.site.id}.${a.adventure.key}`)),
  ].sort();
}

void test("every adventure an import brings has a live test that plays it", () => {
  const played = filesIn("tools/e2e", ".spec.mjs").map(read).filter((text) => text.includes("./play-book.mjs")).flatMap((text) => [...text.matchAll(/\badventure: "(?<name>[^"]+)"/gu)].map((m) => m[1])).sort();
  assert.ok(imported().length >= 15, "the registers were read");
  assert.deepEqual(played, imported());
});
