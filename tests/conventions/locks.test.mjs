/** A control that can't be changed now is locked by scripts/locks.mjs, with its reason beside it and the GM's way to change it by hand. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { filesIn, read } from "./source.mjs";

const HOME = "scripts/locks.mjs";
/** A field in markup, with the braces of a template or of a script inside its tag. */
const FIELD = /<(?:input|select|textarea|option|optgroup|fieldset)\b(?:\{\{[^}]*\}\}|\$\{(?:[^{}]|\{[^{}]*\})*\}|[^<>])*>/gu;
/** What turns a field off that is no lock: the pen, or a seat that may only look. */
const PEN = /edit(?:able|ing)|\.gm\b|canNote|\bheld\b/iu;
/** The names a script gives a button, which is pressed and holds no answer. */
const BUTTON = /(?:button|^\(?(?:b|el|ok|on|pen|end|back|more|main|undo))\)?\.disabled$/iu;

/** Fields turned off that need no lock, each with why. One that is gone from its file is struck off here. */
const PLAIN = [
  ["templates/foe-top.hbs", "{{disabled none}}", "the foe is without the track, by the tick box beside it"],
  ["templates/hero-tracks.hbs", "{{#if missing}}disabled", "the hero has no such ability to write to"],
  ["templates/importer-look.hbs", "{{#if busy}}disabled", "an import is running"],
  ["templates/official-read-ask.hbs", "{{#if busy}}disabled", "a file is being read"],
  ["templates/official-save-sheets.hbs", "{{#if busy}}disabled", "a file is being written"],
  ["templates/pursuit-rules.hbs", "{{#if join.locked}}disabled", "the Chase board's own, until it takes the lock"],
  ["scripts/rules/grants.mjs", "all ? \"disabled\" : \"\"", "All is ticked beside it, and unticking that frees it"],
  ["scripts/rules/grants.mjs", "box.disabled = field.checked", "All is ticked beside it, and unticking that frees it"],
  ["scripts/rules/ask-test.mjs", "box.disabled = !item", "says no ranks beside it: there is no ability to test"],
  ["scripts/sheet/how.mjs", "(select).disabled = true", "the system's own card, once it is rolled"],
  ["scripts/sheet/lock.mjs", "el.disabled = locked", "the sheet's pen"],
  ["scripts/style/journal-look.mjs", "name.disabled = wears", "the journal's pen"],
  ["scripts/rules/rules.mjs", "f.disabled = true", "a seat that may only look"],
];

/** The fields a file turns off by itself, as they stand in it. */
function offIn(/** @type {string} */ file, text = read(file)) {
  const marked = [...text.matchAll(FIELD)].map((m) => m[0]).filter((tag) => /[\s{}"]disabled\b/u.test(tag.replaceAll("=== \"disabled\"", "")) && !tag.includes("aria-disabled") && !PEN.test(tag));
  const set = [...text.matchAll(/[\w.()]+\.disabled\s*=(?!=)[^;\n]*/gu)].map((m) => m[0]).filter((line) => !BUTTON.test(line.split(/\s*=/u, 1)[0]));
  return [...marked, ...set];
}

const plain = (/** @type {string} */ file, /** @type {string} */ what) => PLAIN.some(([at, words]) => at === file && what.includes(words));

void test("a field is turned off by the lock alone, which gives the reason and the GM's way past it", () => {
  const files = [...filesIn("templates", ".hbs"), ...filesIn("scripts", ".mjs")].filter((f) => f !== HOME);
  assert.deepEqual(files.flatMap((file) => offIn(file).filter((what) => !plain(file, what)).map((what) => `${file}: ${what.replaceAll(/\s+/gu, " ").slice(0, 160)}`)), []);
  assert.deepEqual(PLAIN.filter(([file, words]) => !read(file).includes(words)).map(([file, words]) => `${file} no longer has ${words}`), []);
});

void test("a field that is greyed without the lock is found, and the lock and a button are not", () => {
  assert.equal(offIn("x", "<select name=\"a\" {{#if taken}}disabled{{/if}}>").length, 1);
  assert.equal(offIn("x", `<option value="\${id}" \${left < 1 ? "disabled" : ""}>`).length, 1);
  assert.equal(offIn("x", "box.disabled = far;").length, 1);
  assert.equal(offIn("x", "{{#sotsLock why}}<select name=\"a\">{{/sotsLock}} <button {{#if busy}}disabled{{/if}}> button.disabled = true;").length, 0);
});
