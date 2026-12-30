/**
 * What was deleted by hand and comes in again with its book is the same to
 * every link: the same ids, and a hero's copy of a clue is that clue's again,
 * one made before the ids were steady too. Made-up values, no book.
 */
import { expect, test } from "./page.mjs";

const NAME = "sots-extras repair";
const BOOK = "made-up-repair";

test("clues, scenes, the title scene, tables and maps come back as the same ones", async ({ gm }) => {
  try {
    const got = await gm.evaluate(async ([name, book]) => {
      const at = (/** @type {string} */ file) => import(new URL(`/modules/sots-extras/scripts/${file}`, location.href).href);
      const [{ Keeper }, { writeScenes }, { writeTitle }, { writeTable }, { writeMap }, { copiesOf }] = await Promise.all(["importer/keep.mjs", "importer/scene-write.mjs", "importer/title.mjs", "importer/roll-table.mjs", "importer/map-scene.mjs", "adventure/copies.mjs"].map(at));
      const g = /** @type {any} */ (game);
      const d = /** @type {any} */ (foundry).documents;
      const clue = { id: "k1", name: `${name} clue`, text: "Made up.", abilities: [], allegiances: [], general: false, core: true, together: false };
      const typed = [{ n: 1, from: 1, page: "", title: `${name} scene`, sections: [{ id: "a", title: "A", clues: [clue] }], readaloud: [], outs: [], ins: [], kind: "" }];
      const journal = await d.JournalEntry.create({ name });
      const hero = await d.Actor.create({ name, type: "pc" });
      const bring = async () => {
        const keeper = new Keeper();
        await writeScenes({ id: book, label: name }, journal, typed, new Set(), keeper);
        const title = await writeTitle(journal, { id: book, label: name }, { title: `${name} title`, questions: [], cover: "" }, keeper);
        const table = await writeTable({ id: book }, "table", { name: `${name} table`, rows: [{ key: "one", from: 1, html: "One" }] }, keeper);
        const map = await writeMap({ id: `${book}.map`, book, name: `${name} map`, src: "", width: 100, height: 100 }, journal, [], keeper);
        const item = g.items.find((/** @type {any} */ i) => i.system.book === book);
        const scene = g.scenes.find((/** @type {any} */ s) => s.getFlag("sots-extras", "adventure")?.book === book && s.getFlag("sots-extras", "adventure").n === 1);
        return { docs: [item, scene, title, table, map], kept: keeper.kept.length };
      };
      const first = await bring();
      const [item] = first.docs;
      const ids = first.docs.map((x) => x.id);
      const results = first.docs[3].results.size;
      // one copy names the clue as it is, the other one as a world from before had it
      const copies = await hero.createEmbeddedDocuments("Item", [item.uuid, "Item.aaaaaaaaaaaaaaaa"].map((sourceClue) => ({ ...item.toObject(), _id: null, folder: null, flags: { "sots-extras": { sourceClue } } })));
      const held = copiesOf(item).length;
      for (const doc of first.docs) await doc.delete();
      const second = await bring();
      const again = copiesOf(second.docs[0]).map((/** @type {any} */ c) => c.id).sort();
      return { same: second.docs.map((x) => x.id).every((id, i) => id === ids[i]), distinct: new Set(ids).size, results, held, again: again.join() === copies.map((/** @type {any} */ c) => c.id).sort().join(), kept: [first.kept, second.kept] };
    }, /** @type {const} */ ([NAME, BOOK]));
    expect(got).toEqual({ same: true, distinct: 5, results: 1, held: 2, again: true, kept: [0, 0] });
  } finally {
    await gm.evaluate(async ([name, book]) => {
      const g = /** @type {any} */ (game);
      for (const doc of [...g.scenes, ...g.items, ...g.tables, ...g.journal, ...g.actors].filter((x) => x.name.startsWith(name) || x.system?.book === book)) await doc.delete();
      for (const f of g.folders.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "book") === book).reverse()) await f.delete();
    }, /** @type {const} */ ([NAME, BOOK]));
  }
});
