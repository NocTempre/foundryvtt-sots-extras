/**
 * The antagonist's cases (docs/DEVELOPMENT.md), one file for each piece of
 * work: every case has an answer, and a real flaw has the test that failed on
 * it before the fix.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ROOT, filesIn, read } from "./source.mjs";

/**
 * @typedef {object} Case
 * @property {number} n its number, from 1 up with none left out
 * @property {string} kind "breaks", or "misread" for a window someone takes wrongly
 * @property {string} case what goes wrong, in one sentence
 * @property {string} state holds, flaw or declined
 * @property {string} [tried] holds: the test that shows it, or what was done by hand and seen
 * @property {string} [test] flaw: the file of its test
 * @property {string} [failed] flaw: what that test said before the fix
 * @property {string} [reason] declined: why it is no flaw, such as a ruling of the user's
 */

const DIR = "tests/antagonist";
/** What each answer must say. */
const SAYS = /** @type {Record<string, ("tried"|"test"|"failed"|"reason")[]|undefined>} */ ({ holds: ["tried"], flaw: ["test", "failed"], declined: ["reason"] });

/**
 * @param {string} topic
 * @param {Case[]} cases
 * @param {(file: string) => string} textOf a test file's text, empty where there is none
 * @returns {string[]} what is wrong
 */
function faults(topic, cases, textOf) {
  if (!cases.length) return [`${topic}: no case`];
  return cases.flatMap((c, i) => {
    const at = `${topic}.${c.n}`;
    const says = SAYS[c.state];
    const tag = `"@antagonist.${at}"`;
    return [
      c.n === i + 1 ? "" : `${at}: number ${i + 1} is missing or out of place`,
      ["breaks", "misread"].includes(c.kind) && c.case ? "" : `${at}: no kind, or no case`,
      says ? "" : `${at}: no answer (${Object.keys(SAYS).join(", ")})`,
      ...(says ?? []).map((field) => (c[field]?.trim() ? "" : `${at}: ${c.state}, and no "${field}"`)),
      c.state === "flaw" && c.test && !textOf(c.test).includes(tag) ? `${at}: no test in ${c.test} is tagged ${tag}` : "",
    ].filter(Boolean);
  });
}

void test("every case of the antagonist is answered, and every flaw has its test", () => {
  const files = fs.existsSync(path.join(ROOT, DIR)) ? filesIn(DIR, ".json") : [];
  const textOf = (/** @type {string} */ file) => (fs.existsSync(path.join(ROOT, file)) ? read(file) : "");
  assert.deepEqual(files.flatMap((f) => faults(path.basename(f, ".json"), JSON.parse(read(f)), textOf)), []);
});

void test("a case without an answer, a flaw without its test and a dropped case are each found", () => {
  const row = { kind: "breaks", case: "x" };
  const tagged = () => 'test("x", { tag: ["@antagonist.a.1"] }';
  assert.deepEqual(faults("a", [{ ...row, n: 1, state: "flaw", test: "t", failed: "said" }, { ...row, n: 2, state: "holds", tried: "t" }], tagged), []);
  assert.equal(faults("a", [{ ...row, n: 1, state: "" }], tagged).length, 1);
  assert.equal(faults("a", [{ ...row, n: 1, state: "flaw", test: "t", failed: "" }], tagged).length, 1);
  assert.equal(faults("a", [{ ...row, n: 1, state: "flaw", test: "t", failed: "said" }], () => "").length, 1);
  assert.equal(faults("a", [{ ...row, n: 2, state: "declined", reason: "ruled" }], tagged).length, 1);
});
