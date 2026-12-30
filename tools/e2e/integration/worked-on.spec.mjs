/**
 * What tells the GM's own work from what an import left: the mark an import
 * puts on each document. A field a later version adds is no work, a mark of
 * version 2026.12.23 still counts, and an edit always shows. Made-up
 * documents of a book that is not there.
 */
import { expect, test } from "./page.mjs";

const NAME = "sots-extras marked";
const BOOK = "made-up-book";

test("an import's mark outlives new fields and an update, and an edit shows", async ({ gm }) => {
  try {
    const got = await gm.evaluate(async ([name, book]) => {
      const at = (/** @type {string} */ file) => import(new URL(`/modules/sots-extras/scripts/importer/${file}`, location.href).href);
      const { markOf, stampBook, workedOn } = await at("take-out.mjs");
      const { wholeOf } = await at("take-out-math.mjs");
      const { hash } = await at("../hash.mjs");
      const F = /** @type {any} */ (foundry);
      const flags = { "sots-extras": { import: { id: `${book}.one`, book } } };
      const clue = await F.documents.Item.create({ name, type: "sots-extras.clue", system: { text: "Made-up words.", book, key: "one" }, flags });
      const foe = await F.documents.Actor.create({ name, type: "npc", flags, items: [{ name: `${name} special`, type: "sots-extras.ability", system: { kind: "special", cost: 2 } }] });
      const origin = await F.documents.Item.create({ name, type: "sots-extras.origin", system: { kind: "profession", note: "Made-up words." }, flags });
      const mark = (/** @type {any} */ d) => d.getFlag("sots-extras", "whole");
      const worked = async () => [...(await workedOn(book))].sort();
      await stampBook(book, new Set());
      const fresh = await worked();

      // the same documents without a field each has, as an earlier version would have kept them
      const without = (/** @type {any} */ from, /** @type {string[]} */ keys) => Object.fromEntries(Object.entries(from).filter(([k]) => !keys.includes(k)));
      const before = (/** @type {any} */ doc, /** @type {any} */ source) => ({ constructor: doc.constructor, type: doc.type, toObject: () => source });
      const clueNow = clue.toObject();
      const foeNow = foe.toObject();
      const outlives = [
        markOf(before(clue, { ...clueNow, system: without(clueNow.system, ["costs", "place"]) })) === mark(clue),
        markOf(before(foe, { ...foeNow, items: foeNow.items.map((/** @type {any} */ i) => ({ ...i, system: without(i.system, ["together", "uses"]) })) })) === mark(foe),
      ];

      // as 2026.12.23 marked them: every field there was, and none that came since
      const old = (/** @type {any} */ doc, /** @type {string[]} */ since) => hash(wholeOf({ ...doc.toObject(), system: without(doc.toObject().system, since) }));
      await clue.setFlag("sots-extras", "whole", old(clue, ["adrift", "costs", "meant", "place", "showFound"]));
      await origin.setFlag("sots-extras", "whole", old(origin, ["pieces", "social", "stands"]));
      await foe.setFlag("sots-extras", "whole", hash(wholeOf(foe.toObject())));
      const updated = await worked();
      await stampBook(book, new Set());
      const anew = mark(clue) === markOf(clue) && mark(foe) === markOf(foe) && mark(origin) === markOf(origin);

      await clue.update({ "system.place": "somewhere" });
      await foe.items.contents[0].update({ "system.cost": 0 });
      await origin.update({ "system.social": ["somebody"] });
      const edited = await worked();
      return { fresh, outlives, updated, anew, edited, both: [clue.uuid, foe.uuid, origin.uuid].sort() };
    }, /** @type {const} */ ([NAME, BOOK]));
    expect(got).toEqual({ fresh: [], outlives: [true, true], updated: [], anew: true, edited: got.both, both: got.both });
  } finally {
    await gm.evaluate(async (name) => {
      const g = /** @type {any} */ (game);
      for (const d of [...g.actors, ...g.items].filter((x) => x.name === name)) await d.delete();
    }, NAME);
  }
});
