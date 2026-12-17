import { test } from "node:test";
import assert from "node:assert/strict";
import { abilityNotesOf } from "../scripts/importer/ability-notes.mjs";

const known = (/** @type {string} */ name) => ["Juggling", "Whistling"].includes(name);

test("an item naming an ability starts its note; the items after it belong to it", () => {
  assert.deepEqual(abilityNotesOf(["Juggling : you keep three things aloft", "Party trick: keep four aloft for a scene", "Whistling : loud"], known), [
    { name: "Juggling", text: "you keep three things aloft", more: [{ label: "Party trick", text: "keep four aloft for a scene" }] },
    { name: "Whistling", text: "loud", more: [] },
  ]);
});

test("items before the first ability, and abilities with no text, are left out", () => {
  assert.deepEqual(abilityNotesOf(["Party trick: nobody's", "Whistling :"], known), []);
});
