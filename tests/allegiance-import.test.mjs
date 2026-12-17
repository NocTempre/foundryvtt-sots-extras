import { test } from "node:test";
import assert from "node:assert/strict";
import { allegianceKey, allegiancesOf } from "../scripts/importer/allegiance.mjs";

test("a list item becomes a named Allegiance with its description", () => {
  assert.deepEqual(
    allegiancesOf(["Alpha Folk: they do things.", "Beta House, keepers of the gate: they guard it.", "Gamma Band (and friends): they travel.", "no colon here"]),
    [
      { name: "Alpha Folk", text: "they do things." },
      { name: "Beta House", text: "keepers of the gate: they guard it." },
      { name: "Gamma Band", text: "(and friends): they travel." },
    ],
  );
});

test("names match whatever their case, article, plural or apostrophe", () => {
  assert.equal(allegianceKey("The Hidden Cabal"), allegianceKey("Hidden Cabals"));
  assert.equal(allegianceKey("Rogues\u2019 Guilds"), allegianceKey("rogues' guild"));
  assert.notEqual(allegianceKey("Lamp Wardens"), allegianceKey("Ferrymen"));
});
