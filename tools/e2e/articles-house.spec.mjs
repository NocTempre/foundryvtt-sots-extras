/**
 * What the articles of house rules bring from their own site: numbers in the
 * rules values, Professions, abilities, Talents and a journal of the text, and
 * a list of encounters as a table to roll on, each
 * the same as one made by hand. Nothing of an article stands here, only its key.
 */
import { expect, test } from "./fixtures.mjs";
import { design } from "./hand/design.mjs";
import { hands } from "./hand/hands.mjs";
import { importTicked, takeOut, tickOnly } from "./lf.mjs";
import { differences, look } from "./hand/look.mjs";
import { clearSite } from "./site.mjs";

const COPY = "By hand";
const SITE = "web-pelgrane";
/** One on starting ranks, one on Ancestries, one on a sanctum, one with Professions and abilities, one on dice. */
const HOUSE = ["article27", "article29", "article30", "article31", "article32"];
const PICKED = [...HOUSE, "article40"];
/** What the site has left in the world. */
const left = (/** @type {import("@playwright/test").Page} */ gm) => gm.evaluate((book) => {
  const g = /** @type {any} */ (game);
  const docs = ["actors", "items", "journal", "tables"].flatMap((kind) => g[kind].filter((/** @type {any} */ d) => d.getFlag("sots-extras", "import")?.book === book));
  const folders = g.folders.filter((/** @type {any} */ f) => f.getFlag("sots-extras", "book") === book);
  const packs = g.packs.filter((/** @type {any} */ p) => p.collection.startsWith(`world.sots-${book}-`));
  return { names: [...docs, ...folders, ...packs].map((/** @type {any} */ d) => d.name ?? d.title), said: book in g.settings.get("sots-extras", "rulesBooks"), noted: book in g.settings.get("sots-extras", "books") };
}, SITE);
/** The rules values the five name between them. */
const NUMBERS = ["buildAllies", "buildEnemies", "foeMook", "foeNamed", "foeBoss", "foeLegend", "heroDice", "heroDiceMore", "sanctumAdventure", "sanctumLife", "sanctumWealth", "sanctumGeneral", "sanctumGeneralMost", "sanctumRank", "sanctumRankMost", "sanctumRaise", "sanctumMost", "originAbilities", "originLeast", "originBest"];
const BROUGHT = { profession: 12, houseAbility: 2, houseTalent: 2 };

test("articles of house rules bring numbers, Professions, abilities, Talents and their text", async ({ gm }, info) => {
  test.setTimeout(300_000);
  const app = gm.locator("#sots-extras-importer");
  const was = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"));
  try {
    // from a rule that is not in the world yet to its article, with nothing else ticked
    await gm.evaluate(async () => (await import(new URL("/modules/sots-extras/scripts/rules/options-app.mjs", location.href).href)).openOptions("sanctum"));
    const rules = gm.locator("#sots-extras-options");
    await rules.locator("[data-action=importIt][data-from=sanctum]").click();
    await expect(app.locator(".sots-importer-check[data-group=article30]")).toHaveClass(/is-kept/u, { timeout: 60_000 });
    await expect(app.locator(".sots-importer-group .is-kept")).toHaveCount(1);
    await expect(app.locator("[data-action=seeRules][data-from=sanctum]")).toHaveText("Rule is off");
    await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-options").close());
    await tickOnly(app, PICKED);
    await expect(app.locator(".sots-importer-item.is-low .is-kept"), "every entry reads in full").toHaveCount(0);
    await app.screenshot({ path: info.outputPath("1-review.png") });
    await importTicked(app);
    await expect(app.locator(".sots-importer-out")).toHaveCount(0);
    await app.screenshot({ path: info.outputPath("2-done.png") });
    await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-importer").close());

    const got = await gm.evaluate(async ([book, keys]) => {
      const g = /** @type {any} */ (game);
      const ours = (/** @type {any} */ d) => d.getFlag("sots-extras", "import")?.book === book;
      const said = g.settings.get("sots-extras", "rulesBooks")[book]?.values ?? {};
      const packed = (await Promise.all(g.packs.filter((/** @type {any} */ p) => p.collection.startsWith(`world.sots-${book}-`)).map((/** @type {any} */ p) => p.getDocuments()))).flat();
      const items = [...packed, ...g.items].filter(ours).map((/** @type {any} */ d) => ({ uuid: d.uuid, type: d.type, name: d.name, kind: d.getFlag("sots-extras", "import").id.split(".")[1], system: d.toObject().system }));
      const tables = g.tables.filter(ours).map((/** @type {any} */ x) => ({ uuid: x.uuid, formula: x.formula, hidden: x.ownership.default === 0, credited: x.description.includes("https://"), description: x.description, results: x.results.contents.map((/** @type {any} */ r) => r.description) }));
      return { tables, unsaid: keys.filter((k) => !(said[k] > 0)), items, journals: g.journal.filter(ours).map((/** @type {any} */ j) => ({ uuid: j.uuid, pages: j.pages.map((/** @type {any} */ p) => ({ name: p.name, html: p.text.content })) })) };
    }, /** @type {const} */ ([SITE, NUMBERS]));
    expect(got.unsaid, "every number is found").toEqual([]);
    expect(got.journals).toHaveLength(HOUSE.length);
    const of = (/** @type {string} */ kind) => got.items.filter((/** @type {any} */ i) => i.kind === kind);
    for (const [kind, n] of Object.entries(BROUGHT)) expect(of(kind), kind).toHaveLength(n);

    const { clear, create, open, type, paste, page } = hands(gm);
    // a Profession with an ability of the article's own among its four
    const one = of("profession").find((/** @type {any} */ i) => i.system.abilities[0].includes("."));
    if (!one) throw new Error("no Profession brings an ability of the article's own");
    const origin = await create("items", COPY, "sots-extras.origin");
    const form = await open(origin);
    await design(hands(gm), form, one.system);
    await expect(form.locator(".window-title")).toHaveText("Design a Profession");
    await form.screenshot({ path: info.outputPath("3-profession.png") });
    await expect.poll(async () => differences(await look(gm, one.uuid), await look(gm, origin))).toEqual([]);
    await clear();

    const [talent] = of("houseTalent");
    const copy = await create("items", COPY, talent.type);
    const win = await open(copy);
    await type(win.locator("[name='system.kind']"), "talent");
    await type(win.locator("[name='system.note']"), talent.system.note);
    await expect.poll(async () => differences(await look(gm, talent.uuid), await look(gm, copy))).toEqual([]);

    const [text] = got.journals;
    const journal = await create("journal", COPY);
    const book = await open(journal);
    for (const p of text.pages) await page(book, journal, p);
    expect(differences(await look(gm, text.uuid), await look(gm, journal))).toEqual([]);

    const [table] = got.tables;
    expect([got.tables.length, table.results.length, table.formula, table.hidden, table.credited]).toEqual([1, 8, "1d8", true, true]);
    await clear();
    const rolled = await create("tables", COPY);
    const sheet = await open(rolled);
    await sheet.locator("[data-action=tab][data-tab=summary]").click();
    await type(sheet.locator("[name=formula]"), table.formula);
    await paste(sheet.locator("prose-mirror[name=description]"), table.description);
    await sheet.locator("[data-action=tab][data-tab=results]").click();
    const held = () => gm.evaluate(async (u) => (await /** @type {any} */ (foundry).utils.fromUuid(u)).results.map((/** @type {any} */ r) => r.uuid), rolled);
    for (const [n, html] of table.results.entries()) {
      const had = await held();
      await sheet.locator("[data-action=createResult]").first().click();
      await expect.poll(async () => (await held()).length).toBe(Number(n) + 1);
      const result = await open((await held()).find((/** @type {string} */ u) => !had.includes(u)) ?? "");
      for (const end of [0, 1]) await type(result.locator(`[name="range.${end}"]`), Number(n) + 1);
      await paste(result.locator("prose-mirror[name=description]"), html);
      await result.locator("footer.form-footer button[type=submit]").click();
      await expect(result).toHaveCount(0);
    }
    await sheet.locator("footer.form-footer button[type=submit]").click();
    await expect.poll(async () => differences(await look(gm, table.uuid), await look(gm, rolled))).toEqual([]);
    await sheet.screenshot({ path: info.outputPath("4-table.png") });

    // a Profession of the GM's own that links to one of the articles' abilities stays, and keeps nothing back
    await clear();
    await gm.locator('#sidebar-tabs button[data-tab="compendium"]').click();
    await gm.locator(".sots-importer-open").click();
    await app.locator('.sots-tabs [data-tab="articles"]').click();
    await app.locator(`[data-action=takeOut][data-source=${SITE}]`).click();
    const list = gm.locator(".sots-take-out");
    await list.locator("[data-line=abilities] summary").click();
    await expect(list.locator("[data-line=abilities] li").first()).toBeVisible();
    await expect(list.locator("li", { hasText: COPY })).toHaveCount(0);
    await list.locator("button[data-action=cancel]").click();
    await clear();
    await gm.evaluate(async (uuid) => {
      const mine = await /** @type {any} */ (foundry).utils.fromUuid(uuid);
      await mine.delete();
    }, origin);
    await takeOut(gm, SITE, (name) => info.outputPath(name));
    expect(await left(gm)).toEqual({ names: [], said: false, noted: false });
    expect(await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules")), "the numbers are as they were").toEqual(was);
  } finally {
    await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-importer")?.close());
    await clearSite(gm, SITE);
    await gm.evaluate(async ([name, rules]) => {
      const g = /** @type {any} */ (game);
      for (const kind of ["items", "journal", "tables"]) for (const d of g[kind].filter((/** @type {any} */ x) => x.name === name)) await d.delete();
      await g.settings.set("sots-extras", "rules", rules);
    }, /** @type {const} */ ([COPY, was]));
  }
});
