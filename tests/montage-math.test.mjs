import assert from "node:assert/strict";
import { test } from "node:test";
import { montagesFrom } from "../scripts/importer/montage-list.mjs";
import { montagePick, montageTurns, partsFrom, roundsFrom, startCustom } from "../scripts/adventure/montage-math.mjs";

const parts = (/** @type {string[]} */ ...who) => partsFrom(who.map((w, i) => ({ label: `Part ${i}`, who: w })));

void test("turns go round the table, on from the last to speak, and one part may stay with its teller", () => {
  const three = parts("playerOrGm", "playerOrGm", "nextPlayer");
  assert.deepEqual(montageTurns(["a", "b", "c", "d"], [], three), ["a", "b", "c"]);
  assert.deepEqual(montageTurns(["a", "b", "c", "d"], [{ who: ["a", "b", "c"] }], three), ["d", "a", "b"]);
  assert.deepEqual(montageTurns(["a", "b"], [{ who: ["a", "b", ""] }], three), ["a", "b", "a"]);
  assert.deepEqual(montageTurns([], [], three), ["", "", ""]);
  // the GM's part uses up nobody's turn
  assert.deepEqual(montageTurns(["a", "b", "c", "d"], [{ who: ["a", "", "b"] }], three), ["c", "d", "a"]);
  const each = parts("nextPlayer", "samePlayer");
  assert.deepEqual(montageTurns(["a", "b", "c"], [], each), ["a", "a"]);
  assert.deepEqual(montageTurns(["a", "b", "c"], [{ who: ["a", "a"] }], each), ["b", "b"]);
  // the first part has nobody before it to stay with
  assert.deepEqual(montageTurns(["a", "b"], [], parts("samePlayer", "samePlayer")), ["a", "a"]);
});

void test("a round keeps its own parts, and the teller of a part that stays is the one before", () => {
  const [round, ...others] = roundsFrom([{ parts: parts("nextPlayer", "samePlayer"), who: ["b", "a"], said: ["Mud."] }, { who: ["a"], said: ["Old."] }]);
  assert.deepEqual([round.who, round.said, others], [["b", "b"], ["Mud.", ""], []]);
});

void test("Custom starts from the parts of the kind before it, and only then", () => {
  const kind = (/** @type {string} */ key) => (key === "k1" ? parts("nextPlayer") : undefined);
  const turned = (/** @type {any} */ was, now = { montage: "custom" }) => {
    startCustom(now, was, kind);
    return /** @type {any} */ (now).montageParts?.length;
  };
  assert.deepEqual([turned({ montage: "k1" }), turned({ montage: "" }), turned({ montage: "custom" }), turned({ montage: "gone" }), turned({ montage: "k1" }, { montage: "k1" })], [1, undefined, undefined, undefined, undefined]);
  assert.deepEqual([montagePick(true), montagePick("false"), montagePick("k1"), montagePick(undefined)], ["", "", "k1", ""]);
});

void test("a book's kind has its parts as the page says them, and is left out where one is not found", () => {
  const rows = [{ key: "montage1", page: 3, parts: [{ label: "mud", asks: "what is in the way", who: "nextPlayer" }] }, { key: "montage2", page: 3, parts: [{ label: "", asks: "x", who: "nextPlayer" }] }];
  assert.deepEqual(montagesFrom(/** @type {any} */ (rows), (op) => op, () => ({ name: "Made up", page: "M p. 1" })), {
    rows: [{ key: "montage1", name: "Made up", page: "M p. 1", parts: [{ label: "Mud", asks: "What is in the way", who: "nextPlayer" }] }], misses: ["montage2"],
  });
});

// "@antagonist.montage.15"
void test("parts written by hand are there again when Custom is picked again", () => {
  const now = { montage: "custom" };
  startCustom(now, { montage: "k1", montageParts: parts("nextPlayer", "nextPlayer") }, () => parts("nextPlayer"));
  assert.equal("montageParts" in now, false);
});

// "@antagonist.montage.13"
void test("a round is one of the beat it was told in, or of the scene", () => {
  const rounds = roundsFrom([{ parts: parts("nextPlayer") }, { beat: "b1", parts: parts("nextPlayer") }, { beat: "b2", parts: parts("nextPlayer") }]);
  assert.deepEqual(rounds.map((r) => r.beat), ["", "b1", "b2"]);
});
