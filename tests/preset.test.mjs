import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { otherGamePacks, PRESET, PRESET_ID, PRESET_VERSION, presetAction } from "../scripts/gumshoe/preset.mjs";

void test("a world that never had the preset gets it, whatever it uses now", () => {
  assert.equal(presetAction(0, "pathOfCthulhuPreset"), "apply");
});

void test("a world that chose another preset after ours is left alone, even when ours is newer", () => {
  assert.equal(presetAction(PRESET_VERSION - 1 || 1, "niceBlackAgentsPreset"), "leave");
});

void test("a world still on ours gets a newer version, and not the same one twice", () => {
  assert.equal(presetAction(PRESET_VERSION, PRESET_ID), "leave");
  assert.equal(presetAction(PRESET_VERSION + 1, PRESET_ID), "leave");
  assert.equal(presetAction(3, PRESET_ID), "apply");
});

void test("a world at a released version only gets the equipment categories", () => {
  assert.equal(presetAction(4, PRESET_ID), "categories");
  assert.equal(presetAction(5, PRESET_ID), "categories");
  assert.equal(presetAction(6, PRESET_ID), "categories");
});

void test("a changed preset has a new version, or worlds that exist never get the change", () => {
  const print = createHash("sha256").update(JSON.stringify(PRESET)).digest("hex").slice(0, 12);
  assert.deepEqual([PRESET_VERSION, print], [7, "6b41847a6313"], "raise PRESET_VERSION in scripts/gumshoe/preset.mjs, then write the new pair here");
});

void test("other games' packs are the system's own, minus the generic ones", () => {
  const ids = ["investigator.srdAbilities", "investigator.pathOfCthulhuAbilities", "investigator.srdWeapons", "investigator.fallOfDeltaGreenWeapons", "world.mine", "sots-extras.x"];
  assert.deepEqual(otherGamePacks(ids), ["investigator.pathOfCthulhuAbilities", "investigator.fallOfDeltaGreenWeapons"]);
});
