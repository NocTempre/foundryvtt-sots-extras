/** The rules CLAUDE.md sets for the code itself. */
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import ts from "typescript";
import { bare, breaches, filesIn, parse, read, rootOf, walk } from "./source.mjs";

const SCRIPTS = filesIn("scripts", ".mjs");
const CODE = [...SCRIPTS, ...filesIn("tools", ".mjs"), ...filesIn("tests", ".mjs"), "eslint.config.mjs"];
const MATH = SCRIPTS.filter((f) => f.endsWith("-math.mjs"));
const UNIT = filesIn("tests", ".test.mjs").filter((f) => !f.startsWith("tests/conventions/"));
const FOUNDRY = new Set(["game", "foundry", "ui", "canvas", "Hooks", "CONFIG", "CONST"]);

const assigns = (/** @type {ts.Node} */ node) => ts.isBinaryExpression(node) && node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment && node.operatorToken.kind <= ts.SyntaxKind.LastAssignment;

void test("nothing tells a linter or the type check to look away", () => {
  // in pieces, so that this file does not name what it looks for
  const away = new RegExp(["(?:es|style)lint-dis(?:able)", "@ts-(?:ig(?:nore)|no(?:check)|expect-er(?:ror))"].join("|"), "u");
  assert.deepEqual([...CODE, ...filesIn("styles", ".css")].filter((f) => away.test(read(f))), []);
});

void test("neither Foundry nor the system is patched", () => {
  const patches = (/** @type {ts.Node} */ node) => {
    if (assigns(node)) {
      const left = bare(/** @type {ts.BinaryExpression} */ (node).left);
      if (!ts.isPropertyAccessExpression(left) && !ts.isElementAccessExpression(left)) return false;
      // CONFIG is Foundry's own place for a module's settings, a document's class aside
      return /\.prototype\b/u.test(left.getText()) || ["foundry", "game", "ui", "Hooks"].includes(rootOf(left)) || (rootOf(left) === "CONFIG" && left.getText().endsWith("documentClass"));
    }
    if (!ts.isCallExpression(node)) return false;
    const called = node.expression.getText();
    return rootOf(node.expression) === "libWrapper" || (/^Object\.(?:assign|definePropert(?:y|ies))$/u.test(called) && /\.prototype\b/u.test(node.arguments.at(0)?.getText() ?? ""));
  };
  assert.deepEqual(breaches(SCRIPTS, patches), []);
});

void test("a -math file knows nothing of Foundry, and a unit test reads it", () => {
  const named = (/** @type {ts.Node} */ node) => ts.isIdentifier(node) && FOUNDRY.has(node.text) && !(ts.isPropertyAccessExpression(node.parent) && node.parent.name === node) && !(ts.isPropertyAssignment(node.parent) && node.parent.name === node);
  assert.ok(MATH.length > 0);
  assert.deepEqual(breaches(MATH, named), []);
  const tests = UNIT.map(read).join("\n");
  assert.deepEqual(MATH.filter((f) => !tests.includes(`/${path.posix.basename(f)}"`)), []);
});

void test("a unit test stands nothing in for Foundry", () => {
  const stands = (/** @type {ts.Node} */ node) =>
    (assigns(node) && ["globalThis", "global"].includes(rootOf(/** @type {ts.BinaryExpression} */ (node).left)))
    || (ts.isCallExpression(node) && /^Object\.(?:assign|defineProperty)$/u.test(node.expression.getText()) && /^global(?:This)?$/u.test(node.arguments.at(0)?.getText() ?? ""));
  assert.deepEqual(breaches(UNIT, stands), []);
});

void test("every subsystem that registers itself is registered, once", () => {
  /** @type {Map<string, number>} */
  const calls = new Map();
  /** @type {string[]} */
  const registers = [];
  for (const file of SCRIPTS) {
    walk(parse(file), (node) => {
      if (ts.isFunctionDeclaration(node) && /^register[A-Z]/u.test(node.name?.text ?? "") && node.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword)) registers.push(String(node.name?.text));
      if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) calls.set(node.expression.text, (calls.get(node.expression.text) ?? 0) + 1);
    });
  }
  assert.ok(registers.length > 0);
  assert.deepEqual(registers.filter((r) => calls.get(r) !== 1), []);
});

/** Every name a script gives others. */
function givenBy(/** @type {string} */ file) {
  const isGiven = (/** @type {ts.Statement} */ x) => ts.canHaveModifiers(x) && ts.getModifiers(x)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
  return new Set(parse(file).statements.flatMap((x) => {
    if (ts.isExportDeclaration(x) && x.exportClause && ts.isNamedExports(x.exportClause)) return x.exportClause.elements.map((e) => e.name.text);
    if (!isGiven(x)) return [];
    if (ts.isVariableStatement(x)) return x.declarationList.declarations.map((d) => d.name.getText());
    return ts.isFunctionDeclaration(x) || ts.isClassDeclaration(x) ? [String(x.name?.text)] : [];
  }));
}

void test("what a live test takes from a script by its file is there", () => {
  const address = String.raw`import\(new URL\("/modules/sots-extras/scripts/(?<file>[^"]+)", location\.href\)\.href\)`;
  const ways = [
    new RegExp(String.raw`\{(?<names>[^{}]+)\} = await ${address}`, "gu"),
    new RegExp(String.raw`${address}\)\.(?<names>\w+)`, "gu"),
    // a file and a function handed to a helper; a name worked out in the test is not known here
    /"(?<file>[a-z]+\/[a-z-]+\.mjs)", "(?<names>\w+)"/gu,
  ];
  const taken = filesIn("tools/e2e", ".mjs").flatMap((spec) => ways.flatMap((way) => [...read(spec).matchAll(way)].flatMap(({ groups = {} }) =>
    groups.names.split(",").map((n) => ({ spec, file: `scripts/${groups.file}`, name: n.split(":", 1)[0].trim() })).filter((x) => /^\w/u.test(x.name)))));
  assert.ok(taken.length > 0);
  assert.deepEqual(taken.filter((x) => !SCRIPTS.includes(x.file) || !givenBy(x.file).has(x.name)), []);
});

void test("a live spec takes its seats from the fixtures, which fail it on any warning or error", () => {
  const specs = filesIn("tools/e2e", ".spec.mjs");
  assert.ok(specs.length > 0);
  assert.deepEqual(specs.filter((f) => !/import \{[^}]*\btest\b[^}]*\} from "\.{1,2}\/(?:fixtures|page|party)\.mjs"/u.test(read(f)) || /import \{[^}]*\btest\b[^}]*\} from "@playwright\/test"/u.test(read(f))), []);
});

void test("a message to the user comes from the lang files", () => {
  const typed = (/** @type {ts.Node} */ node) => {
    if (!ts.isCallExpression(node) || !/\bnotifications\?*\.(?:info|warn|error|success|notify)$/u.test(node.expression.getText())) return false;
    const said = node.arguments.at(0);
    const literal = /** @type {any} */ (said && bare(said));
    return Boolean(said) && ts.isStringLiteralLike(literal) && !literal.text.startsWith("SOTS-EXTRAS.");
  };
  assert.deepEqual(breaches(SCRIPTS, typed), []);
});

void test("a word of warning to the user stays out of the console", () => {
  const loud = (/** @type {ts.Node} */ node) => ts.isCallExpression(node) && /\bnotifications\?*\.warn$/u.test(node.expression.getText()) && !node.arguments.some((a) => /\bconsole: false\b/u.test(a.getText()));
  assert.deepEqual(breaches(SCRIPTS, loud), []);
});

void test("a window that asks something has the board's look", () => {
  const plain = (/** @type {ts.Node} */ node) => ts.isCallExpression(node) && /\bDialogV2\)?\.(?:prompt|wait|input|confirm)$/u.test(node.expression.getText()) && !node.arguments.at(0)?.getText().includes('"sots-board"');
  assert.deepEqual(breaches(SCRIPTS, plain), []);
});

void test("points are asked for with a stack of tokens, never a number box alone", () => {
  const boxed = /<input(?=[^>]*type="number")(?=[^>]*name="(?:points|cost|amount|health|morale|spend|pool)")/u;
  assert.deepEqual(SCRIPTS.filter((f) => boxed.test(read(f))), []);
});

void test("a window drawn again is scrolled back: a part that scrolls itself is named \"\", as Foundry looks for any other name inside the part", () => {
  const wrong = SCRIPTS.flatMap((file) => [...read(file).matchAll(/templates\/(?<template>[a-z-]+\.hbs)`, scrollable: \[(?<names>[^\]]*)\]/gu)].flatMap(([, template, names]) => {
    const own = /<[a-z]+ class="(?<classes>[^"]*)"/u.exec(read(`templates/${template}`))?.[1].split(/\s+/u) ?? [];
    return own.filter((c) => names.includes(`".${c}"`)).map((c) => `${file}: .${c} is all of ${template}`);
  }));
  assert.deepEqual(wrong, []);
});

void test("every button a template names an action for has one", () => {
  // Foundry runs its own tabs, and closes a window
  const known = new Set(["tab", "close"]);
  for (const f of SCRIPTS) {
    walk(parse(f), (node) => {
      if (!ts.isPropertyAssignment(node) || node.name.getText() !== "actions" || !ts.isObjectLiteralExpression(node.initializer)) return;
      for (const p of node.initializer.properties) if (p.name) known.add(p.name.getText().replaceAll(/["']/gu, ""));
    });
  }
  const dead = filesIn("templates", ".hbs").flatMap((f) => [...read(f).matchAll(/data-action="(?<action>\w+)"/gu)].filter((m) => !known.has(m[1])).map((m) => `${f}: ${m[1]}`));
  assert.deepEqual(dead, []);
});

void test("a template reads no value by a helper's bare name, which would call the helper instead", () => {
  const HELPER = /\{\{\{?~?(?<name>and|checked|concat|disabled|each|editor|eq|filePicker|gt|gte|if|ifThen|localize|log|lookup|lt|lte|ne|not|numberFormat|numberInput|object|or|radioBoxes|selectOptions|timeSince|unless|with)~?\}/gu;
  assert.deepEqual(filesIn("templates", ".hbs").flatMap((f) => [...read(f).matchAll(HELPER)].map((m) => `${f}: ${m[0]}, say {{this.${m[1]}}}`)), []);
});

void test("who is in a scene is read from its tokens, never kept in a list on its flag", () => {
  const LIST = /^(?:cast|foes)$/u;
  const keeps = (/** @type {ts.Node} */ node) => {
    // a scene's flag written whole is told by the journal and number every one has
    if (ts.isObjectLiteralExpression(node)) {
      const keys = node.properties.map((p) => p.name?.getText() ?? "");
      return keys.includes("journal") && keys.includes("n") && keys.some((k) => LIST.test(k));
    }
    if (ts.isPropertyAccessExpression(node)) return LIST.test(node.name.text) && /getFlag\([^)]*"adventure"\)$/u.test(bare(node.expression).getText());
    return (ts.isStringLiteralLike(node) || ts.isTemplateTail(node)) && /(?:adventure|^)\.(?:cast|foes)$/u.test(node.text);
  };
  assert.deepEqual(breaches(CODE, keeps), []);
});

void test("nothing is exported that nothing names", () => {
  const all = [...CODE, "module.json"].map(read).join("\n");
  const names = SCRIPTS.flatMap((f) => [...read(f).matchAll(/^export (?:async )?(?:function|const|class) (?<name>\w+)/gmu)].map(({ groups }) => ({ f, name: groups?.name ?? "" })));
  assert.ok(names.length > 1000);
  const said = new Map();
  for (const [word] of all.matchAll(/[\w$]+/gu)) said.set(word, (said.get(word) ?? 0) + 1);
  assert.deepEqual(names.filter(({ name }) => said.get(name) === 1), []);
});

void test("a live test walks a list with each() of tools/e2e/fixtures.mjs, which waits for the list; Playwright's all() does not", () => {
  assert.deepEqual(filesIn("tools/e2e", ".spec.mjs").filter((f) => read(f).includes(".all()")), []);
});

void test("documents a live test makes together are told by a name or an actor, never by their place: Foundry gives them back in any order", () => {
  // one alone has no other place: `const [it] = await …([{ … }])`
  assert.deepEqual(filesIn("tools/e2e", ".mjs").flatMap((f) => [...read(f).matchAll(/const \[(?<names>[^\]=]*,[^\]=]*)\] = await [^;]*?create(?:Embedded)?Documents\([^;]*;/gu)].filter(([said]) => !said.includes(".toSorted(")).map(({ groups }) => `${f}: ${groups?.names}`)), []);
});

void test("a document is made by its class's own create, which a system may add to: GUMSHOE's gives a fight its kind there", () => {
  // createDocuments goes round it. The importer's one keeper and Folder, which no system gives a kind, may.
  const FREE = /^(?:Cls\.implementation|foundry\.documents\.Folder)$/u;
  assert.deepEqual(breaches(SCRIPTS, (node) => ts.isPropertyAccessExpression(node) && node.name.text === "createDocuments" && !FREE.test(bare(node.expression).getText())), []);
});
