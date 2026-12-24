import { test } from "node:test";
import assert from "node:assert/strict";
import { weaponAt } from "../scripts/importer/weapon-list.mjs";

void test("a weapon's row reads each column at its place; one thrown reaches a band as a tag", () => {
  const op = (/** @type {any} */ key) => /** @type {any} */ ({ op: "text", key });
  const row = { key: "arm1", page: 1, fields: { name: op("Long stick (for\nwashing)"), size: op("Large"), modifier: op(-1) }, ranges: [op(1), op(2), op(null)], tags: [op("Wet 1"), op("Odd")], thrown: op(2) };
  assert.deepEqual(weaponAt(row, (o) => o.key), { name: "Long stick (for washing)", size: "Large", ranges: [1, 2], price: "", modifier: -1, tags: ["Wet 1", "Odd", "Thrown 2"] });
});
