/** The styles take every value the GM may change from its one home, styles/values.css. Stylelint refuses a colour written anywhere else. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { filesIn, read } from "./source.mjs";

const VALUES = "styles/values.css";
const COLOUR = /--sots-extras-c-([\w-]+)/g;

const values = new Map([...read(VALUES).matchAll(/^ {2}--sots-extras-c-([\w-]+): ([^;]+);/gm)].map(([, name, value]) => [name, value]));
const styles = filesIn("styles", ".css").filter((f) => f !== VALUES);

test("a palette row starts with the same colour in the table and in the styles", () => {
  const rows = [...read("scripts/rules/table-store.mjs").matchAll(/^ {2}\["(\w+)", "(#\w+)"/gm)];
  assert.ok(rows.length > 20, "the colour rows were read");
  assert.deepEqual(rows.filter(([, key, color]) => values.get(key) !== color).map(([, key]) => key), []);
});

test("every colour a style names has a value, and every value but a palette row's is used", () => {
  const named = new Set(styles.flatMap((f) => [...read(f).matchAll(COLOUR)].map((m) => m[1])));
  assert.deepEqual([...named].filter((name) => !values.has(name)), [], "no value");
  const rows = new Set([...read("scripts/rules/table-store.mjs").matchAll(/^ {2}\["(\w+)", "#/gm)].map((m) => m[1]));
  assert.deepEqual([...values.keys()].filter((name) => !rows.has(name) && !named.has(name)), [], "never used");
});

test("a style names a colour without a value of its own beside it", () => {
  assert.deepEqual(styles.filter((f) => /var\(--sots-extras-c-[\w-]+,/.test(read(f))), []);
});
