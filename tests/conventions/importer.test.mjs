/** The importer finds everything by its place (docs/REGISTER.md). */
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import ts from "typescript";
import { formatted } from "../../tools/register-format.mjs";
import { breaches, filesIn } from "./source.mjs";

const registers = fs.readdirSync("register", { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".json")).map((f) => f.replaceAll("\\", "/"));

void test("a register has one row or op a line, so two people's changes merge", () => {
  for (const file of registers) {
    const text = fs.readFileSync(`register/${file}`, "utf8");
    assert.ok(text === `${formatted(JSON.parse(text))}\n`, `register/${file}: run npm run register:format`);
  }
});

const code = fs.readdirSync("scripts/importer", { recursive: true, encoding: "utf8" }).filter((f) => f.endsWith(".mjs"));

/**
 * Every text in a part of a register, with its path.
 * @param {unknown} value
 * @param {string} at
 * @returns {[string, string][]}
 */
function textsIn(value, at) {
  if (typeof value === "string") return [[at, value]];
  return value && typeof value === "object" ? Object.entries(value).flatMap(([key, v]) => textsIn(v, `${at}.${key}`)) : [];
}

void test("a register says where, never what is printed there: every text in its entries is a key of ours", () => {
  for (const file of registers) {
    /** @type {{entries?: unknown, layouts?: unknown, articles?: unknown}} */
    const { entries, layouts, articles } = JSON.parse(fs.readFileSync(`register/${file}`, "utf8"));
    const said = textsIn({ entries, layouts, articles }, file).filter(([, text]) => !/^[\w.:-]+$/u.test(text));
    assert.deepEqual(said, [], "a phrase or a pattern: give its place instead (docs/REGISTER.md)");
  }
});

/** A pattern as it stands in code, after what can come before one. */
const PATTERN = /(?<=[(,=&|!?:;{]\s*)\/(?![*/])(?:\\.|\[(?:\\.|[^\]\\\n])*\]|[^/\\\n])+\/[a-z]*/gu;
/** What in a pattern is no word of a book: classes, escapes, sets and the names of its parts. */
const SIGNS = /\(\?<\w+>|\\[pP]\{\w+\}|\\u[\da-fA-F]{4}|\\.|\[(?:\\.|[^\]\\])*\]/gu;
/** Two words or more, looked for in a text or compared with one. */
const PHRASE = /(?:\.(?:startsWith|endsWith|includes|indexOf|lastIndexOf|split|replace|replaceAll|search|match)\(\s*|[=!]==\s*)(?<quote>["'`])[^"'`\n]*\p{L}\s+\p{L}[^"'`\n]*\k<quote>/gu;

void test("the importer reads by place: it looks for no word or phrase, and builds no pattern from data", () => {
  for (const file of code) {
    const source = fs.readFileSync(`scripts/importer/${file}`, "utf8");
    assert.doesNotMatch(source, /\bRegExp\(/u, `scripts/importer/${file}: a pattern built from data`);
    const words = [...source.matchAll(PATTERN)].map(([literal]) => literal).filter((literal) => /\p{L}{3}/u.test(literal.replaceAll(SIGNS, " ")));
    const phrases = [...source.matchAll(PHRASE)].map(([phrase]) => phrase);
    assert.deepEqual([...words, ...phrases], [], `scripts/importer/${file}: give its place instead (docs/REGISTER.md)`);
  }
});

void test("a document just made is told by its key, never by its place: Foundry does not always keep the order asked", () => {
  const byPlace = (/** @type {ts.Node} */ node) => ts.isElementAccessExpression(node) && node.expression.getText() === "made" && !ts.isNumericLiteral(node.argumentExpression);
  assert.deepEqual(breaches(filesIn("scripts/importer", ".mjs"), byPlace), []);
});
