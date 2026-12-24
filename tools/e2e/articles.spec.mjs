/**
 * The import window's online articles, from the sites themselves, as a GM
 * brings them in: nothing of an article stands here, only its key. What is
 * only for reading has no box; Select all ticks what can be imported and
 * clears it; a value typed over is the one written; an Ancestry, and the
 * ability of its own on a hero, are as the same made by hand.
 */
import { expect, test } from "./fixtures.mjs";
import { hands } from "./hand/hands.mjs";
import { differences, look } from "./hand/look.mjs";
import { clearSite } from "./site.mjs";

const COPY = "By hand";
/** Three foes, and a playtest article with an Ancestry, a hero and a foe. */
const PICKED = ["article18", "article17"];
const SITE = "web-pelgrane";

const actors = (/** @type {import("@playwright/test").Page} */ gm) => gm.evaluate((book) => /** @type {any} */ (game).actors.filter((/** @type {any} */ a) => a.getFlag("sots-extras", "import")?.book === book).map((/** @type {any} */ a) => ({ uuid: a.uuid, type: a.type, name: a.name, folder: a.folder?.getFlag("sots-extras", "shelf") ?? "", at: a.system.stats.hitThreshold })), SITE);

/** How many of the sheet's own abilities an Ancestry grants. */
const PRINTED = 3;

/** The one Ancestry the import wrote. */
const originOf = (/** @type {import("@playwright/test").Page} */ gm) => gm.evaluate(async (book) => {
  const [doc] = await /** @type {any} */ (game).packs.get(`world.sots-${book}-ancestries`).getDocuments();
  return { uuid: doc.uuid, name: doc.name, ...doc.system };
}, SITE);

/** A hero's ability in the Ancestry's own box. */
const abilityOf = (/** @type {import("@playwright/test").Page} */ gm, /** @type {string} */ hero) => gm.evaluate(async (uuid) => {
  const actor = await /** @type {any} */ (foundry).utils.fromUuid(uuid);
  const i = actor.items.find((/** @type {any} */ x) => x.system.categoryId === "Ancestry");
  return { uuid: i?.uuid, name: i?.name, rating: i?.system.rating };
}, hero);

test("articles are chosen, checked and written, and what is only to read stands apart", async ({ gm }, info) => {
  test.setTimeout(300_000);
  const app = gm.locator("#sots-extras-importer");
  const shot = (/** @type {string} */ name) => app.screenshot({ path: info.outputPath(`${name}.png`) });
  try {
    await gm.locator('#sidebar-tabs button[data-tab="compendium"]').click();
    await gm.locator(".sots-importer-open").click();
    await expect(app.locator(".sots-importer-site")).toHaveCount(3);
    await shot("1-shelf");

    await app.locator("[data-action=choose][data-site=pelgrane]").click();
    const ticked = app.locator(".sots-importer-item .sots-importer-check.is-kept");
    const boxes = app.locator(".sots-importer-item .sots-importer-check:enabled");
    await expect(boxes.first()).toBeVisible({ timeout: 60_000 });
    const all = await boxes.count();
    await expect(app.locator(".sots-importer-item", { has: gm.locator(".sots-importer-tag") }).locator(".is-kept"), "no playtest article is picked").toHaveCount(0);
    await expect(app.locator(".sots-importer-post-link").first()).toHaveAttribute("href", /^https:\/\/pelgranepress\.com\//u);
    await expect(app.locator(".sots-importer-item", { has: gm.locator(".sots-importer-post-link") }).locator(".sots-importer-check")).toHaveCount(0);
    await shot("2-choose");
    await app.locator(".sots-importer-list").evaluate((el) => {
      el.scrollTo(0, el.scrollHeight);
    });
    await shot("2-only-to-read");

    const every = app.locator(".sots-importer-all .sots-importer-check");
    await expect(every).toHaveAttribute("aria-pressed", "mixed");
    await every.click();
    await expect(ticked).toHaveCount(all);
    await every.click();
    await expect(ticked).toHaveCount(0);
    for (const key of PICKED) await app.locator(`[data-key=${key}] .sots-importer-check`).click();
    await expect(ticked).toHaveCount(PICKED.length);
    await app.locator("[data-action=read]").click();

    await expect(app.locator(".sots-importer-steps .is-on")).toHaveText("3 Review");
    await expect(app.locator(".sots-importer-item")).toHaveCount(7);
    await expect(app.locator(".sots-importer-item.is-low"), "every entry reads in full").toHaveCount(0);
    await expect(app.locator(".sots-importer-read")).toBeInViewport();
    await shot("3-review");
    // the review opens on the Ancestry: a foe is picked to type over
    await app.locator("[data-key=foe13] [data-action=select]").click();
    const field = app.locator('[data-reading="system.stats.hitThreshold"]');
    const printed = Number(await field.inputValue());
    const typedOver = printed + 5;
    await field.fill(String(typedOver));
    await field.press("Tab");
    await expect(app.locator(".sots-importer-reading small")).toContainText(String(printed));
    await app.locator("[data-action=import]").click();
    await expect(app.locator(".sots-importer-status")).toHaveText(/^Imported \d+\.$/u, { timeout: 60_000 });
    await expect(app.locator(".sots-importer-misses")).toHaveCount(0);
    await shot("4-done");

    const made = await actors(gm);
    expect(made.map((/** @type {any} */ a) => a.type).toSorted()).toEqual(["npc", "npc", "npc", "npc", "pc"]);
    expect(made.filter((/** @type {any} */ a) => a.at === typedOver)).toHaveLength(1);
    expect(made.filter((/** @type {any} */ a) => a.folder === "playtest")).toHaveLength(2);
    const texts = await gm.evaluate((book) => /** @type {any} */ (game).journal.filter((/** @type {any} */ j) => j.getFlag("sots-extras", "import")?.book === book).map((/** @type {any} */ j) => j.pages.contents[0].text.content.includes("https://pelgranepress.com/")), SITE);
    expect(texts, "the foes' article is a journal that links to it").toEqual([true]);
    await app.locator("[data-action=shelf]").click();
    await expect(app.locator(".sots-importer-site").first()).toContainText(`${PICKED.length} of ${all} articles imported`);
    await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-importer").close());

    // the Ancestry, made by hand and given to a hero of the GM's with the ability of its own
    const { create, open, type, drop } = hands(gm);
    const brought = await originOf(gm);
    expect(brought.abilities).toHaveLength(PRINTED + 1);
    const hero = made.find((/** @type {any} */ a) => a.type === "pc");
    await gm.evaluate(async (uuid) => {
      const { sheet } = await /** @type {any} */ (foundry).utils.fromUuid(uuid);
      await sheet.render({ force: true });
    }, hero.uuid);
    const sheet = gm.locator(".sots-hero:not(.sots-foe)");
    await expect(sheet.locator(".sots-origin-item")).toContainText(brought.name);
    await sheet.screenshot({ path: info.outputPath("5-hero.png") });
    const [ability, ...printedKeys] = brought.abilities;
    const origin = await create("items", COPY, "sots-extras.origin");
    const form = await open(origin);
    await type(form.locator("[name='system.kind']"), "ancestry");
    await drop(form.locator("[data-drop=abilities]"), { type: "Item", uuid: ability });
    // the sheet draws the drop before a pick can be made on it
    await expect(form.locator("[data-drop=abilities] .sots-origin-link")).toHaveCount(1);
    for (const [n, key] of printedKeys.entries()) {
      await form.locator("[data-drop=abilities] select.sots-origin-key").selectOption(key);
      await form.locator("[data-drop=abilities] [data-action=addKey]").click();
      await expect(form.locator("[data-drop=abilities] .sots-origin-link")).toHaveCount(Number(n) + 2);
    }
    await drop(form.locator("[data-drop=factions]"), { type: "JournalEntry", uuid: brought.factions[0] });
    await expect(form.locator("[data-drop=factions] .sots-origin-link")).toHaveCount(1);
    await type(form.locator("[name='system.note']"), brought.note);
    expect(differences(await look(gm, brought.uuid), await look(gm, origin))).toEqual([]);

    const copy = await create("actors", COPY, "pc");
    const win = await open(copy);
    await drop(win.locator(".sots-tracks").first(), { type: "Item", uuid: origin });
    await expect(win.locator("select.sots-origin")).toHaveValue("ancestry");
    const group = win.locator('[data-category="Ancestry"]');
    await drop(group, { type: "Item", uuid: ability });
    const typed = () => abilityOf(gm, copy);
    const own = await abilityOf(gm, hero.uuid);
    await expect.poll(async () => (await typed()).name).toBe(own.name);
    // the rating is typed; a right click on a pip fills the points to it
    const row = group.locator(".sots-row").last();
    await type(row.locator("[data-field=rating]"), own.rating);
    await expect.poll(async () => (await typed()).rating).toBe(own.rating);
    await row.locator(".sots-pip").first().click({ button: "right" });
    await expect.poll(async () => differences(await look(gm, own.uuid), await look(gm, (await typed()).uuid))).toEqual([]);
  } finally {
    await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-importer")?.close());
    await clearSite(gm, SITE);
    await gm.evaluate(async (name) => {
      for (const kind of ["actors", "items"]) for (const d of /** @type {any} */ (game)[kind].filter((/** @type {any} */ x) => x.name === name)) await d.delete();
    }, COPY);
  }
});
