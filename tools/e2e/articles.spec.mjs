/**
 * The import window's online articles, from the sites themselves, as a GM
 * looks closely at them: nothing of an article stands here, only its key. What
 * is only for reading has no box; Select all ticks what can be imported and
 * clears it, and an article's own box ticks that; a value typed over is the one written; an Ancestry, and the
 * ability of its own on a hero, are as the same made by hand.
 */
import { expect, test } from "./fixtures.mjs";
import { design } from "./hand/design.mjs";
import { hands } from "./hand/hands.mjs";
import { differences, look } from "./hand/look.mjs";
import { dragHeroes, importTicked, lookAt, tickOnly } from "./lf.mjs";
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

test("articles are chosen, checked and written, and what is only to read stands apart", { tag: ["@antagonist.whole-pages.14"] }, async ({ gm }, info) => {
  test.setTimeout(300_000);
  const app = gm.locator("#sots-extras-importer");
  const shot = (/** @type {string} */ name) => app.screenshot({ path: info.outputPath(`${name}.png`) });
  try {
    await gm.locator('#sidebar-tabs button[data-tab="compendium"]').click();
    await gm.locator(".sots-importer-open").click();
    await app.locator("[data-action=tab][data-tab=articles]").click();
    await expect(app.locator(".sots-importer-site")).toHaveCount(3);
    await shot("1-shelf");

    await lookAt(app, SITE);
    await expect(app.locator(".sots-importer-post-link").first()).toHaveAttribute("href", /^https:\/\/pelgranepress\.com\//u);
    await expect(app.locator(".sots-importer-item", { has: gm.locator(".sots-importer-post-link") }).locator(".sots-importer-check")).toHaveCount(0);
    await shot("2-inspect");
    await app.locator(".sots-importer-list").evaluate((el) => {
      el.scrollTo(0, el.scrollHeight);
    });
    await shot("2-only-to-read");
    await tickOnly(app, PICKED);
    await expect(app.locator(".sots-importer-tally")).toHaveText(/^7 of \d+ ticked$/u);
    await expect(app.locator(".sots-importer-item.is-low .is-kept"), "every entry reads in full").toHaveCount(0);
    await shot("3-ticked");
    // a foe is picked to type over
    await app.locator("[data-key=foe13] [data-action=select]").click();
    const field = app.locator('[data-reading="system.stats.hitThreshold"]');
    const printed = Number(await field.inputValue());
    const typedOver = printed + 5;
    await field.fill(String(typedOver));
    await field.press("Tab");
    await expect(app.locator(".sots-importer-reading small")).toContainText(String(printed));
    await expect(app.locator(".sots-importer-read")).toBeInViewport();
    await importTicked(app);
    await expect(app.locator(".sots-importer-out")).toHaveCount(0);
    const mark = app.locator("[data-state=done] .sots-importer-dot").first();
    await expect.soft(mark, "what came in well is marked in the colour of good news").toHaveCSS("background-color", await mark.evaluate((el) => {
      const probe = Object.assign(document.createElement("i"), { style: "color: var(--sots-extras-c-good)" });
      el.append(probe);
      const { color } = getComputedStyle(probe);
      probe.remove();
      return color;
    }));
    await shot("4-done");

    expect((await actors(gm)).filter((/** @type {any} */ a) => a.type === "pc"), "the hero waits in the compendium").toEqual([]);
    await dragHeroes(gm, SITE);
    const made = await actors(gm);
    expect(made.map((/** @type {any} */ a) => a.type).toSorted()).toEqual(["npc", "npc", "npc", "npc", "pc"]);
    expect(made.filter((/** @type {any} */ a) => a.at === typedOver)).toHaveLength(1);
    // the playtest's foe lies in its folder; its hero came from the compendium, which the GM drags to where they like
    expect(made.filter((/** @type {any} */ a) => a.folder === "playtest").map((/** @type {any} */ a) => a.type)).toEqual(["npc"]);
    const texts = await gm.evaluate((book) => /** @type {any} */ (game).journal.filter((/** @type {any} */ j) => j.getFlag("sots-extras", "import")?.book === book).map((/** @type {any} */ j) => j.pages.contents[0].text.content.includes("https://pelgranepress.com/")), SITE);
    expect(texts, "the foes' article is a journal that links to it").toEqual([true]);
    await app.locator("[data-action=tab][data-tab=articles]").click();
    await expect(app.locator(".sots-importer-site").first()).toContainText(new RegExp(String.raw`\b${PICKED.length} of \d+ articles imported`, "u"));
    await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-importer").close());

    // the Ancestry, made by hand and given to a hero of the GM's with the ability of its own
    const { clear, create, open, type, drop } = hands(gm);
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
    const origin = await create("items", COPY, "sots-extras.origin");
    await design(hands(gm), await open(origin), brought);
    await expect.poll(async () => differences(await look(gm, brought.uuid), await look(gm, origin))).toEqual([]);
    await clear();
    // a hero may have one while the optional rule is on
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "ancestries", true));

    const copy = await create("actors", COPY, "pc");
    const win = await open(copy);
    await drop(win.locator(".sots-tracks").first(), { type: "Item", uuid: origin });
    await expect(win.locator("select.sots-origin")).toHaveValue("ancestry");
    const group = win.locator('[data-category="Ancestry"]');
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
    await gm.evaluate(async () => {
      await /** @type {any} */ (game).settings.set("sots-extras", "ancestries", false);
      await /** @type {any} */ (foundry).applications.instances.get("sots-extras-importer")?.close();
    });
    await clearSite(gm, SITE);
    await gm.evaluate(async (name) => {
      for (const kind of ["actors", "items"]) for (const d of /** @type {any} */ (game)[kind].filter((/** @type {any} */ x) => x.name === name)) await d.delete();
    }, COPY);
  }
});
