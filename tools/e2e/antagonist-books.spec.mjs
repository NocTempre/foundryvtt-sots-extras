/**
 * What the antagonist found about books, the setting and optional rules: a
 * book taken out in part that the shelf shows as whole, a second press while
 * one is taken out, a hero whose faction came in again, players who look at
 * what goes, and two ready-made effects with one key. A made-up book with
 * made-up names; all it made is deleted.
 */
import { expect, test, toPageOf, toTab } from "./fixtures.mjs";
import { call, setting } from "./integration/page.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const NAME = "sots-extras books";
/** A book the shelf lists, for documents of the test's own. */
const SHELF = "btl";
const MADE = "made-up-book";

/** Deletes all a book of the test's own has in the world. */
const clear = (/** @type {Page} */ gm, /** @type {string} */ book) =>
  gm.evaluate(async ([name, id]) => {
    const g = /** @type {any} */ (game);
    const of = (/** @type {any} */ d) => d.name.startsWith(name) || d.getFlag("sots-extras", "import")?.book === id;
    for (const d of [...g.scenes, ...g.journal, ...g.actors, ...g.items].filter(of)) await d.delete();
    for (const p of g.packs.filter((/** @type {any} */ x) => x.collection.startsWith(`world.sots-${id}-`))) await p.deleteCompendium();
    for (const f of g.folders.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "book") === id)) await f.delete();
  }, /** @type {const} */ ([NAME, book]));

const put = (/** @type {Page} */ gm, /** @type {string} */ key, /** @type {unknown} */ value) => gm.evaluate(([k, v]) => /** @type {any} */ (game).settings.set("sots-extras", k, v), /** @type {const} */ ([key, value]));

const openShelf = async (/** @type {Page} */ gm) => {
  await gm.evaluate(async () => {
    const { ImporterApp } = await import(new URL("/modules/sots-extras/scripts/importer/importer.mjs", location.href).href);
    await new ImporterApp().render({ force: true });
  });
  return gm.locator("#sots-extras-importer");
};

test("a book taken out in part says so on the shelf, and one is taken out at a time", { tag: ["@antagonist.books.3", "@antagonist.books.12"] }, async ({ gm }) => {
  const [books, said] = await Promise.all([setting(gm, "books"), setting(gm, "importReport")]);
  test.skip(SHELF in books, "the world holds this book: the test would take it out");
  try {
    await gm.evaluate(async ([name, book, was]) => {
      const { stampBook } = await import(new URL("/modules/sots-extras/scripts/importer/take-out.mjs", location.href).href);
      const flags = (/** @type {string} */ key) => ({ "sots-extras": { import: { id: `${book}.${key}`, book } } });
      const [, kept] = await /** @type {any} */ (foundry).documents.JournalEntry.createDocuments(["goes", "stays"].map((key) => ({ name: `${name} ${key}`, flags: flags(key) })));
      await stampBook(book, new Set());
      await kept.createEmbeddedDocuments("JournalEntryPage", [{ name: "The GM's own", type: "text" }]);
      await /** @type {any} */ (game).settings.set("sots-extras", "books", { ...was, [book]: { at: Date.now(), art: 4, foes: 5, heroes: 6 } });
    }, /** @type {const} */ ([NAME, SHELF, books]));
    const app = await openShelf(gm);
    const card = app.locator(`[data-book=${SHELF}]`);
    const out = card.locator("[data-action=takeOut]");
    await expect(card).toContainText("5 foes");
    await out.click();
    const list = gm.locator(".sots-take-out");
    await expect(list.locator("li input")).toHaveCount(2);
    // a second one cannot begin under the first
    await expect(out).toBeDisabled();
    await list.locator("button[data-action=cancel]").click();
    await expect(out).toBeEnabled();
    await expect(card).toContainText("5 foes");

    await out.click();
    await expect(list.locator("li input:checked")).toHaveCount(1);
    await list.locator("button[data-action=ok]").click();
    await expect(card).toContainText("Taken out in part: 1 left.");
    await expect(card).not.toContainText("5 foes");

    // what stayed goes as well, and the shelf offers the book as new
    await expect(list).toHaveCount(0);
    await out.click();
    await list.locator("li input").check();
    await list.locator("button[data-action=ok]").click();
    await expect(card).toContainText("Not imported");
    await expect(out).toHaveCount(0);
  } finally {
    await gm.evaluate(async ([was, report]) => {
      const g = /** @type {any} */ (game);
      for (const w of document.querySelectorAll(".sots-take-out")) await /** @type {any} */ (foundry).applications.instances.get(w.id)?.close();
      await /** @type {any} */ (foundry).applications.instances.get("sots-extras-importer")?.close();
      await g.settings.set("sots-extras", "books", was);
      await g.settings.set("sots-extras", "importReport", report);
    }, /** @type {const} */ ([books, said]));
    await clear(gm, SHELF);
  }
});

test("a book that comes in again answers the links made to it, and doubles no faction", { tag: ["@antagonist.books.10"] }, async ({ gm }) => {
  const rules = await setting(gm, "rules");
  try {
    const got = await gm.evaluate(async ([name, id]) => {
      const at = (/** @type {string} */ file) => import(new URL(`/modules/sots-extras/scripts/${file}`, location.href).href);
      const { Keeper } = await at("importer/keep.mjs");
      const { writeFactions } = await at("importer/book-import.mjs");
      const { putItems, writeJournal } = await at("importer/book-docs.mjs");
      const { writeNpc } = await at("importer/book-foes.mjs");
      const { setTable } = await at("rules/rules.mjs");
      const { getTable } = await at("rules/table-store.mjs");
      const g = /** @type {any} */ (game);
      const reg = { book: { id, label: name } };
      await setTable("factions", [{ name: "The GM's own guild" }]);
      const bringIn = async () => {
        const keeper = new Keeper();
        await writeFactions({ reg, keeper }, "allegiances", [{ name: "Lamp Wardens", html: "<p>Made up.</p>" }, { name: "Salt Choir", html: "<p>Made up.</p>" }]);
        const gear = g.packs.get((await putItems({ reg, keeper }, { id: "gear", label: "Gear" }, [{ name: "Brass lamp", type: "equipment", page: 1, system: {} }, { name: "Salt rope", type: "equipment", page: 1, system: {} }])).pack);
        const journal = await writeJournal({ reg, keeper }, "notes", `${name} notes`, [{ name: "One", type: "text", text: { content: "<p>Made up.</p>" }, flags: { "sots-extras": { page: "one" } } }], { flag: "page" });
        const { uuid } = await writeNpc({ reg, keeper, art: [] }, "bellkeeper", { kind: "npc", scene: 1, fields: {} }, { name: `${name} bellkeeper` });
        const pack = g.packs.get(`world.sots-${id}-allegiances`);
        const factions = (await pack.getDocuments()).map((/** @type {any} */ d) => d.uuid).sort();
        const items = (await gear.getDocuments()).map((/** @type {any} */ d) => d.uuid).sort();
        return { factions, items, page: journal.pages.contents[0].uuid, uuid, table: getTable("factions").map((/** @type {any} */ r) => [r.name, r.uuid ?? ""]) };
      };
      const first = await bringIn();
      for (const pack of ["allegiances", "equipment"]) await g.packs.get(`world.sots-${id}-${pack}`).deleteCompendium();
      for (const d of [...g.journal, ...g.actors].filter((x) => x.getFlag("sots-extras", "import")?.book === id)) await d.delete();
      return { first, second: await bringIn() };
    }, /** @type {const} */ ([NAME, MADE]));
    expect(got.first.factions).toHaveLength(2);
    expect(got.first.items).toHaveLength(2);
    expect(got.first.table).toHaveLength(3);
    expect(got.second).toEqual(got.first);
  } finally {
    await put(gm, "rules", rules);
    await clear(gm, MADE);
  }
});

test("players who look at a book's things while it is taken out are left with no error", { tag: ["@antagonist.books.9"] }, async ({ gm, player }) => {
  const playerId = await player.evaluate(() => /** @type {any} */ (game).user.id);
  const was = await player.evaluate(() => /** @type {any} */ (globalThis).canvas?.scene?.id ?? "");
  try {
    const ids = await gm.evaluate(async ([name, book, user]) => {
      const at = (/** @type {string} */ file) => import(new URL(`/modules/sots-extras/scripts/${file}`, location.href).href);
      const { Keeper } = await at("importer/keep.mjs");
      const { writeFactions } = await at("importer/book-import.mjs");
      const { stampBook } = await at("importer/take-out.mjs");
      const d = /** @type {any} */ (foundry).documents;
      const flags = (/** @type {string} */ key) => ({ "sots-extras": { import: { id: `${book}.${key}`, book } } });
      const ownership = { default: 0, [user]: 2 };
      await writeFactions({ reg: { book: { id: book, label: name } }, keeper: new Keeper() }, "allegiances", [{ name: "Lamp Wardens", html: "<p>Made up.</p>" }]);
      const [faction] = await /** @type {any} */ (game).packs.get(`world.sots-${book}-allegiances`).getDocuments();
      // the table is on a scene of its own: Foundry puts it on the first one made where there is none, and that one stays
      if (!(/** @type {any} */ (game).scenes.active)) await (await d.Scene.create({ name: `${name} table`, ownership, tokenVision: false })).activate();
      const journal = await d.JournalEntry.create({ name: `${name} handout`, ownership, flags: flags("handout"), pages: [{ name: "Read me", type: "text", text: { content: "<p>Made up.</p>" } }] });
      const scene = await d.Scene.create({ name: `${name} place`, ownership, tokenVision: false, flags: flags("place") });
      await stampBook(book, new Set());
      const hero = await d.Actor.create({ name: `${name} hero`, type: "pc", ownership: { default: 0, [user]: 3 }, flags: { "sots-extras": { sheet: { allegiances: [{ id: "a1", name: "Lamp Wardens", uuid: faction.uuid, side: "for", rating: 2, pool: 2 }] } } } });
      return { journal: journal.id, scene: scene.id, hero: hero.id };
    }, /** @type {const} */ ([NAME, MADE, playerId]));
    const uuidOf = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "sheet").allegiances, ids.hero);
    const before = await uuidOf();
    await player.waitForFunction((/** @type {any} */ x) => /** @type {any} */ (game).scenes.get(x.scene) && /** @type {any} */ (game).journal.get(x.journal) && /** @type {any} */ (game).actors.get(x.hero), ids);
    await player.waitForFunction(() => /** @type {any} */ (game).scenes.active?.id === /** @type {any} */ (globalThis).canvas.scene?.id && !(/** @type {any} */ (globalThis).canvas.loading));
    await player.evaluate(async (x) => {
      const g = /** @type {any} */ (game);
      await g.scenes.get(x.scene).view();
      await g.journal.get(x.journal).sheet.render({ force: true });
      await g.actors.get(x.hero).sheet.render({ force: true });
    }, ids);
    await player.waitForFunction((id) => /** @type {any} */ (globalThis).canvas.scene?.id === id && !(/** @type {any} */ (globalThis).canvas.loading), ids.scene);
    const page = player.locator(".journal-sheet", { hasText: `${NAME} handout` });
    await expect(page).toBeVisible();

    const done = call(gm, "importer/take-out.mjs", "takeOut", MADE, NAME);
    await gm.locator(".sots-take-out button[data-action=ok]").click();
    expect(await done).toBe(0);
    await expect(page).toHaveCount(0);
    await player.waitForFunction((id) => /** @type {any} */ (globalThis).canvas.scene?.id !== id && !(/** @type {any} */ (globalThis).canvas.loading), ids.scene);

    // the hero keeps the Ally and its ranks; the page they stood for is gone, and its icon does no harm
    expect(await uuidOf()).toEqual(before);
    const sheet = player.locator(".sots-hero", { hasText: `${NAME} hero` });
    await toTab(sheet, "abilities");
    const box = sheet.locator(".sots-allegiances");
    await expect(box.locator("[data-field=name]")).toHaveValue("Lamp Wardens");
    await box.locator("[data-action=openLink]").first().click();
    await expect(player.locator(".journal-sheet")).toHaveCount(0);
  } finally {
    await player.evaluate(async (id) => {
      const g = /** @type {any} */ (game);
      for (const a of g.actors) await a.sheet?.close();
      if (id && g.scenes.get(id) !== /** @type {any} */ (globalThis).canvas.scene) await g.scenes.get(id)?.view();
    }, was);
    await clear(gm, MADE);
  }
});

test("two ready-made effects with one key are refused, and the second is shown", { tag: ["@antagonist.books.20"] }, async ({ gm }) => {
  const rows = [{ key: "madeUpOne", name: "Made-up one", stat: "armor", n: 1 }, { key: "madeUpTwo", name: "Made-up two", stat: "grit", n: 1 }];
  const app = gm.locator("#sots-extras-rules");
  const rules = await setting(gm, "rules");
  try {
    await call(gm, "rules/rules.mjs", "setTable", "effects", rows);
    await gm.evaluate(async () => {
      const { RulesApp } = await import(new URL("/modules/sots-extras/scripts/rules/rules-app.mjs", location.href).href);
      await new RulesApp().render({ force: true });
    });
    const second = app.locator("input[name='tables.effects.1.key']");
    await toPageOf(second);
    await second.fill("madeUpOne");
    await toPageOf(app.locator("input[name=critMargin]"));
    await app.locator("button[type=submit]").click();
    await expect(gm.locator("#notifications .notification", { hasText: "madeUpOne" })).toBeVisible();
    await expect(second).toBeFocused();
    const keys = async () => (await call(gm, "rules/table-store.mjs", "getTable", "effects")).map((/** @type {any} */ r) => r.key);
    expect(await keys()).toEqual(["madeUpOne", "madeUpTwo"]);
    await second.fill("madeUpThree");
    await app.locator("button[type=submit]").click();
    await expect(app).toHaveCount(0);
    expect(await keys()).toEqual(["madeUpOne", "madeUpThree"]);
  } finally {
    await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-rules")?.close());
    await put(gm, "rules", rules);
  }
});
