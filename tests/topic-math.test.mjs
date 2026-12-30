import assert from "node:assert/strict";
import test from "node:test";
import { topicsOf } from "../scripts/rules/topic-math.mjs";

const name = (/** @type {string} */ id) => id.toUpperCase();
const all = () => true;

void test("rows of one button and page stand together, in the order they were typed", () => {
  const rows = [
    { topic: "Fighting", icon: "hand-fist", page: "Damage", shows: "a" },
    { topic: "Coins", icon: "coins", page: "", shows: "b" },
    { topic: "Fighting", icon: "", page: "Danger", shows: "c" },
    { topic: "Fighting", icon: "", page: "Damage", shows: "d" },
  ];
  const [fighting, coins] = topicsOf(rows, all, name);
  assert.equal(fighting.icon, "hand-fist");
  assert.deepEqual(fighting.pages.map((p) => [p.name, p.shows]), [["Damage", ["a", "d"]], ["Danger", ["c"]]]);
  assert.equal(coins.pages[0].name, "B");
});

void test("a button with nothing this seat may read is left out", () => {
  assert.deepEqual(topicsOf([{ topic: "Danger", icon: "skull", page: "Danger", shows: "a" }], () => false, name), []);
});
