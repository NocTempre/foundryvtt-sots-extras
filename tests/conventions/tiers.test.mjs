/**
 * What loads with the module, and what waits until it is asked for: nothing
 * that waits may be reached from module.mjs by plain imports, or every seat
 * loads it at the start again.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import ts from "typescript";
import { breaches, filesIn, parse, walk } from "./source.mjs";

const SCRIPTS = filesIn("scripts", ".mjs");

/** Each way in to what waits, by the file that alone may load it. */
const WAITS = { "scripts/importer/importer.mjs": "scripts/importer/open.mjs", "scripts/dashboard/reset.mjs": "scripts/dashboard/screen-rail.mjs" };

/** The importer's one way in; what stands ready with it from the start is imported.mjs and under-way.mjs. */
const WAY_IN = "scripts/importer/open.mjs";
const AWAKE = [WAY_IN, "scripts/importer/under-way.mjs"];

/** @type {Map<string, string[]>} the scripts each one imports as it loads */
const imports = new Map(SCRIPTS.map((file) => [file, parse(file).statements.flatMap((s) => ((ts.isImportDeclaration(s) || ts.isExportDeclaration(s)) && s.moduleSpecifier && ts.isStringLiteral(s.moduleSpecifier) ? [path.posix.join(path.posix.dirname(file), s.moduleSpecifier.text)] : [])).filter((f) => SCRIPTS.includes(f))]));

/** The scripts one asks for later. */
function askedBy(/** @type {string} */ file) {
  /** @type {string[]} */
  const by = [];
  walk(parse(file), (node) => {
    const asked = ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword ? node.arguments.at(0) : undefined;
    if (asked && ts.isStringLiteral(asked)) by.push(path.posix.join(path.posix.dirname(file), asked.text));
  });
  return by;
}

/** The scripts one imports, as it loads or later. */
const reached = (/** @type {string} */ file) => [...(imports.get(file) ?? []), ...askedBy(file)];

/** What loads along with a script. */
function loadedWith(/** @type {string} */ file) {
  const seen = new Set([file]);
  for (const f of seen) for (const next of imports.get(f) ?? []) seen.add(next);
  return seen;
}

const START = loadedWith("scripts/module.mjs");

void test("what waits is not loaded at the start, and only its own way in loads it", () => {
  for (const [file, way] of Object.entries(WAITS)) {
    assert.ok(SCRIPTS.includes(file) && START.has(way));
    assert.ok(!START.has(file), `${file} loads with the module: ${[...START].filter((f) => imports.get(f)?.includes(file)).join(", ")} imports it`);
    assert.deepEqual(SCRIPTS.filter((f) => askedBy(f).includes(file)), [way]);
  }
});

void test("the importer sleeps until it is opened, and nothing outside it reaches in but by its one way", () => {
  const inside = (/** @type {string} */ f) => f.startsWith("scripts/importer/");
  assert.deepEqual([...START].filter(inside).toSorted(), AWAKE.toSorted(), "what rules, sheets and scenes need too belongs outside scripts/importer/");
  const outside = SCRIPTS.filter((f) => !inside(f));
  assert.deepEqual(outside.flatMap((f) => reached(f).filter((to) => inside(to) && to !== WAY_IN).map((to) => `${f} imports ${to}`)), []);
});

void test("what waits registers nothing for the start, which is over when it loads", () => {
  const late = SCRIPTS.filter((f) => !START.has(f));
  assert.ok(late.length > 0);
  assert.deepEqual(breaches(late, (node) => ts.isCallExpression(node) && node.expression.getText() === "Hooks.once" && /^"(?:init|i18nInit|setup|ready)"$/u.test(node.arguments.at(0)?.getText() ?? "")), []);
});

void test("no script imports another that comes back to it, as it loads or later", () => {
  const all = new Map(SCRIPTS.map((file) => [file, new Set(reached(file))]));
  // whatever imports nothing that is left is in no loop
  for (let gone = true; gone;) {
    gone = false;
    for (const [file, next] of all) if ([...next].every((f) => !all.has(f))) gone = all.delete(file);
  }
  assert.deepEqual([...all.keys()], [], "these stand in a loop, or import one: move what both need into a file below them, or have the lower one call a hook");
});

void test("what a chat card keeps is read and written by card-store.mjs alone", () => {
  const raw = (/** @type {ts.Node} */ node) =>
    (ts.isCallExpression(node) && /\.(?:get|set|unset)Flag$/u.test(node.expression.getText()) && node.arguments.at(1)?.getText() === '"card"')
    || (ts.isTemplateExpression(node) && /^`flags\.\$\{MODULE_ID\}\.card\b/u.test(node.getText()));
  assert.deepEqual(breaches(SCRIPTS.filter((f) => f !== "scripts/sheet/card-store.mjs"), raw), []);
});
