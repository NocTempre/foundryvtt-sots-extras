import assert from "node:assert/strict";
import { test } from "node:test";
import { columnsOf, fits, rowOf, namedRows } from "../scripts/rules/table-schema.mjs";
import { columnProblems } from "./conventions/columns.mjs";

const GROUPS = {
  id: "groups",
  columns: ["key:string", "kind:choice", "abilities:list"],
  choices: { kind: ["investigative", "general"] },
  items: { abilities: ["key:string", "talent:string"] },
};

void test("columnsOf: specs become columns; choices and item columns attach by key", () => {
  const [key, kind, abilities] = columnsOf(GROUPS);
  assert.deepEqual(key, { key: "key", type: "string" });
  assert.deepEqual(kind, { key: "kind", type: "choice", choices: ["investigative", "general"] });
  assert.deepEqual(abilities.items, [{ key: "key", type: "string" }, { key: "talent", type: "string" }]);
});

void test("columnProblems: a sound set has none; bad keys, types, choices and nesting are named", () => {
  assert.deepEqual(columnProblems(columnsOf(GROUPS)), []);
  assert.deepEqual(columnProblems(columnsOf({ id: "x", columns: ["a.b:string", "c:string", "c:string", "d:words", "e:choice", "f:list"] })), ["key", "dupe", "type", "choices", "items"]);
  assert.deepEqual(columnProblems([{ key: "l", type: "list", items: [{ key: "m", type: "list" }] }]), ["items"]);
});

void test("fits: blank always fits; each type checks its own; a list checks every entry", () => {
  const [key, kind, abilities] = columnsOf(GROUPS);
  assert.ok(fits(key, "") && fits(kind, null) && fits(abilities, undefined));
  assert.ok(fits(kind, "general") && !fits(kind, "other"));
  assert.ok(fits({ key: "n", type: "integer" }, 3) && !fits({ key: "n", type: "integer" }, 2.5));
  assert.ok(fits(abilities, [{ key: "a", talent: "t" }, { key: "b" }]));
  assert.ok(!fits(abilities, [{ key: "a", extra: 1 }]) && !fits(abilities, [{ key: 2 }]) && !fits(abilities, "a"));
});

void test("rowOf: every column present, what does not fit blank, stray keys dropped, list entries made whole", () => {
  const columns = columnsOf(GROUPS);
  assert.deepEqual(rowOf(columns, { key: "k", kind: "nope", stray: 1, abilities: [{ key: "a", extra: 1 }, "junk"] }), {
    key: "k",
    kind: null,
    abilities: [{ key: "a", talent: null }],
  });
  assert.deepEqual(rowOf(columns, null), { key: null, kind: null, abilities: [] });
});

void test("a row without a key is named by its place, and never as another row is", () => {
  const rows = /** @type {Record<string, unknown>[]} */ ([{ key: "burns2", name: "a" }, { key: null, name: "b" }, { key: "own", name: "c" }, { name: "d" }]);
  assert.deepEqual(namedRows("burns", rows).map((r) => r.key), ["burns2", "burns3", "own", "burns4"]);
  assert.deepEqual(namedRows("burns", rows.filter((r) => !r.key)).map((r) => r.key), ["burns1", "burns2"]);
});
