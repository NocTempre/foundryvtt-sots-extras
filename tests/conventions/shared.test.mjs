/** What every subsystem needs has one home, and no file keeps a copy of it. */
import { test } from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import { breaches, filesIn } from "./source.mjs";

const SCRIPTS = filesIn("scripts", ".mjs");
const others = (/** @type {string} */ home) => SCRIPTS.filter((f) => f !== home);
const plain = (/** @type {ts.Node} */ node) => node.getText().replace(/\s+/g, "");

test("text is made safe for HTML by esc, in scripts/text.mjs", () => {
  assert.deepEqual(breaches(others("scripts/text.mjs"), (node) => ts.isIdentifier(node) && node.text === "escapeHTML"), []);
});

test("a subsystem takes its strings from words, in scripts/text.mjs", () => {
  // a function whose own parameter ends a key of ours, and does no more than look it up
  const copies = (/** @type {ts.Node} */ node) => {
    if (!ts.isArrowFunction(node) || ts.isBlock(node.body)) return false;
    const [key] = node.parameters;
    return Boolean(key) && new RegExp(`^\\(?.*i18n\\?\\.(format|localize)\\(\`SOTS-EXTRAS\\.[\\w.]+\\.\\$\\{${key.name.getText()}\\}\`.*\\?\\?${key.name.getText()}$`).test(plain(node.body));
  };
  assert.deepEqual(breaches(others("scripts/text.mjs"), copies), []);
});

test("a typed or stored value becomes a whole number by int or whole, in scripts/numbers.mjs", () => {
  assert.deepEqual(breaches(others("scripts/numbers.mjs"), (node) => ts.isCallExpression(node) && /^Math\.trunc\(Number\(.*\)\|\|0\)$/.test(plain(node))), []);
});

test("chat cards and the buttons on them have one listener, in scripts/chat.mjs", () => {
  const listens = (/** @type {ts.Node} */ node) => ts.isCallExpression(node) && (/^Hooks\.on\("renderChatMessageHTML"/.test(plain(node)) || /^document\.body\.addEventListener\("click"/.test(plain(node)));
  assert.deepEqual(breaches(others("scripts/chat.mjs"), listens), []);
});
