/** Undo is the GM's alone, everywhere (Ben, 2026-12-23): one check says so, and all that offers an Undo or carries one out asks it. */
import { test } from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import { at, filesIn, parse, read, walk } from "./source.mjs";

const HOME = "scripts/rules/undo.mjs";
const CHECK = "mayUndo";
const SCRIPTS = filesIn("scripts", ".mjs");
/** The word on the button by its key in the lang files, what a click asks for, and the attribute a card's button carries. */
const NAMES = /^(?:SOTS-EXTRAS\.[\w.]*)?Undo$|^un(?:do|power)$|="undo"|data-[a-z-]*undo\b/u;

/** The check deciding by itself whether there is a button: with an "or" beside it, it would not. */
const GUARDS = /if \(!mayUndo\([^)]*\)[^{;]*\) return|\bmayUndo\([^)]*\) && /u;

const isWords = (/** @type {ts.Node} */ n) => ts.isStringLiteralLike(n) || ts.isTemplateHead(n) || ts.isTemplateMiddle(n) || ts.isTemplateTail(n);
const callsIn = (/** @type {ts.Node} */ node) => {
  /** @type {Set<string>} */
  const names = new Set();
  walk(node, (n) => {
    if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) names.add(n.expression.text);
  });
  return names;
};

// what each named function calls
/** @type {Map<string, Set<string>>} */
const calls = new Map();
for (const file of SCRIPTS) {
  walk(parse(file), (n) => {
    const whichName = () => {
      if (ts.isFunctionDeclaration(n)) return n.name?.text;
      return ts.isVariableDeclaration(n) && n.initializer && ts.isArrowFunction(n.initializer) ? n.name.getText() : "";
    };
    const name = whichName();
    if (name) calls.set(name, new Set([...(calls.get(name) ?? []), ...callsIn(n)]));
  });
}

// the functions that ask before they answer whether there is something to undo
/** @type {Set<string>} */
const guards = new Set();
for (const file of SCRIPTS) {
  walk(parse(file), (n) => {
    if (ts.isFunctionDeclaration(n) && n.name && GUARDS.test(n.getText())) guards.add(n.name.text);
  });
}

/** Whether a function asks the check, itself or in one it hands the click on to. A relayed click is asked about where it lands. */
function asks(/** @type {Set<string>} */ called, deep = 2) {
  if (called.has(CHECK)) return true;
  // one named for it is the one that must ask, whatever else the click may do
  const named = [...called].filter((name) => /undo/iu.test(name) && calls.has(name));
  if (named.length) return named.every((name) => calls.get(name)?.has(CHECK));
  return deep > 0 && [...called].some((name) => name === "relay" || asks(calls.get(name) ?? new Set(), deep - 1));
}

/**
 * The function a node is part of: the outermost one, short of the one that only registers it with Foundry.
 * @param {ts.Node} node
 */
function homeOf(node) {
  // what a relayed click runs
  if (ts.isCallExpression(node.parent) && node.parent.expression.getText() === "onRelay") return node.parent.arguments.at(1) ?? null;
  /** @type {ts.Node|null} */
  let home = null;
  for (let on = /** @type {ts.Node|undefined} */ (node.parent); on; on = on.parent) {
    if (ts.isFunctionDeclaration(on) && /^register[A-Z]/u.test(on.name?.text ?? "")) break;
    if (ts.isFunctionLike(on)) home = on;
  }
  return home;
}

/** Whether a file takes the button off a card for whoever may not press it: a card is stored once, for everyone. */
const strips = (/** @type {string} */ file) => {
  let found = false;
  walk(parse(file), (n) => {
    if (!ts.isCallExpression(n) || n.expression.getText() !== "onCard") return;
    if (callsIn(n).has(CHECK) && /undo[^)]*\)[^;]*\.remove\(\)|undo\.remove\(\)/u.test(n.getText())) found = true;
  });
  return found;
};

void test("one check says who may undo: the GM", () => {
  /** @type {string[]} */
  const bodies = [];
  for (const file of SCRIPTS) {
    walk(parse(file), (n) => {
      if (ts.isVariableDeclaration(n) && n.name.getText() === CHECK && n.initializer && ts.isArrowFunction(n.initializer)) bodies.push(`${file}: ${n.initializer.body.getText()}`);
    });
  }
  assert.deepEqual(bodies, [`${HOME}: Boolean(user?.isGM)`]);
});

void test("an Undo is offered and carried out only where that check is asked", () => {
  /** @type {Set<string>} */
  const open = new Set();
  /** @type {string[]} */
  const seen = [];
  for (const file of SCRIPTS) {
    walk(parse(file), (node) => {
      // what a template shows its button by
      const shown = ts.isPropertyAssignment(node) && node.name.getText() === "undo" && ts.isBinaryExpression(node.initializer);
      if (!shown && !(isWords(node) && NAMES.test(/** @type {ts.StringLiteralLike} */ (node).text))) return;
      // a flag that holds what an Undo needs is not an Undo
      if (ts.isCallExpression(node.parent) && /\.[gs]etFlag$/u.test(node.parent.expression.getText())) return;
      const home = homeOf(node);
      if (!home) return;
      seen.push(file);
      const draws = shown || /<button|createElement\("button"\)/u.test(home.getText());
      const whichAsked = () => {
        if (shown) return callsIn(node).has(CHECK);
        return draws ? GUARDS.test(home.getText()) || [...callsIn(home)].some((name) => /undo/iu.test(name) && guards.has(name)) || strips(file) : asks(callsIn(home));
      };
      const asked = whichAsked();
      if (!asked) open.add(at(parse(file), node));
    });
  }
  assert.ok(seen.length > 0);
  assert.deepEqual([...open], []);
});

void test("a template shows an Undo only by what the check said", () => {
  const buttons = /<button[^>]*(?:="undo"|data-[a-z-]*undo\b)/u;
  const lines = filesIn("templates", ".hbs").flatMap((f) => read(f).split("\n").map((line, i) => ({ line, at: `${f}:${i + 1}` })));
  assert.deepEqual(lines.filter(({ line }) => buttons.test(line) && !/\{\{#if [\w.]*\bundo\}\}\s*<button[^>]*undo/u.test(line)).map((x) => x.at), []);
});
