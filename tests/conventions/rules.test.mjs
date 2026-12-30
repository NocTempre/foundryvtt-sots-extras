/** The rules docs/TABLES.md and docs/IP.md set for the game's values. */
import { test } from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import { RULES } from "../../scripts/rules/schema.mjs";
import { columnsOf } from "../../scripts/rules/table-schema.mjs";
import { docIdOf, isDoc } from "../../scripts/rules/table-docs.mjs";
import { TABLES } from "../../scripts/rules/table-store.mjs";
import { columnProblems } from "./columns.mjs";
import { bare, breaches, filesIn, LANG, parse, read, walk } from "./source.mjs";

const SCRIPTS = filesIn("scripts", ".mjs");
const TABLE_FILES = filesIn("scripts/rules/tables", ".mjs");
const KEYS = new Set(RULES.map((r) => r.key));
const WORDS = LANG["SOTS-EXTRAS"].Rules;
/** A page of a book, an online article, or the blank sheet; the module's own colours have none. */
const PAGE = /^(?:(?:LF|SotS) p\. \d+|blank sheet|online article)$/u;

/** @returns {boolean} whether an expression is written out: no names, no sums */
const literal = (/** @type {ts.Expression} */ node) => {
  const on = bare(node);
  if (ts.isObjectLiteralExpression(on)) return on.properties.every((p) => ts.isPropertyAssignment(p) && literal(p.initializer));
  if (ts.isArrayLiteralExpression(on)) return on.elements.every(literal);
  return ts.isStringLiteral(on) || ts.isNumericLiteral(on) || on.kind === ts.SyntaxKind.TrueKeyword || on.kind === ts.SyntaxKind.FalseKeyword;
};

void test("a table's file, named after it, is its declaration, written out, and holds no rows", () => {
  assert.deepEqual(Object.entries(TABLES).map(([id, spec]) => [id, spec.id]).sort((x, y) => (x < y ? -1 : Number(x > y))), TABLE_FILES.map((f) => f.replaceAll(/^.*\/|\.mjs$/gu, "")).map((id) => [id, id]).sort((x, y) => (x < y ? -1 : Number(x > y))));
  for (const file of TABLE_FILES) {
    const { statements } = parse(file);
    const [only] = statements;
    assert.ok(statements.length === 1 && ts.isExportAssignment(only) && literal(only.expression), `${file} is more than one literal`);
  }
  const known = ["id", "page", "columns", "choices", "items", "keyed", "fixed", "none", "reference", "styled"];
  assert.deepEqual(Object.values(TABLES).flatMap((spec) => Object.keys(spec).filter((k) => !known.includes(k)).map((k) => `${spec.id}.${k}`)), []);
});

void test("each table kept as a Rollable Table has an id of its own that Foundry takes", () => {
  const ids = Object.values(TABLES).filter(isDoc).map((spec) => docIdOf(spec.id));
  assert.deepEqual(ids.filter((id) => !/^[a-zA-Z0-9]{16}$/u.test(id)), []);
  assert.equal(new Set(ids).size, ids.length, "two tables share an id");
});

void test("the rules setting, which holds only some of the tables, is read, written and watched by its two owners alone", () => {
  const owners = ["scripts/rules/table-store.mjs", "scripts/rules/rules.mjs"];
  const reaches = (/** @type {ts.Node} */ node) => {
    if (ts.isIdentifier(node)) return ["RULES_SETTING", "storedRules"].includes(node.text);
    if (ts.isTemplateTail(node)) return node.text === ".rules";
    if (ts.isStringLiteralLike(node)) return node.text === "sots-extras.rules";
    // the window's button in the settings goes by the same name
    if (!ts.isCallExpression(node) || node.expression.getText().endsWith(".registerMenu")) return false;
    const [, key] = node.arguments;
    return Boolean(key) && ts.isStringLiteralLike(key) && key.text === "rules";
  };
  assert.deepEqual(breaches(SCRIPTS.filter((f) => !owners.includes(f)), reaches), [], "use getTable, setTable, setRules, needs or onRules");
});

void test("the schema says what each value is and where it is printed, never the value", () => {
  assert.equal(KEYS.size, RULES.length, "a key is declared twice");
  assert.deepEqual(RULES.flatMap((r) => Object.keys(r).filter((k) => !["key", "group", "page", "text", "row"].includes(k)).map((k) => `${r.key}.${k}`)), []);
  assert.deepEqual(RULES.filter((r) => !PAGE.test(r.page)).map((r) => r.key), []);
  assert.deepEqual(Object.values(TABLES).filter((s) => !["palette", "ownValues", "style", "webTools", "referenceTopics"].includes(s.id) && !PAGE.test(s.page ?? "")).map((s) => s.id), []);
});

void test("the GM's form has words for every value, table, column and choice", () => {
  /** @type {string[]} */
  const missing = [];
  const has = (/** @type {string} */ key) => {
    const said = key.split(".").reduce((o, k) => o?.[k], WORDS);
    if (typeof said !== "string" || !said) missing.push(key);
  };
  for (const { key, group } of RULES) {
    has(`Value.${key}`);
    has(`Group.${group}`);
  }
  for (const spec of Object.values(TABLES)) {
    const columns = columnsOf(spec);
    assert.deepEqual(columnProblems(columns), [], spec.id);
    assert.deepEqual(spec.styled?.filter((key) => !columns.some((c) => c.key === key)) ?? [], [], spec.id);
    has(`Table.${spec.id}.Title`);
    for (let r = 0; r < (spec.fixed ?? 0); r++) has(`Table.${spec.id}.Row${r}`);
    // what the Style window edits has its words there
    for (const c of columns.filter(({ key }) => !spec.styled?.includes(key))) {
      if (c.type === "list") for (const key of ["Title", ...(c.items ?? []).map((i) => i.key)]) has(`Table.${spec.id}.${c.key}.${key}`);
      else has(`Table.${spec.id}.${c.key}`);
      for (const choice of c.choices ?? []) has(`Choice.${choice}`);
    }
  }
  assert.deepEqual([...new Set(missing)], []);
});

void test("every effect the module's rules put on has a name", () => {
  /** @type {string[]} */
  const keys = [];
  walk(parse("scripts/rules/effects.mjs"), (node) => {
    if (!ts.isVariableDeclaration(node) || node.name.getText() !== "STATES" || !node.initializer || !ts.isArrayLiteralExpression(node.initializer)) return;
    for (const row of node.initializer.elements) if (ts.isArrayLiteralExpression(row) && row.elements.length && ts.isStringLiteral(row.elements[0])) keys.push(row.elements[0].text);
  });
  assert.ok(keys.length, "the list of effects was not found");
  const names = LANG["SOTS-EXTRAS"].Effects;
  assert.deepEqual(keys.filter((k) => typeof names[k] !== "string" || !names[k]), []);
});

void test("a value the GM can type is one something reads", () => {
  /** @type {Set<string>} */
  const named = new Set();
  /** @type {Set<string>} */
  const endings = new Set();
  for (const file of SCRIPTS.filter((f) => f !== "scripts/rules/schema.mjs")) {
    walk(parse(file), (node) => {
      if (ts.isIdentifier(node) || ts.isStringLiteralLike(node)) named.add(node.text);
      // `${track}Test` reads both tracks' keys
      if (ts.isTemplateExpression(node) && !node.head.text && node.templateSpans.length === 1) endings.add(node.templateSpans[0].literal.text);
    });
  }
  const read = (/** @type {string} */ key) => named.has(key) || ["health", "morale"].some((track) => key.startsWith(track) && endings.has(key.slice(track.length)));
  assert.deepEqual([...KEYS].filter((k) => !read(k)), []);
});

void test("an automation asks only for values the schema has", () => {
  /** @type {string[]} */
  const unknown = [];
  for (const file of SCRIPTS) {
    walk(parse(file), (node) => {
      if (!ts.isCallExpression(node) || node.expression.getText() !== "needs" || !node.arguments.length) return;
      const asked = bare(node.arguments[0]);
      if (ts.isArrayLiteralExpression(asked)) for (const e of asked.elements) if (ts.isStringLiteralLike(e) && !KEYS.has(e.text)) unknown.push(`${file}: ${e.text}`);
    });
  }
  assert.deepEqual(unknown, []);
});

void test("a rules value left blank is off, never a number of the module's own", () => {
  const stands = (/** @type {ts.Node} */ node) => {
    if (!ts.isBinaryExpression(node) || ![ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken].includes(node.operatorToken.kind)) return false;
    const right = bare(node.right);
    const key = /\.(?<key>\w+)\)*$/u.exec(node.left.getText())?.[1] ?? "";
    return KEYS.has(key) && ts.isNumericLiteral(right) && right.text !== "0";
  };
  assert.deepEqual(breaches(SCRIPTS, stands), []);
});

void test("a rules value is worked with other values, never with a number written in the code", () => {
  const { PlusToken, MinusToken, AsteriskToken, SlashToken } = ts.SyntaxKind;
  const key = (/** @type {ts.Expression} */ node) => /\.(?<key>\w+)\)*$/u.exec(node.getText())?.[1] ?? "";
  // how many points buy one, turned over, is no value
  const over = (/** @type {ts.BinaryExpression} */ node) => node.operatorToken.kind === SlashToken && bare(node.left).getText() === "1";
  const mixed = (/** @type {ts.Node} */ node) => ts.isBinaryExpression(node) && !over(node) && [PlusToken, MinusToken, AsteriskToken, SlashToken].includes(/** @type {any} */ (node.operatorToken.kind))
    && [[node.left, node.right], [node.right, node.left]].some(([a, b]) => KEYS.has(key(a)) && ts.isNumericLiteral(bare(b)) && bare(b).getText() !== "0");
  assert.deepEqual(breaches(SCRIPTS, mixed), []);
});

void test("no picture ships", () => {
  const shipped = ["scripts", "styles", "templates", "lang", "fonts", "register"].flatMap((d) => filesIn(d));
  assert.deepEqual(shipped.filter((f) => /\.(?:webp|png|jpe?g|gif|avif|svg|bmp|pdf)$/iu.test(f)), []);
  assert.deepEqual(filesIn("styles", ".css").filter((f) => /url\(\s*["']?data:/iu.test(read(f))), []);
});

void test("every page of a book is written where it can be a link: with the book's short name, out of tooltips and buttons", () => {
  /** @type {[string, string][]} */
  const says = [];
  const gather = (/** @type {any} */ tree, /** @type {string} */ at) => {
    for (const [k, v] of Object.entries(tree)) {
      if (typeof v === "string") says.push([`${at}${k}`, v]);
      else gather(v, `${at}${k}.`);
    }
  };
  gather(LANG, "");
  const pages = says.filter(([, v]) => /\bpp?\.\s?[\d{]/u.test(v));
  assert.deepEqual(pages.filter(([, v]) => /(?<!\b(?:LF|SotS) )\bpp?\.\s?\d/u.test(v)).map(([k]) => k), [], "pages without a book the importer knows");
  /** @type {string[]} */
  const hidden = [];
  for (const file of [...filesIn("templates", ".hbs"), ...SCRIPTS]) {
    const text = read(file);
    const inside = [...text.matchAll(/(?:data-tooltip(?:-html|-text)?|aria-label|title|placeholder)="(?:[^"{$]|\{\{.*?\}\}|\$\{.*?\}|\{|\$)*"|<button\b.*?<\/button>|<option\b.*?<\/option>/gsu)].map((m) => m[0]).join("\n");
    if (/\bpp?\.\s?\d/u.test(inside)) hidden.push(`${file}: a page typed in`);
    for (const [key] of pages) {
      const last = key.split(".").pop() ?? "";
      if (inside.includes(`${key}'`) || inside.includes(`${key}"`) || (file.endsWith(".mjs") && new RegExp(String.raw`t\("(?:[\w.]+\.)?${last}"`, "u").test(inside))) hidden.push(`${file}: ${key}`);
    }
  }
  assert.deepEqual(hidden, [], "pages in a tooltip, a button or a choice, where no link can stand");
});
