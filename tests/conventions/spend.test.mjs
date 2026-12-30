/** A chat card says what went in and what came of it: no spend is posted without what it was for. */
import { test } from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import { at, filesIn, parse, read, walk } from "./source.mjs";

const SCRIPTS = filesIn("scripts", ".mjs");

/**
 * Every call of a function by its name, with the outermost function it is in.
 * @param {string} name
 */
const callsOf = (name) => SCRIPTS.flatMap((file) => {
  /** @type {{where: string, call: ts.CallExpression, within: string}[]} */
  const found = [];
  const source = parse(file);
  for (const part of source.statements) {
    walk(part, (n) => {
      if (!ts.isCallExpression(n)) return;
      const called = ts.isPropertyAccessExpression(n.expression) ? n.expression.name.text : n.expression.getText();
      if (called === name) found.push({ where: at(source, n), call: n, within: part.getText() });
    });
  }
  return found;
});

void test("whatever spends points on the system's card first says what its own card has to show", () => {
  const spends = callsOf("spendAbility");
  assert.ok(spends.length > 0, "the calls were read");
  assert.deepEqual(spends.filter(({ within }) => !within.includes("pendUndo(")).map(({ where }) => where), [], "use spendPoints, or pendUndo before it (scripts/rules/undo.mjs)");
});

void test("points spent on something say on their card what it is", () => {
  const spends = callsOf("spendPoints");
  assert.ok(spends.length > 0, "the calls were read");
  assert.deepEqual(spends.filter(({ call }) => !/\btold:/u.test(call.arguments.slice(2).map((x) => x.getText()).join(" "))).map(({ where }) => where), [], "give it `told: { text }`");
});

void test("the system's name for a roll is hidden only where the band of the card has it", () => {
  const rules = [...read("styles/sheet.css").matchAll(/(?<names>[^{}]*grid-area_(?:headline|image)[^{}]*)\{(?<body>[^{}]*)\}/gu)].filter(({ groups }) => groups?.body.includes("display: none"));
  assert.ok(rules.length > 0, "the rule was read");
  const names = rules.flatMap(({ groups }) => (groups?.names ?? "").replaceAll(/\/\*[\s\S]*?\*\//gu, "").split(",").map((x) => x.trim()));
  assert.deepEqual(names.filter((x) => !x.includes(":has(.flavor-text)")), []);
});
