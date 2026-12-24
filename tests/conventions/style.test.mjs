/** The styles take every value the GM may change from its one home, styles/values.css. Stylelint refuses a colour, a space, a corner, a line or a size of lettering written anywhere else. */
import { test } from "node:test";
import assert from "node:assert/strict";
import { SPACES, START, styleVars } from "../../scripts/style/style-math.mjs";
import { filesIn, read } from "./source.mjs";

const VALUES = "styles/values.css";
const values = new Map([...read(VALUES).matchAll(/^ {2}--sots-extras-(?<name>[\w-]+): (?<value>[^;]+);/gmu)].map(({ groups }) => [groups?.name, groups?.value]));
const rows = [...read("scripts/rules/table-store.mjs").matchAll(/^ {2}\["(?<key>\w+)", "(?<color>#\w+)"/gmu)].map(({ groups }) => ({ name: `c-${groups?.key}`, color: groups?.color }));
const styles = filesIn("styles", ".css").filter((f) => f !== VALUES);

void test("a palette row starts with the same colour in the table and in the styles", () => {
  assert.ok(rows.length > 20, "the colour rows were read");
  assert.deepEqual(rows.filter(({ name, color }) => values.get(name) !== color), []);
});

void test("what the Style window sets starts with the same value there and in the styles", () => {
  const cut = (/** @type {string|undefined} */ value) => value?.replaceAll("var(--sots-extras-size-cut)", String(values.get("size-cut")));
  const started = Object.entries(styleVars(START)).map(([name, value]) => [name.replace("--sots-extras-", ""), value]);
  assert.deepEqual(started.filter(([name, value]) => cut(values.get(name)) !== value), []);
  assert.deepEqual([...values.keys()].filter((name) => name?.startsWith("space-")).map((name) => Number(name?.slice(6))).filter((n) => n > 3), [...SPACES]);
});

void test("every shared value a style names is there, and every one but a palette row's is used", () => {
  const named = new Set([...styles, VALUES].flatMap((f) => [...read(f).matchAll(/var\(--sots-extras-(?<name>(?:c|space|corner|text|size|shape)-[\w-]+)/gu)].map(({ groups }) => groups?.name)));
  assert.deepEqual([...named].filter((name) => !values.has(name)), [], "no value");
  const ofRows = new Set(rows.map(({ name }) => name));
  assert.deepEqual([...values.keys()].filter((name) => !ofRows.has(String(name)) && !named.has(name)), [], "never used");
});

void test("a style names a colour without a value of its own beside it", () => {
  assert.deepEqual(styles.filter((f) => /var\(--sots-extras-c-[\w-]+,/u.test(read(f))), []);
});

void test("only styles/frame.css styles a window's frame, and no window overrides how Foundry makes it", () => {
  const frame = /\.sots-extras(?![\w-])[^{},]*\.window-|--sots-extras-(?:banner|on-banner|subject|subject-title):/u;
  assert.deepEqual(styles.filter((f) => f !== "styles/frame.css" && frame.test(read(f))), [], "take what a window looks like to the frame");
  assert.deepEqual(filesIn("scripts", ".mjs").filter((f) => /\b_renderFrame\(|header-control/u.test(read(f))), [], "a switch goes on the title bar through _getFrameButtons");
});
