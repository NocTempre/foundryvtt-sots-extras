/**
 * The import window's online articles, from the sites themselves, as a GM
 * brings them in: nothing of an article stands here, only its key. What is
 * only for reading has no box; Select all ticks what can be imported and
 * clears it; a value typed over is the one written; an Ancestry's own ability
 * is on the hero as one typed by hand is.
 */
import { expect, test } from "./fixtures.mjs";
import { hands } from "./hand/hands.mjs";
import { differences, look } from "./hand/look.mjs";
import { clearSite } from "./site.mjs";

const COPY = "By hand";
/** Three foes, and a playtest article with a hero and a foe. */
const PICKED = ["article18", "article17"];
const SITE = "web-pelgrane";

const actors = (/** @type {import("@playwright/test").Page} */ gm) => gm.evaluate((book) => /** @type {any} */ (game).actors.filter((/** @type {any} */ a) => a.getFlag("sots-extras", "import")?.book === book).map((/** @type {any} */ a) => ({ uuid: a.uuid, type: a.type, name: a.name, folder: a.folder?.getFlag("sots-extras", "shelf") ?? "", at: a.system.stats.hitThreshold })), SITE);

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
    await expect(app.locator(".sots-importer-item")).toHaveCount(5);
    await expect(app.locator(".sots-importer-item.is-low"), "every entry reads in full").toHaveCount(0);
    await expect(app.locator(".sots-importer-read")).toBeInViewport();
    await shot("3-review");
    const field = app.locator('[data-reading="system.stats.hitThreshold"]');
    const printed = Number(await field.inputValue());
    await field.fill(String(printed + 5));
    await field.press("Tab");
    await expect(app.locator(".sots-importer-reading small")).toContainText(String(printed));
    await app.locator("[data-action=import]").click();
    await expect(app.locator(".sots-importer-status")).toHaveText(/^Imported \d+\.$/u, { timeout: 60_000 });
    await expect(app.locator(".sots-importer-misses")).toHaveCount(0);
    await shot("4-done");

    const made = await actors(gm);
    expect(made.map((/** @type {any} */ a) => a.type).toSorted()).toEqual(["npc", "npc", "npc", "npc", "pc"]);
    expect(made.filter((/** @type {any} */ a) => a.at === printed + 5)).toHaveLength(1);
    expect(made.filter((/** @type {any} */ a) => a.folder === "playtest")).toHaveLength(2);
    await app.locator("[data-action=shelf]").click();
    await expect(app.locator(".sots-importer-site").first()).toContainText(`${PICKED.length} of ${all} articles imported`);
    await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-importer").close());

    // the Ancestry's own ability, typed on a hero of the GM's
    const { create, open, type } = hands(gm);
    const hero = made.find((/** @type {any} */ a) => a.type === "pc");
    const own = await abilityOf(gm, hero.uuid);
    const copy = await create("actors", COPY, "pc");
    const win = await open(copy);
    await win.locator(".window-header [data-action=toggleControls]").click();
    await gm.locator("#context-menu li", { hasText: "Edit the sheet" }).click();
    await type(win.locator("select.sots-origin"), "ancestry");
    const group = win.locator('[data-category="Ancestry"]');
    await group.locator("[data-action=addAbility]").click();
    const sheet = gm.locator(".application:has(.inv-sheet-root--sheet_item)");
    await expect(sheet).toHaveCount(1);
    await sheet.locator("[contenteditable=true]").first().fill(own.name);
    await sheet.locator("[contenteditable=true]").first().blur();
    await sheet.locator("header [data-action=close]").click();
    const typed = () => abilityOf(gm, copy);
    await expect.poll(async () => (await typed()).name).toBe(own.name);
    await group.locator(".sots-row").last().locator(".sots-pip").nth(own.rating - 1).click();
    await expect.poll(async () => (await typed()).rating).toBe(own.rating);
    expect(differences(await look(gm, own.uuid), await look(gm, (await typed()).uuid))).toEqual([]);
  } finally {
    await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-importer")?.close());
    await clearSite(gm, SITE);
    await gm.evaluate(async (name) => {
      for (const a of /** @type {any} */ (game).actors.filter((/** @type {any} */ x) => x.name === name)) await a.delete();
    }, COPY);
  }
});
