import { test } from "node:test";
import assert from "node:assert/strict";
import { allegianceKey } from "../scripts/importer/allegiance.mjs";

void test("names match whatever their case, article, plural or apostrophe", () => {
  assert.equal(allegianceKey("The Hidden Cabal"), allegianceKey("Hidden Cabals"));
  assert.equal(allegianceKey("Rogues\u{2019} Guilds"), allegianceKey("rogues' guild"));
  assert.notEqual(allegianceKey("Lamp Wardens"), allegianceKey("Ferrymen"));
});
