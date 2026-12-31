import { test } from "node:test";
import assert from "node:assert/strict";
import { isFontLine, KNOWN, partKnown, settingsIn, without } from "../tools/e2e/smoke/known.mjs";

const ID = "abcdefghij012345";
const text = `User Someone lacks permission to update Setting [${ID}]`;
const logged = `player: error: SocketError: ${text}\n    at async Promise.all (index 0)`;
const thrown = `player: pageerror: ${text}\nSocketError: ${text}\n    at async Promise.all (index 0)`;
const press = { action: KNOWN.action, how: "left" };
const keys = { [ID]: KNOWN.setting };

void test("Foundry's own refusal after the player's highlight button is known, logged once and thrown once", () => {
  assert.deepEqual(settingsIn([logged, thrown]), [ID]);
  assert.deepEqual(partKnown(press, [logged, thrown], keys), { said: [], known: [logged, thrown] });
  assert.deepEqual(partKnown(press, [logged, thrown, logged], keys).said, [logged]);
});

void test("anything else still counts: another button, mouse button, seat, setting or word", () => {
  for (const [how, lines, by] of /** @type {[{action: string, how: string}, string[], Record<string, string>][]} */ ([
    [{ ...press, action: "bold" }, [logged], keys],
    [{ ...press, how: "right" }, [logged], keys],
    [press, [logged.replace("player", "gm")], keys],
    [press, [logged], { [ID]: "sots-extras.rules" }],
    [press, [logged], {}],
    [press, [logged.replace("update Setting", "update Actor")], keys],
    [press, [logged.replace("error:", "warning:")], keys],
    [press, ["player: error: something new"], keys],
  ])) assert.deepEqual(partKnown(how, lines, by), { said: lines, known: [] });
  assert.deepEqual(partKnown(press, ["player: warning: new", logged], keys), { said: ["player: warning: new"], known: [logged] });
});

void test("of all that was said, what is known goes as often as it was known", () => {
  assert.deepEqual(without(["a", "b", "a", "c"], ["a"]), ["b", "a", "c"]);
  assert.deepEqual(without(["a"], []), ["a"]);
});

void test("a font line is known for Foundry's four families, with nothing after it", () => {
  const says = (/** @type {string} */ name) => `warning: Font family "${name}" failed to load.`;
  for (const name of ["Amiri", "Bruno Ace", "Modesto Condensed", "Signika"]) assert.equal(isFontLine(says(name)), true);
  for (const line of [says("Example Serif"), says("Amiri").replace("warning", "error"), `${says("Amiri").slice(0, -1)}: Error: gone`, `${says("Amiri")}\nmore`, `${says("Amiri")}\n`, `gm: ${says("Amiri")}`]) assert.equal(isFontLine(line), false);
});
