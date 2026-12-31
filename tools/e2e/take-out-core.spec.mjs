/**
 * The core book taken out again: a world that held Losing Face alone, then
 * both books, holds what it held before, document for document and rules value
 * for rules value (the user's own PDFs, SOTS_PDF_LF and SOTS_PDF_CORE; skipped
 * without them). It runs only in a world without the books, and leaves none.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { haveBook } from "./books.mjs";
import { cleanup, cluesTelling, importBook, pdf } from "./lf.mjs";

/** @typedef {import("@playwright/test").Page} Page */
const core = process.env.SOTS_PDF_CORE;
const SHOTS = "aia-tmp/shots/take-out-core";

/** Every document in the world and its compendia, by uuid, and what the imports set. */
const held = (/** @type {Page} */ gm) =>
  gm.evaluate(async () => {
    const g = /** @type {any} */ (game);
    const { TABLES, getTable } = await import(new URL("/modules/sots-extras/scripts/rules/table-store.mjs", location.href).href);
    const flat = (/** @type {any} */ v) => /** @type {any} */ (foundry).utils.flattenObject(v);
    const plain = (/** @type {any} */ doc) => JSON.stringify(doc.toObject(), (key, v) => (key === "_stats" ? undefined : v));
    const own = [g.actors, g.items, g.journal, g.scenes, g.combats, g.tables, g.macros, g.playlists, g.cards, g.folders].flatMap((c) => c.contents);
    const packs = g.packs.filter((/** @type {any} */ p) => p.metadata.packageType === "world");
    const stored = (await Promise.all(packs.map((/** @type {any} */ p) => p.getDocuments()))).flat();
    const docs = [...own, ...stored].map((d) => [d.uuid, { kind: `${d.pack ? "compendium " : ""}${d.documentName}${d.type ? ` ${d.type}` : ""}`, name: d.name, data: plain(d) }]);
    return {
      docs: /** @type {Record<string, {kind: string, name: string, data: string}>} */ (Object.fromEntries(docs)),
      packs: packs.map((/** @type {any} */ p) => String(p.collection)).sort(),
      rules: flat(g.settings.get("sots-extras", "rules")),
      books: Object.keys(g.settings.get("sots-extras", "rulesBooks")).sort((x, y) => (x < y ? -1 : Number(x > y))),
      // the shelf, and what was typed over a reading
      shelf: Object.keys(g.settings.get("sots-extras", "books")).sort((x, y) => (x < y ? -1 : Number(x > y))),
      readings: JSON.stringify(g.settings.get("sots-extras", "readings")),
      // what the automations read: each table as the module gives it
      tables: Object.fromEntries(Object.keys(TABLES).map((id) => [id, JSON.stringify(getTable(id))])),
    };
  });

/** @typedef {Awaited<ReturnType<typeof held>>} Held */

/** How many documents of each kind one has that the other has not. */
function added(/** @type {Held} */ before, /** @type {Held} */ after) {
  const n = /** @type {Record<string, number>} */ ({});
  for (const [id, d] of Object.entries(after.docs)) if (!(id in before.docs)) n[d.kind] = (n[d.kind] ?? 0) + 1;
  return n;
}

test("the core book taken out leaves the world as Losing Face alone had it", async ({ gm, steps }) => {
  test.skip(!pdf || !core, "SOTS_PDF_LF and SOTS_PDF_CORE name the user's own PDFs");
  test.skip(await gm.evaluate(() => /** @type {any} */ (game).journal.some((/** @type {any} */ j) => j.getFlag("sots-extras", "import"))), "the world holds a book: this takes them out");
  test.setTimeout(1_800_000);
  fs.mkdirSync(SHOTS, { recursive: true });
  try {
    // a special left by an older run still names a core book long gone, and would be put right on the way
    for (const book of ["core", "lf"]) await cleanup(gm, book);
    await haveBook(gm);
    const alone = await held(gm);
    await importBook(gm, { id: "core", label: "Swords of the Serpentine", file: core });
    const both = await held(gm);
    expect(await cluesTelling(gm), "clues that tell players what is the GM's").toEqual([]);
    const brought = added(alone, both);
    fs.writeFileSync(`${SHOTS}/brought.json`, JSON.stringify(brought, null, 2));

    steps.step("the core book brought something of each kind, and changed what the rules say", () => {
      for (const kind of [/Actor npc$/u, /^compendium Item/u, /JournalEntry$/u, /Scene$/u, /Item sots-extras\.clue$/u, /Combat/u]) expect(Object.keys(brought).filter((k) => kind.test(k)), String(kind)).not.toEqual([]);
      expect(both.books).toEqual(["core", "lf"]);
      expect(both.rules).not.toEqual(alone.rules);
      expect(both.tables).not.toEqual(alone.tables);
    });

    /** @type {Held} */
    let after;
    steps.step("the GM takes it out", async () => {
      await gm.evaluate(async () => {
        const { ImporterApp } = await import(new URL("/modules/sots-extras/scripts/importer/importer.mjs", location.href).href);
        await new ImporterApp().render({ force: true });
      });
      await gm.locator("#sots-extras-importer [data-action=takeOut][data-source=core]").click();
      const list = gm.locator(".sots-take-out");
      await expect(list.locator("[data-line=scenes] summary > span")).toHaveText(String(brought.Scene));
      await gm.screenshot({ path: `${SHOTS}/list.png` });
      await list.locator("button[data-action=ok]").click();
      await expect(gm.locator("#sots-extras-importer [data-action=takeOut][data-source=core]")).toHaveCount(0, { timeout: 120_000 });
      await expect(gm.locator("#sots-extras-importer [data-action=takeOut][data-source=lf]")).toHaveCount(1);
      after = await held(gm);
    });

    steps.step("every document is Losing Face's, as it was", () => {
      expect(Object.values(after.docs).filter((d, i) => !((Object.keys(after.docs)[i] ?? "") in alone.docs)).map((d) => `${d.kind}: ${d.name}`), "left over from the core book").toEqual([]);
      expect(Object.entries(alone.docs).filter(([id]) => !(id in after.docs)).map(([, d]) => `${d.kind}: ${d.name}`), "lost from Losing Face").toEqual([]);
      expect(Object.entries(alone.docs).filter(([id, d]) => id in after.docs && after.docs[id].data !== d.data).map(([, d]) => `${d.kind}: ${d.name}`), "changed in Losing Face").toEqual([]);
      expect(after.packs).toEqual(alone.packs);
      expect(after.shelf).toEqual(alone.shelf);
      expect(after.readings).toEqual(alone.readings);
    }, { needs: ["the GM takes it out"] });
    steps.step("the rules values and tables are Losing Face's", () => {
      expect(after.books).toEqual(["lf"]);
      expect(after.rules).toEqual(alone.rules);
      expect(after.tables).toEqual(alone.tables);
    }, { needs: ["the GM takes it out"] });
    await steps.play();
  } finally {
    await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-importer")?.close());
    await cleanup(gm, "core");
    await cleanup(gm);
  }
});
