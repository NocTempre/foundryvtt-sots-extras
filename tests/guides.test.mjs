import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { stepsOf } from "../tools/e2e/guide-steps.mjs";
import { EMPTY, mend } from "../tools/e2e/guides/keep.mjs";

const at = (/** @type {string} */ p) => new URL(`../${p}`, import.meta.url);
const read = (/** @type {string} */ p) => fs.readFileSync(at(p), "utf8");
const GUIDES = fs.readdirSync(at("docs/guides/")).filter((f) => f.endsWith(".md"));
/** What Foundry's own controls say, in the steps that pass through them and the abilities and the book the examples use. */
const CORE = ["Compendium Packs", "Settings", "Game Settings", "Actors", "Items", "Create Item", "Create Actor", "Party", "Name", "Type", "Charm", "Athletics", "Chat Messages", "Activate", "Toggle Controls", "Losing Face"];

/** Whether a control says this: part of what it shows, or the whole of one with names or numbers filled in, its full stop aside. */
const says = (/** @type {string} */ shown, /** @type {string} */ bold) => shown.includes(bold) || (/\{\w+\}/u.test(shown) && /(?:[a-z][^a-z]*){4}/iu.test(shown.replaceAll(/\{\w+\}/gu, "")) && new RegExp(`^${shown.replace(/\.$/u, "").split(/\{\w+\}/u).map((x) => x.replaceAll(/[$()*+.?[\\\]^{|}]/gu, String.raw`\$&`)).join(".+")}$`, "u").test(bold));

/** @returns {string[]} every string in a lang file */
const strings = (/** @type {any} */ v) => (typeof v === "string" ? [v] : Object.values(v).flatMap(strings));
const SAID = fs.readdirSync(at("lang/en/")).flatMap((f) => strings(JSON.parse(read(`lang/en/${f}`)))).concat(CORE);

void test("a step's sentences, its picture and the row a field is in are read", () => {
  const [step, next] = stepsOf("## Do it\n\n1. Press **A** on **B**. Type `x` under **C** on **D**.\n\n   ![](shots/a.png)\n2. Dance.\n").get("do-it") ?? [];
  assert.deepEqual(step.acts, [{ does: "press", what: "A", where: "", on: "B" }, { does: "type", what: "x", where: "C", on: "D" }]);
  assert.deepEqual(step.shots, ["shots/a.png"]);
  assert.deepEqual(next.unread, ["Dance."]);
});

void test("every numbered step in a guide is in a form the walk can do, and a spec walks it", () => {
  const spec = fs.readdirSync(at("tools/e2e/guides/")).filter((f) => f.endsWith(".spec.mjs")).map((f) => read(`tools/e2e/guides/${f}`)).join("\n");
  for (const file of GUIDES) {
    for (const [anchor, steps] of stepsOf(read(`docs/guides/${file}`))) {
      for (const s of steps) assert.deepEqual(s.unread, [], `${file}#${anchor} step ${s.n}`);
      assert.ok(new RegExp(`walkGuide\\(\\w+, "${file.replace(".md", "")}", "${anchor}"`, "u").test(spec), `${file}#${anchor} is walked by no spec`);
    }
  }
});

// A warning, not a failure, until the interface settles (coordinator, 2026-12-22): the walk is what fails.
void test("every label a guide names in bold is one the module or Foundry shows", (t) => {
  assert.ok(SAID.length > CORE.length, "the lang files were read");
  for (const file of GUIDES) {
    for (const [, bold] of read(`docs/guides/${file}`).replaceAll(/\s+/gu, " ").matchAll(/\*\*(?<bold>[^*]+)\*\*/gu)) {
      if (!bold.startsWith("Example ") && SAID.every((s) => !says(s, bold))) {
        t.diagnostic(`docs/guides/${file}: no control says "${bold}"`);
        console.warn(`warning: docs/guides/${file}: no control says "${bold}"; correct the guide`);
      }
    }
  }
});

void test("the next walk puts back what a stopped one left emptied", () => {
  const own = { settings: { ...EMPTY, rules: { tables: { difficulty: [{ n: 4 }] } }, rulesBooks: { a: 1 }, art: { x: "y" }, themeArt: "z" }, docs: { items: [{ id: "i1", name: "Example sword" }], actors: [], scenes: [{ id: "s1", name: "Its own" }] }, characters: { u1: "a9", u2: "" }, scene: "s1" };
  const stopped = { settings: { ...EMPTY }, docs: { items: [...own.docs.items, { id: "i2", name: "Example origin" }, { id: "i4", name: "New clue", folder: "Example quay" }, { id: "i3", name: "Made by a player since" }], actors: [{ id: "a1", name: "Example hero" }], scenes: [{ id: "s1", name: "Its own" }, { id: "g1", name: "Example scene" }, { id: "s2", name: "Example quay" }] }, characters: { u1: "a1", u2: "" }, scene: "g1" };
  const plan = mend(stopped, [{ id: "g1", was: own }, { id: "g2", was: stopped }]);
  assert.deepEqual({ ...stopped.settings, ...plan?.settings }, own.settings);
  assert.deepEqual(plan?.remove, { items: ["i2", "i4"], actors: ["a1"], scenes: ["s2"] });
  assert.deepEqual(plan?.characters, { u1: "a9" });
  assert.deepEqual([plan?.scene, plan?.copies], ["s1", ["g1", "g2"]]);
  assert.equal(mend(own, []), null);
});
