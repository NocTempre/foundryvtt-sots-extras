/** The smoke presses every button of every window (Ben, 2026-12-29): a window it is not told of would pass unseen. */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import ts from "typescript";
import { OTHERS, WINDOWS } from "../../tools/e2e/windows.mjs";
import { filesIn, parse, walk } from "./source.mjs";

/** What each class of the module is made of, as written. */
const made = /** @type {Map<string, string>} */ (new Map());
for (const file of filesIn("scripts", ".mjs")) {
  walk(parse(file), (node) => {
    const parent = ts.isClassLike(node) && node.heritageClauses?.find((c) => c.token === ts.SyntaxKind.ExtendsKeyword)?.types.at(0);
    if (parent && node.name) made.set(node.name.text, parent.getText());
  });
}
const partsOf = (/** @type {string} */ name) => /** @type {string[]} */ ((made.get(name) ?? "").match(/\w+/gu) ?? []);
/** Whether a class is a window: Foundry's own window or sheet is under it. */
const isWindow = (/** @type {string} */ name) => partsOf(name).some((part) => /^(?:ApplicationV2|DialogV2|\w+SheetV2)$/u.test(part) || (made.has(part) && isWindow(part)));

void test("the smoke knows every window of the module, and none that is gone", () => {
  const windows = [...made.keys()].filter(isWindow);
  // one that others are made of is never opened itself
  const opened = windows.filter((name) => !windows.some((other) => partsOf(other).includes(name)));
  const told = new Set(Object.values({ ...WINDOWS, ...OTHERS }).flatMap((w) => [...(w.is ?? []), ...(w.through ?? [])]));
  assert.ok(opened.length > 20);
  assert.deepEqual(opened.filter((name) => !told.has(name)), [], "windows missing from tools/e2e/windows.mjs");
  const foundrys = new Set(["SceneControls", "SceneNavigation", "CompendiumDirectory", "SettingsConfig", "JournalEntrySheet"]);
  assert.deepEqual([...told].filter((name) => /^[A-Z]/u.test(name) && !foundrys.has(name) && !windows.includes(name)), [], "windows that are gone");
});

void test("the live tests open scripts that are there", () => {
  const gone = filesIn("tools/e2e", ".mjs").flatMap((file) => [...fs.readFileSync(file, "utf8").matchAll(/\bscripts\/[a-z/-]+\.mjs\b/gu)].filter(([script]) => !fs.existsSync(script)).map(([script]) => `${file}: ${script}`));
  assert.deepEqual(gone, [], "scripts that moved or are gone");
});
