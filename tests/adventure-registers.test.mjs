/**
 * What the registers of Losing Face and of the core book's adventure read,
 * on made-up words that stand where the books' do.
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { runOp } from "../scripts/importer/register.mjs";

/** @typedef {import("../scripts/importer/register.mjs").Run} Run */

const entriesOf = (/** @type {string} */ book) => JSON.parse(fs.readFileSync(new URL(`../register/${book}.json`, import.meta.url), "utf8")).entries;
const foeOf = (/** @type {string} */ book, /** @type {string} */ key) => entriesOf(book).foes1.rows.find((/** @type {any} */ r) => r.key === key);
/** A line whose words are their own places in it, but for some. */
const line = (/** @type {number} */ x, /** @type {number} */ y, /** @type {number} */ n, /** @type {Record<number, string>} */ but) => ({ x, y, w: 100, h: 10, str: Array.from({ length: n }, (_, i) => but[i] ?? `w${i}`).join(" ") });

void test("both books' adventures say what they give at the end, and what is one for all", { tags: ["@antagonist.adv-lf-core.3", "@antagonist.adv-lf-core.4", "@antagonist.adv-lf-core.17"] }, () => {
  const kinds = (/** @type {string} */ book) => (entriesOf(book).adventure1.rewards?.rows ?? []).map((/** @type {any} */ r) => `${r.kind}${r.one ? " one" : ""}`);
  assert.deepEqual(kinds("lf"), ["wealth", "favor", "grudge", "enemy", "favor one"]);
  assert.deepEqual(kinds("core"), ["wealth", "wealth one", "wealth one", "wealth", "wealth", "grudge", "wealth", "favor", "grudge"]);
  // each has to have happened first
  for (const book of ["lf", "core"]) for (const row of entriesOf(book).adventure1.rewards.rows) assert.ok(row.when, `${book}: ${row.kind}`);
});

void test("the lead in the list of the scene's bargain is a clue", { tags: ["@antagonist.adv-lf-core.1"] }, () => {
  const row = entriesOf("lf").adventure1.rows.find((/** @type {any} */ r) => r.is === "clue" && r.under === "beat24");
  const own = "Plum Brandy or Old Maps say that he means it.";
  assert.equal(row?.nth, 3);
  assert.deepEqual(row.finders.map((/** @type {any} */ op) => runOp(op, [], undefined, own)), ["Plum Brandy", "Old Maps"]);
  assert.equal(runOp(row.text, [], undefined, own), "he means it.");
});

void test("a guard's Health Threshold behind his shield is read beside the other", { tags: ["@antagonist.adv-lf-core.8"] }, () => {
  const { alt } = foeOf("lf", "foe6");
  const runs = /** @type {Run[]} */ ([line(72, 220.5, 9, { 5: "2", 7: "9", 8: "(lid" })]);
  assert.deepEqual([runOp(alt.hitThreshold.n, runs), runOp(alt.hitThreshold.when, runs)], [9, "lid"]);
  // and with it the bonus his attack has meanwhile
  assert.equal(runOp(alt.hitThreshold.bonus, /** @type {Run[]} */ ([line(72, 285.5, 9, { 3: "+2", 5: "-4" })])), -4);
});

void test("a monster printed for so much Health a hero is read by the hero", { tags: ["@antagonist.adv-lf-core.10"] }, () => {
  const { fields } = foeOf("core", "foe94");
  const runs = /** @type {Run[]} */ ([
    line(328, 218.6, 11, { 7: "99" }), line(328, 231.2, 7, { 3: "11" }),
    line(328, 256.4, 9, { 7: "5", 8: "(1" }), line(328, 269, 7, { 3: "77" }), line(328, 281.6, 7, { 3: "7" }),
  ]);
  assert.deepEqual(["health", "healthPerHero", "morale", "moralePerHero"].map((k) => runOp(fields[k], runs)), [11, true, 7, true]);
});

void test("the persuader's own special goes by what the book calls it", { tags: ["@antagonist.adv-lf-core.11"] }, () => {
  const [special] = foeOf("core", "foe89").specials;
  assert.equal(runOp(special.name, [line(310, 396.4, 8, { 6: "Hum", 7: "power," })]), "Hum");
});
