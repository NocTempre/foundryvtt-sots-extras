/**
 * What the module keeps has one file that reads and writes it: two that write
 * the same record each forget what the other just saved.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import { breaches, filesIn } from "./source.mjs";

const SCRIPTS = filesIn("scripts", ".mjs");

/** Whether a call looks an ability up as someone's track. */
const looksUp = (/** @type {ts.Node} */ node) => {
  if (!ts.isCallExpression(node) || !node.expression.getText().endsWith(".find")) return false;
  const how = node.arguments.at(0)?.getText() ?? "";
  return how.includes("resourceId ===") && /linkToResource|isTrack/u.test(how);
};

void test("what the table found and where it went is read and written by table-record.mjs alone", () => {
  const raw = (/** @type {ts.Node} */ node) => ts.isCallExpression(node) && /settings\)?\??\.(?:get|set)$/u.test(node.expression.getText()) && /^(?:DASHBOARD|"dashboard")$/u.test(node.arguments.at(1)?.getText() ?? "");
  assert.deepEqual(breaches(SCRIPTS.filter((f) => f !== "scripts/dashboard/table-record.mjs"), raw), []);
});

void test("where someone's Health or Morale is kept, and what moves it, is tracks.mjs's to know", () => {
  assert.deepEqual(breaches(SCRIPTS.filter((f) => f !== "scripts/sheet/tracks.mjs"), looksUp), [], "use trackItem or current");
  // an import and a reset write a foe's numbers as it is made
  const makers = ["scripts/importer/foe.mjs", "scripts/dashboard/reset.mjs"];
  const moves = (/** @type {ts.Node} */ node) => (ts.isTemplateExpression(node) || ts.isStringLiteral(node)) && /^["`]system\.resources\.(?:health|morale|\$\{[^}]+\})\.value["`]$/u.test(node.getText());
  assert.deepEqual(breaches(SCRIPTS.filter((f) => f !== "scripts/sheet/tracks.mjs" && !makers.includes(f)), moves), [], "use hurt, heal or setTrack");
});
