/** The importer finds everything by its place (docs/REGISTER.md). */
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { formatted } from "../../tools/register-format.mjs";

const registers = fs.readdirSync("register").filter((f) => f.endsWith(".json"));

void test("a register has one row or op a line, so two people's changes merge", () => {
  for (const file of registers) {
    const text = fs.readFileSync(`register/${file}`, "utf8");
    assert.ok(text === `${formatted(JSON.parse(text))}\n`, `register/${file}: run npm run register:format`);
  }
});
