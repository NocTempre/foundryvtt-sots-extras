/**
 * The hero sheet's homes past the blank sheet: Wealth as a count, the
 * Lifestyle level picked from the rules values, an Allegiance's points with
 * no rank (Favor), Iconic gear, Advancement points and Corruption's changes. Each is
 * typed or clicked on the sheet and lands where the sheet stores it.
 */
import { expect, test, toPageOf } from "./fixtures.mjs";

const NAME = "sots-extras homes check";

test("the hero sheet stores Wealth, Lifestyle level, Favor, Iconic gear, Advancement points and changes", { tag: ["@core.2.4", "@core.33.3", "@core.54.8", "@core.125.2", "@lf.6.11"] }, async ({ gm }) => {
  const kept = await gm.evaluate(async (name) => {
    const g = /** @type {any} */ (game);
    for (const app of [...foundry.applications.instances.values()]) if (app instanceof foundry.applications.api.DocumentSheetV2) await app.close();
    for (const a of g.actors.filter((/** @type {any} */ x) => x.name.startsWith(name))) await a.delete();
    const before = foundry.utils.deepClone(g.settings.get("sots-extras", "rules"));
    // two Lifestyle levels named by hand, as the GM types them in the rules values
    await g.settings.set("sots-extras", "rules", { ...before, tables: { ...before?.tables, lifestyle: [{ name: "Level one" }, { name: "Level two" }] } });
    const pc = await /** @type {any} */ (foundry.documents.Actor).create({ name, type: "pc", flags: { "sots-extras": { sheet: { wealth: "2 coins", allegiances: [{ id: "al1", name: "A faction", side: "for", rating: 1, pool: 1 }] } } } });
    for (let i = 0; i < 100 && pc.items.size < 35; i++) {
      await new Promise((r) => {
        setTimeout(r, 100);
      });
    }
    await pc.createEmbeddedDocuments("Item", [{ type: "equipment", name: "A blade", system: { categoryId: "general" } }]);
    await pc.sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 1160 } });
    return before;
  }, NAME);
  const sheet = gm.locator(".sots-hero:not(.sots-foe)");
  await expect(sheet).toBeVisible({ timeout: 20_000 });
  const flags = () => gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).getFlag("sots-extras", "sheet"), NAME);

  // an older sheet's typed Wealth shows its number; a new count is stored as a number
  await sheet.locator(".sots-tabs [data-tab=lifestyle]").click();
  const wealth = sheet.locator("[name='flags.sots-extras.sheet.wealth']");
  await expect(wealth).toHaveValue("2");
  await wealth.fill("5");
  await wealth.press("Tab");
  await expect.poll(async () => (await flags()).wealth).toBe(5);

  await sheet.locator("[name='flags.sots-extras.sheet.lifestyleLevel']").selectOption({ label: "Level two" });
  await expect.poll(async () => Number((await flags()).lifestyleLevel)).toBe(2);

  await sheet.locator(".sots-tabs [data-tab=abilities]").click();
  // the dashed bubble: a click gains a Favor or spends it, a right-click adds one more
  const owed = sheet.locator(".sots-allegiances .sots-owed").first();
  const unranked = async () => (await flags()).allegiances[0].unranked;
  await expect(owed).not.toHaveClass(/filled/u);
  await owed.click();
  await expect.poll(unranked).toBe(1);
  await expect(owed).toHaveClass(/filled/u);
  await owed.click({ button: "right" });
  await expect.poll(unranked).toBe(2);
  await expect(owed).toHaveText("2");
  if (process.env.SOTS_SHOTS) await sheet.locator(".sots-allegiances").screenshot({ path: "aia-tmp/shots/owed.png" });
  await owed.click();
  await expect.poll(unranked).toBe(1);
  await owed.click();
  await expect.poll(unranked).toBe(0);
  await owed.click({ button: "right" });
  await expect.poll(unranked).toBe(1);
  // the pool still stays within the rating
  expect((await flags()).allegiances[0].pool).toBe(1);

  await sheet.locator(".sots-tabs [data-tab=inventory]").click();
  await sheet.locator(".sots-entry", { has: gm.locator("input[value='A blade']") }).locator("[data-action=iconic]").click();
  await expect.poll(() => gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).items.getName("A blade").getFlag("sots-extras", "iconic"), NAME)).toBe(true);
  await expect(sheet.locator(".sots-iconic-count")).toBeVisible();

  const changes = sheet.locator("[data-list-name=changes]");
  await changes.locator("[data-action=addEntry]").click();
  await changes.locator("[data-field=text]").fill("A lasting change");
  await changes.locator("[data-field=text]").press("Tab");
  await expect.poll(async () => (await flags()).changes?.[0]?.text).toBe("A lasting change");

  await sheet.locator(".sots-tabs [data-tab=general]").click();
  await toPageOf(sheet.locator(".sots-advance > summary"));
  await sheet.locator(".sots-advance > summary").click();
  const build = sheet.locator("[data-list-name=advances]");
  await build.locator("[name='flags.sots-extras.sheet.advanceEarned']").fill("4");
  await build.locator("[name='flags.sots-extras.sheet.advanceEarned']").press("Tab");
  await build.locator("[data-action=addEntry]").click();
  await build.locator("[data-field=cost]").fill("3");
  await build.locator("[data-field=cost]").press("Tab");
  await expect(sheet.locator(".sots-advance-left")).toHaveText("1");

  await sheet.screenshot({ path: "aia-tmp/shots/hero-homes.png" });
  await toPageOf(sheet.locator(".sots-allegiances"));
  await sheet.locator(".sots-allegiances").screenshot({ path: "aia-tmp/shots/hero-homes-allegiance.png" });
  await gm.evaluate(async ([name, before]) => {
    for (const app of [...foundry.applications.instances.values()]) if (app instanceof foundry.applications.api.DocumentSheetV2) await app.close();
    await /** @type {any} */ (game).actors.getName(name)?.delete();
    await /** @type {any} */ (game).settings.set("sots-extras", "rules", before);
  }, /** @type {const} */ ([NAME, kept]));
});
