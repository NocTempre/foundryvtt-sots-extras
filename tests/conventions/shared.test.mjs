/** What every subsystem needs has one home, and no file keeps a copy of it. */
import { test } from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import { breaches, filesIn } from "./source.mjs";

const SCRIPTS = filesIn("scripts", ".mjs");
const others = (/** @type {string} */ home) => SCRIPTS.filter((f) => f !== home);
const plain = (/** @type {ts.Node} */ node) => node.getText().replaceAll(/\s+/gu, "");

void test("text is made safe for HTML by esc, in scripts/text.mjs", () => {
  assert.deepEqual(breaches(others("scripts/text.mjs"), (node) => ts.isIdentifier(node) && node.text === "escapeHTML"), []);
});

void test("a subsystem takes its strings from words, in scripts/text.mjs", () => {
  // a function whose own parameter ends a key of ours, and does no more than look it up
  const copies = (/** @type {ts.Node} */ node) => {
    if (!ts.isArrowFunction(node) || ts.isBlock(node.body)) return false;
    const [key] = node.parameters;
    return Boolean(key) && ts.isIdentifier(key.name) && new RegExp(`^\\(?.*i18n\\?\\.(format|localize)\\(\`SOTS-EXTRAS\\.[\\w.]+\\.\\$\\{${key.name.text}\\}\`.*\\?\\?${key.name.text}$`, "u").test(plain(node.body));
  };
  assert.deepEqual(breaches(others("scripts/text.mjs"), copies), []);
});

void test("a typed or stored value becomes a whole number by int or whole, in scripts/numbers.mjs", () => {
  assert.deepEqual(breaches(others("scripts/numbers.mjs"), (node) => ts.isCallExpression(node) && /^Math\.trunc\(Number\(.*\)\|\|0\)$/u.test(plain(node))), []);
});

void test("chat cards and the buttons on them have one listener, in scripts/chat.mjs", () => {
  const listens = (/** @type {ts.Node} */ node) => ts.isCallExpression(node) && (plain(node).startsWith("Hooks.on(\"renderChatMessageHTML\"") || plain(node).startsWith("document.body.addEventListener(\"click\""));
  assert.deepEqual(breaches(others("scripts/chat.mjs"), listens), []);
});
