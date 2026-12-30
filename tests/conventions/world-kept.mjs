/**
 * The names a world keeps the module's things under, read from the code: its
 * settings, its flags on documents, the sheets a document may name, the rules
 * values, and each table's columns.
 */
import ts from "typescript";
import path from "node:path";
import { RULES } from "../../scripts/rules/schema.mjs";
import { TABLES } from "../../scripts/rules/table-store.mjs";
import { bare, filesIn, parse, walk } from "./source.mjs";

const SCRIPTS = filesIn("scripts", ".mjs");

/**
 * What an expression stands for where it is a text, or a constant of one, here or in the file it comes from.
 * @param {string} file
 * @param {ts.Expression|undefined} node
 * @returns {string|null}
 */
function textOf(file, node) {
  if (!node) return null;
  const on = bare(node);
  if (ts.isStringLiteralLike(on)) return on.text;
  if (!ts.isIdentifier(on)) return null;
  for (const s of parse(file).statements) {
    if (ts.isVariableStatement(s)) {
      const found = s.declarationList.declarations.find((d) => ts.isIdentifier(d.name) && d.name.text === on.text);
      if (found) return textOf(file, found.initializer);
    }
    if (ts.isImportDeclaration(s) && ts.isStringLiteral(s.moduleSpecifier) && s.importClause?.namedBindings && ts.isNamedImports(s.importClause.namedBindings)) {
      const found = s.importClause.namedBindings.elements.find((e) => e.name.text === on.text);
      if (found) return textOf(path.posix.join(path.posix.dirname(file), s.moduleSpecifier.text), ts.factory.createIdentifier((found.propertyName ?? found.name).text));
    }
  }
  return null;
}

const sorted = (/** @type {Iterable<string>} */ names) => [...new Set(names)].sort((x, y) => (x < y ? -1 : Number(x > y)));
const ours = (/** @type {string} */ file, /** @type {ts.Expression|undefined} */ node) => textOf(file, node) === "sots-extras";

/** Every call of a method, with the file it is in. */
const callsOf = (/** @type {RegExp} */ method) => {
  /** @type {{file: string, args: ts.NodeArray<ts.Expression>}[]} */
  const calls = [];
  for (const file of SCRIPTS) {
    walk(parse(file), (node) => {
      if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression) && method.test(node.expression.name.text)) calls.push({ file, args: node.arguments });
    });
  }
  return calls;
};

/** The flags code names in a path, or writes as data. */
function flagsWritten() {
  /** @type {string[]} */
  const names = [];
  for (const file of SCRIPTS) {
    walk(parse(file), (node) => {
      // `flags.${MODULE_ID}.name` and what follows
      if (ts.isTemplateExpression(node)) {
        node.templateSpans.forEach((span, i) => {
          const before = i ? node.templateSpans[i - 1].literal.text : node.head.text;
          if (!/(?:^|\.)flags\.$/u.test(before) || !ours(file, span.expression)) return;
          const said = /^\.(?<name>\w+)/u.exec(span.literal.text)?.groups?.name;
          const next = span.literal.text === "." ? textOf(file, node.templateSpans.at(i + 1)?.expression) : null;
          if (said ?? next) names.push(String(said ?? next));
        });
      }
      // flags: { [MODULE_ID]: { name: … } }
      if (ts.isPropertyAssignment(node) && ts.isComputedPropertyName(node.name) && ours(file, node.name.expression)) {
        const held = bare(node.initializer);
        if (ts.isObjectLiteralExpression(held)) {
          for (const p of held.properties) {
            if (!p.name) continue;
            const name = ts.isComputedPropertyName(p.name) ? textOf(file, p.name.expression) : p.name.getText().replaceAll(/["']/gu, "");
            if (name) names.push(name);
          }
        }
      }
    });
  }
  return names;
}

/** The optional rules, a setting each, as their list has them. */
function optionKeys() {
  /** @type {string[]} */
  const keys = [];
  walk(parse("scripts/rules/option-on.mjs"), (node) => {
    if (ts.isPropertyAssignment(node) && node.name.getText() === "options" && ts.isArrayLiteralExpression(node.initializer)) keys.push(...node.initializer.elements.filter(ts.isStringLiteral).map((e) => e.text));
  });
  return keys;
}

/** @returns {Record<string, any>} what a world keeps, by kind */
export function worldKept() {
  const settings = callsOf(/^register$/u).filter(({ file, args }) => ours(file, args[0])).map(({ file, args }) => textOf(file, args[1])).filter((x) => x !== null);
  const flags = callsOf(/^(?:get|set|unset)Flag$/u).filter(({ file, args }) => ours(file, args[0])).map(({ file, args }) => textOf(file, args[1])?.split(".")[0]).filter((x) => x !== undefined);
  const sheets = callsOf(/^registerSheet$/u).filter(({ file, args }) => ours(file, args[1])).map(({ args }) => args[2].getText());
  return {
    settings: sorted([...settings, ...optionKeys()]),
    flags: sorted([...flags, ...flagsWritten()]),
    sheets: sorted(sheets),
    rules: sorted(RULES.map((r) => r.key)),
    tables: Object.fromEntries(sorted(Object.keys(TABLES)).map((id) => [id, [...TABLES[id].columns, ...Object.entries(TABLES[id].items ?? {}).flatMap(([column, items]) => items.map((x) => `${column}.${x}`))]])),
  };
}
