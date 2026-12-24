/** A function is written once. Two files with the same one are two pieces of code to keep right, and the second is missed. */
import { test } from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import { filesIn } from "./source.mjs";

/** Whether a set of flags holds one of them. */
const has = (/** @type {number} */ flags, /** @type {number} */ one) => Math.floor(flags / one) % 2 === 1;

/** Fewer words and signs than this is a phrase, not a function worth a home of its own. */
const SHORT = 10;

const files = filesIn("scripts", ".mjs");
const program = ts.createProgram(files, { allowJs: true, noLib: true, noEmit: true, types: [], target: ts.ScriptTarget.ESNext, module: ts.ModuleKind.ESNext, moduleResolution: ts.ModuleResolutionKind.Bundler });
const checker = program.getTypeChecker();
const isOurs = (/** @type {ts.Node} */ node) => ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node) || ts.isArrowFunction(node) || ts.isFunctionExpression(node);

/** @param {ts.Identifier} name what it stands for, wherever it was imported from */
function meaningOf(name) {
  const shorthand = ts.isShorthandPropertyAssignment(name.parent) ? checker.getShorthandAssignmentValueSymbol(name.parent) : undefined;
  const found = shorthand ?? checker.getSymbolAtLocation(name);
  return found && has(found.flags, ts.SymbolFlags.Alias) ? checker.getAliasedSymbol(found) : found;
}

/**
 * A function's words with the names it gives itself numbered, and what it takes from its file told by what that is.
 * Two that read the same here do the same.
 * @param {ts.Node} root
 * @param {ts.Node[]} [within] what is being read already, two deep at most
 * @returns {string[]}
 */
function reading(root, within = []) {
  /** @type {Map<ts.Symbol, string>} */
  const own = new Map();
  /** @type {string[]} */
  const words = [];
  const see = (/** @type {ts.Node} */ node) => {
    if (ts.isJSDoc(node)) return;
    const parts = node.getChildren().filter((x) => !ts.isJSDoc(x));
    if (parts.length) {
      parts.forEach(see);
      return;
    }
    const text = node.getText();
    if (!text) return;
    const isMember = (ts.isPropertyAccessExpression(node.parent) && node.parent.name === node) || (ts.isPropertyAssignment(node.parent) && node.parent.name === node);
    const symbol = ts.isIdentifier(node) && !isMember ? meaningOf(node) : undefined;
    const from = symbol?.declarations?.[0];
    if (!symbol || !from) {
      void words.push(text);
      return;
    }
    if (from.getSourceFile() === root.getSourceFile() && from.pos >= root.pos && from.end <= root.end) {
      if (!own.has(symbol)) own.set(symbol, `$${own.size}`);
      void words.push(String(own.get(symbol)));
      return;
    }
    const whichValue = () => {
      if (ts.isVariableDeclaration(from) && has(from.parent.flags, ts.NodeFlags.Const)) return from.initializer;
      return ts.isFunctionDeclaration(from) ? from : undefined;
    };
    // a constant that is only a value, or a function, is what it says; anything else is the one thing of its file
    const value = whichValue();
    const isPlain = value && (ts.isStringLiteral(value) || ts.isNumericLiteral(value) || isOurs(value) || (ts.isCallExpression(value) && value.expression.getText() === "words"));
    if (isPlain && from.getSourceFile() === root.getSourceFile() && within.length < 2 && value !== root) words.push("(", ...reading(value, [...within, value]), ")");
    else words.push(`${from.getSourceFile().fileName}:${from.pos}`);
  };
  if (ts.isFunctionLike(root)) {
    root.parameters.forEach(see);
    words.push("=>");
    const body = /** @type {any} */ (root).body;
    // `{ return x; }` and `x` are the same
    const only = body && ts.isBlock(body) && body.statements.length === 1 && ts.isReturnStatement(body.statements[0]) ? body.statements[0].expression : body;
    if (only) see(only);
  } else see(root);
  return words;
}

void test("a function two files need is written once and shared", () => {
  /** @type {Map<string, string[]>} */
  const homes = new Map();
  for (const file of files) {
    const source = program.getSourceFile(file);
    if (!source) continue;
    const visit = (/** @type {ts.Node} */ node) => {
      if (isOurs(node) && (ts.isFunctionDeclaration(node) || ts.isMethodDeclaration(node) || ts.isVariableDeclaration(node.parent))) {
        const words = reading(node);
        const name = /** @type {any} */ (node).name ?? /** @type {any} */ (node.parent).name;
        const line = source.getLineAndCharacterOfPosition(node.getStart()).line + 1;
        const key = words.join(" ");
        if (words.length >= SHORT) homes.set(key, [...(homes.get(key) ?? []), `${file}:${line} ${name?.getText()}`]);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  const copies = [...homes.values()].filter((at) => at.length > 1).map((at) => at.join(" = "));
  assert.deepEqual(copies, [], `Write each once, in a module the others can import:\n${copies.join("\n")}`);
});
