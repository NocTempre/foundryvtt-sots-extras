import { test } from "node:test";
import assert from "node:assert/strict";
import { specialList } from "../scripts/importer/special-list.mjs";
import { foeOf, oneNameEach } from "../scripts/importer/foes.mjs";

/** @type {(x: number, y: number, str: string) => import("../scripts/importer/register.mjs").Run} */
const run = (x, y, str) => ({ x, y, str, h: 10, w: str.length * 5 });
/** @type {import("../scripts/importer/special-list.mjs").ListPages} */
const at = { pages: [1, 2], heading: "Name", left: -20, cost: 50, text: 110, right: 500, bottom: 700, gap: 20, does: [{ stat: "thresholds", lasts: "round", says: "up by (\\d+)" }, { stat: "half", lasts: "round", says: "halves all" }, { stat: "chase", says: "quicker by (\\d+)" }, { stat: "stealth", lasts: "removed", says: "low note" }], uses: [{ most: 1, back: "fight", says: "once a fight" }], or: "\\bor (\\d+)\\b" };

test("a list of specials over two pages: rows by their descriptions, names and costs centred on them, columns moving with the heading", () => {
  const pages = {
    1: [
      run(100, 50, "Name"), run(82, 30, "Not the table"),
      // a name and a cost taller than their description
      run(82, 80, "Glow-"), run(82, 93, "worm"), run(152, 73, "2 for im-"), run(152, 86, "pressing"), run(152, 99, "one, or 5"), run(213, 86, "Lights a room once a fight."),
      run(82, 132, "Hum"), run(152, 132, "0"), run(213, 125, "A low note, heard by"), run(213, 138, "everyone."), run(40, 132, "Side tab"),
      run(100, 720, "12"),
    ],
    2: [run(120, 50, "Name"), run(102, 80, "Sulk"), run(172, 80, "All of it"), run(233, 80, "Is up by 2, halves all, quicker by 4.")],
  };
  assert.deepEqual(specialList(pages, at), [
    { page: 1, name: "Glow-worm", cost: 2, note: "2 for impressing one, or 5", text: "Lights a room once a fight.", does: [], uses: { most: 1, back: "fight" }, orCost: 5, asks: false },
    { page: 1, name: "Hum", cost: 0, note: "", text: "A low note, heard by everyone.", does: [{ stat: "stealth", n: null, lasts: "removed", of: "" }], uses: null, orCost: null, asks: false },
    { page: 2, name: "Sulk", cost: 0, note: "All of it", text: "Is up by 2, halves all, quicker by 4.", does: [{ stat: "thresholds", n: 2, lasts: "round", of: "" }, { stat: "half", n: null, lasts: "round", of: "" }, { stat: "chase", n: 4, lasts: "", of: "" }], uses: null, orCost: null, asks: true },
  ]);
});

test("the book's list has the last word on a special's name", () => {
  const foe = (/** @type {string} */ line) => foeOf({ page: 1, name: "A foe", tagline: "", boxes: [], lines: [["Special Abilities", line]] });
  const named = (/** @type {string[]} */ listed) => oneNameEach([foe("Glowing"), foe("Glowing"), foe("Glow")], listed).map((f) => f.specials[0].name);
  assert.deepEqual(named([]), ["Glowing", "Glowing", "Glowing"]);
  assert.deepEqual(named(["Glow"]), ["Glow", "Glow", "Glow"]);
});
