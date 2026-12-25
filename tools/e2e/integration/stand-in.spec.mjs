/**
 * A foe one book names and another prints: blank at first, then filled in on
 * the same foe once the other book is there, but for what the GM wrote. And a
 * book's table to roll on, which a second import leaves as the GM has it.
 * Made-up names and numbers, no book.
 */
import { expect, test } from "./page.mjs";

const BOOK = "test-names";
const OTHER = "test-prints";

test("a foe only named waits blank, and takes its numbers when its book comes in", async ({ gm }) => {
  try {
    const got = await gm.evaluate(async ([book, other]) => {
      const at = (/** @type {string} */ file) => import(new URL(`/modules/sots-extras/scripts/${file}`, location.href).href);
      const { fieldsOf, Keeper } = await at("importer/keep.mjs");
      const { fillStandIns, writeStandIns } = await at("importer/stand-in.mjs");
      const named = [{ key: "one", name: "Named Guard", of: `${other}.a`, page: "SotS p. 24" }, { key: "two", name: "Named Snake", of: `${other}.b`, page: "SotS p. 25" }];
      const [guard, snake] = await writeStandIns({ id: book }, named);
      const again = await writeStandIns({ id: book }, named);
      const early = await fillStandIns(new Keeper());
      const note = String(guard.system.notes);
      // the GM gives one its Armor by hand before the book comes
      await guard.update({ "system.stats.armor": 9 });
      const printed = await /** @type {any} */ (foundry).documents.Actor.create({ name: "Printed Guard", type: "npc", items: [{ name: "Printed Special", type: "sots-extras.ability", system: { kind: "special" } }], flags: { "sots-extras": { import: { id: `${other}.a`, book: other } } } });
      await new Keeper().keep([{ doc: printed, fresh: true, fields: fieldsOf({ "name": "Printed Guard", "system.stats.armor": 2, "system.stats.hitThreshold": 5, "system.resources.health.max": 14, "system.notes": "Printed notes", "flags.sots-extras.foe.refresh": 5 }) }]);
      const keeper = new Keeper();
      const late = await fillStandIns(keeper);
      const { stats, resources, notes } = guard.system;
      return {
        same: again[0] === guard && again[1] === snake,
        early: [early.filled.length, early.blank.length],
        note: note.includes("SotS p. 24"),
        late: [late.filled.map((/** @type {any} */ a) => a.name), late.blank.map((/** @type {any} */ a) => a.name)],
        guard: { name: guard.name, armor: stats.armor, threshold: stats.hitThreshold, health: resources.health.max, notes, refresh: guard.getFlag("sots-extras", "foe").refresh, waits: Boolean(guard.getFlag("sots-extras", "standIn") ?? guard.getFlag("sots-extras", "unfilled")), items: guard.items.filter((/** @type {any} */ i) => i.name === "Printed Special").length },
        kept: keeper.kept.map((/** @type {any} */ k) => [k.yours, k.book]),
      };
    }, /** @type {const} */ ([BOOK, OTHER]));
    expect(got).toEqual({
      same: true,
      early: [0, 2],
      note: true,
      late: [["Named Guard"], ["Named Snake"]],
      guard: { name: "Named Guard", armor: 9, threshold: 5, health: 14, notes: "Printed notes", refresh: 5, waits: false, items: 1 },
      kept: [["9", "2"]],
    });
  } finally {
    await gm.evaluate(async (books) => {
      for (const a of /** @type {any} */ (game).actors.filter((/** @type {any} */ x) => books.includes(x.getFlag("sots-extras", "import")?.book))) await a.delete();
    }, [BOOK, OTHER]);
  }
});

test("a table to roll on is Foundry's own, and a second import leaves what the GM changed", async ({ gm }) => {
  try {
    const got = await gm.evaluate(async (book) => {
      const at = (/** @type {string} */ file) => import(new URL(`/modules/sots-extras/scripts/${file}`, location.href).href);
      const { Keeper } = await at("importer/keep.mjs");
      const { writeTable } = await at("importer/roll-table.mjs");
      const rows = (/** @type {string} */ said) => [{ key: "r1", from: 1, html: `<p>${said} one</p>` }, { key: "r2", from: 2, to: 5, html: `<p>${said} two</p>` }, { key: "r3", from: 6, html: `<p>${said} three</p>` }];
      const table = await writeTable({ id: book }, "t1", { name: "Perils", rows: rows("first") }, new Keeper());
      const drawn = await table.draw({ displayChat: false, roll: await new /** @type {any} */ (foundry).dice.Roll("5").evaluate() });
      // read now: the second import changes the same rows
      const drew = drawn.results.map((/** @type {any} */ r) => r.description);
      const [one, , three] = table.results.contents;
      await one.update({ description: "<p>by hand</p>" });
      await three.delete();
      const keeper = new Keeper();
      const same = await writeTable({ id: book }, "t1", { name: "Perils", rows: rows("second") }, keeper);
      return { formula: table.formula, drew, same: same === table, left: table.results.contents.map((/** @type {any} */ r) => r.description), kept: keeper.kept.length };
    }, BOOK);
    expect(got).toEqual({ formula: "1d6", drew: ["<p>first two</p>"], same: true, left: ["<p>by hand</p>", "<p>second two</p>"], kept: 1 });
  } finally {
    await gm.evaluate(async (book) => {
      for (const x of /** @type {any} */ (game).tables.filter((/** @type {any} */ y) => y.getFlag("sots-extras", "import")?.book === book)) await x.delete();
    }, BOOK);
  }
});
