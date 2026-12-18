import test from "node:test";
import assert from "node:assert/strict";
import { leadsByScene } from "../scripts/dashboard/leads.mjs";

const scenes = [
  { n: 1, title: "Part 1", sections: [{ clues: [{ id: "a", text: "A thing.", gm: "secret" }, { id: "b", text: "B thing." }] }] },
  { n: 2, title: "Part 2", sections: [{ clues: [{ id: "c", text: "C thing." }] }] },
];

test("leads are the found clues' player text, by scene, with who found them; GM notes stay out", () => {
  const got = leadsByScene(scenes, { b: { by: "h1" } }, (id) => (id === "h1" ? "Hero" : ""));
  assert.deepEqual(got, [{ n: 1, title: "Part 1", leads: [{ text: "B thing.", by: "Hero" }] }]);
  assert.equal(JSON.stringify(got).includes("secret"), false);
});
