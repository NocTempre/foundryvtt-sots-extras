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

void test("a hero's Lifestyle is written with its Repute, by life-math.mjs alone", () => {
  const writes = (/** @type {ts.Node} */ node) => {
    if (ts.isPropertyAssignment(node) || ts.isShorthandPropertyAssignment(node)) return /lifestyleLevel["'`]?\]?$/u.test(node.name.getText());
    return ts.isArrayLiteralExpression(node) && /lifestyleLevel["`]$/u.test(node.elements.at(0)?.getText() ?? "");
  };
  const assigns = (/** @type {ts.Node} */ node) => ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken && /lifestyleLevel["'`]?\]?$/u.test(node.left.getText());
  assert.deepEqual(breaches(SCRIPTS.filter((f) => f !== "scripts/sheet/life-math.mjs"), (node) => writes(node) || assigns(node)), [], "use lifeAt");
});

void test("a foe's pools are changed by malus.mjs alone", () => {
  // an import, a reset and a form's change write a foe's whole list
  const makers = ["scripts/rules/malus.mjs", "scripts/rules/foe-forms.mjs", "scripts/dashboard/reset.mjs"];
  const writes = (/** @type {ts.Node} */ node) => {
    if (ts.isTemplateExpression(node) || ts.isStringLiteral(node)) return /foe\.pools["`]$/u.test(node.getText());
    if (!ts.isCallExpression(node) || !node.expression.getText().endsWith(".setFlag")) return false;
    const value = node.arguments.at(2);
    return /^(?:FOE|"foe")$/u.test(node.arguments.at(1)?.getText() ?? "") && value !== undefined && ts.isObjectLiteralExpression(value) && value.properties.some((x) => x.name?.getText() === "pools");
  };
  assert.deepEqual(breaches(SCRIPTS.filter((f) => !makers.includes(f) && !f.startsWith("scripts/importer/")), writes), [], "use spendPool, fillPool, setPool or editPools");
});

void test("a scene's beats and paths are changed by scene-record.mjs alone", () => {
  // an import writes them value by value
  const makers = ["scripts/adventure/scene-record.mjs", "scripts/importer/scene-write.mjs"];
  const writes = (/** @type {ts.Node} */ node) => (ts.isTemplateExpression(node) || ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && /adventure\.(?:sections|ways)["`]$/u.test(node.getText());
  assert.deepEqual(breaches(SCRIPTS.filter((f) => !makers.includes(f)), writes), [], "use editScene or placeClue");
});

void test("an adventure's clues, and the key each goes by, are clue.mjs's to know", () => {
  const scans = (/** @type {ts.Node} */ node) => ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken && node.getText().includes(".type === CLUE") && /system\.book\)? ===/u.test(node.getText());
  const keys = (/** @type {ts.Node} */ node) => ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.BarBarToken && node.left.getText().endsWith("system.key");
  assert.deepEqual(breaches(SCRIPTS.filter((f) => f !== "scripts/adventure/clue.mjs"), (node) => scans(node) || keys(node)), [], "use cluesOf, clueBy or keyOf");
});

void test("nothing puts an effect on an actor while it holds that actor's turn", () => {
  // putOn waits for the turn itself, so the two would wait for each other for good
  const putsOn = (/** @type {ts.Node} */ node, /** @type {string} */ actor) => {
    if (!ts.isCallExpression(node) || node.arguments.at(0)?.getText() !== actor) return false;
    const name = node.expression.getText();
    return ["putOn", "setCover", "setSurprised", "setFree"].includes(name) || (name === "swap" && node.arguments.length > 2);
  };
  const within = (/** @type {ts.Node} */ node, /** @type {string} */ actor) => putsOn(node, actor) || Boolean(ts.forEachChild(node, (x) => within(x, actor) || undefined));
  const waits = (/** @type {ts.Node} */ node) => {
    if (!ts.isCallExpression(node) || node.expression.getText() !== "inTurn") return false;
    const change = node.arguments.at(1);
    return change !== undefined && within(change, node.arguments.at(0)?.getText() ?? "");
  };
  assert.deepEqual(breaches(SCRIPTS, waits), [], "put it on outside the turn");
});
