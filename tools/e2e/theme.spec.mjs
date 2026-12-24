/**
 * The SotS theme: the preset makes it the world's default, it follows each
 * user's choice of the books' fonts (whose files load from the module) or
 * Foundry's, and the three kinds of sheet (character, item, freeform) draw in
 * it without a console problem, with and without backdrop art. Screenshots go
 * to aia-tmp/e2e for a person to judge; they may hold the user's imported art,
 * so they never leave this machine.
 *
 * The art run needs SOTS_ART, an image path inside the world's data (the
 * user's own import); without it, only the plain night is drawn.
 */
import { expect, test, toTab } from "./fixtures.mjs";

const SHOTS = "aia-tmp/e2e";
const NAME = "sots-extras theme check";

/** @param {import("@playwright/test").Page} page */
async function openSheets(page) {
  await page.evaluate(async (name) => {
    const g = /** @type {any} */ (game);
    for (const a of g.actors.filter((/** @type {any} */ x) => x.name.startsWith(name))) await a.delete();
    for (const i of g.items.filter((/** @type {any} */ x) => x.name.startsWith(name))) await i.delete();
    const Actor = /** @type {any} */ (foundry.documents.Actor);
    const Item = /** @type {any} */ (foundry.documents.Item);
    // the system's own sheets: the module's hero and foe sheets are the defaults and draw no theme
    const systemPc = Object.keys(/** @type {any} */ (globalThis).CONFIG.Actor.sheetClasses.pc).find((k) => k.startsWith("investigator."));
    const pc = await Actor.create({ name: `${name} hero`, type: "pc", flags: { core: { sheetClass: systemPc } } });
    const systemNpc = Object.keys(/** @type {any} */ (globalThis).CONFIG.Actor.sheetClasses.npc).find((k) => k.startsWith("investigator."));
    const npc = await Actor.create({ name: `${name} foe`, type: "npc", flags: { core: { sheetClass: systemNpc } } });
    const item = await Item.create({ name: `${name} blade`, type: "weapon" });
    await pc.sheet.render({ force: true, position: { left: 20, top: 20, width: 760, height: 820 } });
    await npc.sheet.render({ force: true, position: { left: 800, top: 20, width: 700, height: 700 } });
    await item.sheet.render({ force: true, position: { left: 1100, top: 380, width: 520, height: 460 } });
  }, NAME);
  await expect(page.locator("[data-inv-theme]")).toHaveCount(3, { timeout: 20_000 });
  // every sheet past its spinner: the weapon shows its ammo, the actors their tabs
  await expect(page.locator("[data-inv-theme]").filter({ hasText: "Ammo" })).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("[data-inv-theme]").filter({ hasText: "Notes" })).toHaveCount(2, { timeout: 20_000 });
  await page.evaluate(() => document.fonts.ready);
  // the preset notice is not part of the look
  await page.locator("#notifications").evaluate((el) => {
    el.replaceChildren();
  });
}

/** @param {import("@playwright/test").Page} page */
async function cleanUp(page) {
  await page.evaluate(async (name) => {
    const g = /** @type {any} */ (game);
    for (const a of g.actors.filter((/** @type {any} */ x) => x.name.startsWith(name))) await a.delete();
    for (const i of g.items.filter((/** @type {any} */ x) => x.name.startsWith(name))) await i.delete();
  }, NAME);
}

/**
 * @param {import("@playwright/test").Page} page
 * @param {string} art
 */
async function setArt(page, art) {
  await page.evaluate((v) => game.settings?.set("sots-extras", "themeArt", v), art);
  await page.reload();
  await page.waitForFunction(() => game.ready === true, undefined, { timeout: 60_000 });
}

test.describe.configure({ mode: "serial" });

test("the preset makes the SotS theme the default, with the module's fonts", async ({ gm }) => {
  await gm.setViewportSize({ width: 1640, height: 900 });
  await gm.evaluate(() => /** @type {any} */ (game.modules?.get("sots-extras"))?.api.gumshoe.configure({ force: true }));
  expect(await gm.evaluate(() => game.settings?.get("investigator", /** @type {any} */ ("defaultThemeName")))).toBe("sotsExtrasTheme");
  await openSheets(gm);
  const face = () => gm.evaluate(() => getComputedStyle(/** @type {Element} */ (document.querySelector("[data-inv-theme]"))).fontFamily);
  const pick = (/** @type {string} */ kind, /** @type {string} */ choice) => gm.locator(`#sots-extras-font-choice [name=${kind}]`).selectOption(choice);
  // the books' lettering until the user picks Foundry's font
  expect(await face()).toContain("EB Garamond");
  const fonts = await gm.evaluate(async () => {
    await document.fonts.ready;
    // check() is true for a family nobody declared, so look for a face that loaded
    const loaded = (/** @type {string} */ family) => [...document.fonts].some((f) => f.family.replaceAll("\"", "") === family && f.status === "loaded");
    return { uncial: loaded("Uncial Antiqua"), garamond: loaded("EB Garamond") };
  });
  expect(fonts).toMatchObject({ uncial: true, garamond: true });
  await gm.screenshot({ path: `${SHOTS}/theme-night.png` });
  await gm.locator("[data-inv-theme] input").first().focus();
  await gm.screenshot({ path: `${SHOTS}/theme-focus.png`, clip: { x: 200, y: 130, width: 580, height: 200 } });

  // everywhere, then one kind of window back: open windows follow each choice at once
  const was = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "fonts"));
  const hero = gm.locator(".sots-hero:not(.sots-foe) .window-content");
  const heroFace = () => hero.evaluate((e) => getComputedStyle(e).fontFamily);
  try {
    await gm.evaluate(async (name) => {
      const pc = await /** @type {any} */ (foundry).documents.Actor.create({ name: `${name} module hero`, type: "pc" });
      await pc.sheet.render({ force: true, position: { left: 20, top: 20, width: 760, height: 820 } });
      const { type: Fonts } = /** @type {any} */ (game).settings.menus.get("sots-extras.fonts");
      await new Fonts().render({ force: true });
    }, NAME);
    await expect.poll(heroFace).toContain("EB Garamond");
    await pick("all", "foundry");
    await expect.poll(face).not.toContain("EB Garamond");
    await expect.poll(heroFace).not.toContain("EB Garamond");
    await pick("hero", "book");
    await expect.poll(heroFace).toContain("EB Garamond");
    expect(await face()).not.toContain("EB Garamond");
    await pick("hero", "");
    await expect.poll(heroFace).not.toContain("EB Garamond");
    // a roll window follows its own choice, in the text itself
    await toTab(hero, "general");
    await hero.locator(".sots-grow-row .sots-name").first().click({ button: "right" });
    const roll = () => gm.locator(".sots-roll-dialog label").first().evaluate((e) => getComputedStyle(e).fontFamily);
    await expect.poll(roll).not.toContain("EB Garamond");
    await pick("rolls", "book");
    await expect.poll(roll).toContain("EB Garamond");
    await gm.locator(".sots-roll-dialog [data-action=close]").click();
    await gm.locator("#sots-extras-font-choice [data-action=close]").click();
  } finally {
    await gm.evaluate((v) => /** @type {any} */ (game).settings.set("sots-extras", "fonts", v), was);
    await cleanUp(gm);
  }
});

test("imported art goes behind a character sheet", async ({ gm }) => {
  const art = process.env.SOTS_ART;
  test.skip(!art, "SOTS_ART names no imported image");
  await gm.setViewportSize({ width: 1640, height: 900 });
  await setArt(gm, String(art));
  try {
    await openSheets(gm);
    const bg = await gm.evaluate(() => getComputedStyle(/** @type {Element} */ (document.querySelector(".application.sheet.actor [data-inv-theme], [data-inv-theme]"))).backgroundImage);
    expect(bg).toContain("url(");
    await gm.screenshot({ path: `${SHOTS}/theme-art.png` });
    await cleanUp(gm);
  } finally {
    await setArt(gm, "");
  }
});
