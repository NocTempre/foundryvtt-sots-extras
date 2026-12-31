/** No live test waits a fixed time (owner, 2026-12-31): it waits for what it expects, and where nothing should come, until nothing is under way (`quiet`, tools/e2e/quiet.mjs). */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { filesIn } from "./source.mjs";

/** Times that are no pause: what is done takes so long, or gives up then. */
const TAKES = new Map([
  ["tools/e2e/one-click.spec.mjs", "a finger rests on the ability this long"],
  ["tools/e2e/playtest-scenes.spec.mjs", "a slow server, played"],
  ["tools/e2e/put-back.mjs", "a window that asks before it closes is not waited for longer"],
  ["tools/e2e/smoke/press.mjs", "a window that asks before it closes is not waited for longer"],
]);
const PAUSE = /waitForTimeout\(|setTimeout\(\w+, ?\d+\)/u;
/** A look every so often until something is so is no pause: the loop stands right above it. */
const LOOP = /\b(?:for|while) \(|function later\(|const look = /u;

void test("no live test waits a fixed time", () => {
  const found = filesIn("tools/e2e", ".mjs").flatMap((path) => {
    const file = path.replaceAll("\\", "/");
    const lines = fs.readFileSync(path, "utf8").split("\n");
    return lines.flatMap((line, i) => (PAUSE.test(line) && !line.includes("test.setTimeout") && !(line.includes("setTimeout(") && LOOP.test(lines.slice(Math.max(0, i - 4), i + 1).join("\n"))) ? [{ file, line: `${file}:${i + 1}: ${line.trim()}` }] : []));
  });
  assert.deepEqual(found.filter(({ file }) => !TAKES.has(file)).map(({ line }) => line), [], "wait for the thing itself, or for `quiet()`");
  assert.deepEqual([...TAKES.keys()].filter((file) => found.filter((f) => f.file === file).length !== 1), [], "each of these holds its one");
});
