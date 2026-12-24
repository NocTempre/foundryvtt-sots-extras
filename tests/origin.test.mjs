import assert from "node:assert/strict";
import { test } from "node:test";
import { checksOf, draftOf, fits, holds, offersOf, startedFrom, systemOf, toggled } from "../scripts/sheet/origin-math.mjs";

const system = { kind: "ancestry", abilities: ["Item.own", "a", "b", "c"], stands: ["ours", "eyes"], forbidden: [], attacks: [], factions: [], social: [], pieces: [{ is: "spend", text: "Hum", cost: 1, abilities: [], from: "" }], armor: 1, lifestyle: 0, note: "", ref: "" };
const draft = draftOf("One", system, (link) => !link.includes("."), () => "Lore");

void test("an origin comes back from the designer as it went in", () => {
  assert.deepEqual(draft.own, { link: "Item.own", name: "Lore", stands: "ours" });
  assert.deepEqual(systemOf(draft), { ...system, stands: ["ours", "eyes", "", ""] });
});

void test("one begun from an example keeps its name, makes its own ability and says where its pieces come from", () => {
  const got = startedFrom({ ...draft, name: "Two" }, draft, "Item.one");
  assert.deepEqual([got.name, got.own?.link, got.own?.stands, got.pieces[0].from], ["Two", "", "ours", "Item.one"]);
});

void test("the checks count abilities and the groups they are printed in, and say nothing before the rules are in", () => {
  const groups = /** @type {Record<string, string>} */ ({ a: "X", b: "X", c: "Y" });
  const state = (/** @type {any} */ rules, d = draft) => checksOf(d, rules, (link) => groups[link] ?? "").find((c) => ["Printed", "Four"].includes(c.key))?.state;
  assert.deepEqual([state({ abilities: 4, least: 2 }), state({ abilities: 4, least: 3 }), state({}), state({ abilities: 3 }, { ...draft, kind: "profession" })], ["ok", "bad", "open", "ok"]);
});

void test("a piece joins and leaves, and a swap takes the place of the ability it gives up", () => {
  const [hum] = offersOf({ uuid: "Item.two", system });
  const bare = { ...draft, pieces: [] };
  assert.deepEqual(toggled(bare, hum).pieces, [{ is: "spend", text: "Hum", cost: 1, abilities: [], from: "Item.two" }]);
  assert.deepEqual(toggled(draft, hum).pieces, []);
  const swap = { is: /** @type {const} */ ("swap"), text: "Or d", cost: 0, abilities: ["b", "d"], from: "" };
  const after = toggled(draft, swap);
  assert.deepEqual([after.grants.map((g) => g.link), holds(after, swap), toggled(after, swap).grants.map((g) => g.link), fits(after, { ...swap, abilities: ["z", "d"] })], [["a", "d", "c"], true, ["a", "b", "c"], false]);
});
