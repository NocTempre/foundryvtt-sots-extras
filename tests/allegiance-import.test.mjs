import { test } from "node:test";
import assert from "node:assert/strict";
import { withFactions } from "../scripts/importer/allegiance.mjs";
import { allegianceKey } from "../scripts/sheet/allegiance-key.mjs";

void test("names match whatever their case, article, plural or apostrophe", () => {
  assert.equal(allegianceKey("The Hidden Cabal"), allegianceKey("Hidden Cabals"));
  assert.equal(allegianceKey("Rogues\u{2019} Guilds"), allegianceKey("rogues' guild"));
  assert.notEqual(allegianceKey("Lamp Wardens"), allegianceKey("Ferrymen"));
});

void test("a book that comes in again doubles no faction of the GM's list, and mends the ones that went with it", () => {
  const from = "Compendium.world.made.";
  const own = [{ name: "Night Cooks" }, { name: "Lamp Warden", uuid: `${from}old`, land: "Far shore" }, { name: "Salt Choir", uuid: `${from}salt` }, { name: "Ferrymen", uuid: "Compendium.world.other.ferry" }];
  const made = [{ name: "The Lamp Wardens", uuid: `${from}lamp` }, { name: "Salt Choir", uuid: `${from}salt` }, { name: "Ferrymen", uuid: `${from}ferry` }];
  assert.deepEqual(withFactions(own, made, from), [own[0], { ...own[1], uuid: `${from}lamp` }, own[2], own[3], made[2]]);
});
