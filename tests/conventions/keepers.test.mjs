/**
 * What the module keeps has one file that reads and writes it: two that write
 * the same record each forget what the other just saved.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import { breaches, filesIn } from "./source.mjs";

const SCRIPTS = filesIn("scripts", ".mjs");

void test("what the table found and where it went is read and written by table-record.mjs alone", () => {
  const raw = (/** @type {ts.Node} */ node) => ts.isCallExpression(node) && /settings\)?\??\.(?:get|set)$/u.test(node.expression.getText()) && /^(?:DASHBOARD|"dashboard")$/u.test(node.arguments.at(1)?.getText() ?? "");
  assert.deepEqual(breaches(SCRIPTS.filter((f) => f !== "scripts/dashboard/table-record.mjs"), raw), []);
});
