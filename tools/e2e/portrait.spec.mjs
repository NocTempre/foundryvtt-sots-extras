/**
 * A player takes a face for their hero from art the GM imported (the user's
 * own Losing Face, named by SOTS_PDF_LF; skipped without it): the picker lists
 * only imported pictures, the square is moved onto the face, and the cut
 * becomes the hero's portrait, saved by the GM's client since a player may not
 * upload. The same picker sets the viewed scene's mood art, which the hero
 * sheet's frame shows, and an imported journal's header. Shots of the picker
 * and the cropping go to aia-tmp/shots/session. What it made is deleted after.
 */
import { expect, test } from "./fixtures.mjs";
import { cleanup, importBook, pdf } from "./lf.mjs";

const SHOTS = "aia-tmp/shots/session";

test("a player cuts their hero's portrait from an imported picture", async ({ gm, player }) => {
  test.skip(!pdf, "SOTS_PDF_LF names the user's own Losing Face PDF");
  test.setTimeout(240_000);
  const playerId = await player.evaluate(() => /** @type {any} */ (game).user.id);
  await cleanup(gm);
  try {
    await importBook(gm);
    const heroId = await gm.evaluate(async (id) => {
      const g = /** @type {any} */ (game);
      const pc = g.actors.find((/** @type {any} */ a) => a.type === "pc" && a.getFlag("sots-extras", "import")?.book === "lf");
      await pc.update({ [`ownership.${id}`]: 3 });
      return pc.id;
    }, playerId);
    // a player may not upload: the GM's client saves the cut
    expect(await player.evaluate(() => /** @type {any} */ (game).user.can("FILES_UPLOAD"))).toBe(false);
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render(true), heroId);
    await player.locator(".sots-portrait-img").click();
    const picker = player.locator(`#sots-extras-picker-${heroId}`);
    await expect(picker.locator(".sots-picker-grid button").first()).toBeVisible();
    // only what the import took is listed, and for a player nothing the GM has not shown: no handout, no foe
    const library = await player.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "library"));
    const open = library.filter((/** @type {any} */ e) => ["cover", "logo", "paper", "ribbon"].includes(e.use));
    await expect(picker.locator(".sots-picker-grid button")).toHaveCount(open.length);
    await expect(picker.locator("[data-action=kind][data-use=handout], [data-action=kind][data-use=foe]")).toHaveCount(0);
    // once the GM has put a handout in front of the table, it can be picked
    const handout = library.find((/** @type {any} */ e) => e.use === "handout");
    await gm.evaluate((img) => /** @type {any} */ (game).settings.set("sots-extras", "stage", { shown: [{ title: "", img }] }), handout.path);
    await player.evaluate((id) => /** @type {any} */ (foundry).applications.instances.get(`sots-extras-picker-${id}`).render(), heroId);
    await picker.locator("[data-action=kind][data-use=handout]").click();
    await expect(picker.locator(".sots-picker-grid button")).toHaveCount(1);
    await picker.locator(".sots-picker-grid button").first().click();
    await expect(picker.locator(".sots-picker-grid button").first()).toHaveClass(/is-on/);
    await picker.locator("[data-action=choose]").click();
    const box = picker.locator(".sots-crop-box");
    await expect(box).toBeVisible();
    // the square shrinks with the slider and moves with the pointer, staying on the picture
    await picker.locator("input[name=size]").fill("200");
    await picker.locator("input[name=size]").dispatchEvent("input");
    const before = await box.boundingBox();
    if (before) {
      await player.mouse.move(before.x + before.width / 2, before.y + before.height / 2);
      await player.mouse.down();
      await player.mouse.move(before.x + before.width / 2 + 40, before.y + before.height / 2 + 60, { steps: 5 });
      await player.mouse.up();
    }
    const after = await box.boundingBox();
    expect(after && before && after.y > before.y).toBe(true);
    await player.screenshot({ path: `${SHOTS}/portrait-crop.png` });
    await picker.locator("[data-action=use]").click();
    await expect.poll(() => gm.evaluate((id) => String(/** @type {any} */ (game).actors.get(id).img), heroId)).toContain("/portraits/");
    // the cut is a square picture of its own
    const size = await player.evaluate(async (id) => {
      const img = new Image();
      img.src = /** @type {any} */ (game).actors.get(id).img;
      await img.decode();
      return [img.naturalWidth, img.naturalHeight];
    }, heroId);
    expect(size).toEqual([400, 400]);

    // the GM gives the viewed scene its mood art from the Scenes sidebar; the hero's frame shows it
    const sceneId = await gm.evaluate(() => /** @type {any} */ (game).scenes.viewed.id);
    await gm.locator("#sidebar [data-tab=scenes]").first().click();
    await gm.locator(`.directory-item[data-entry-id="${sceneId}"]`).click({ button: "right" });
    await gm.locator("#context-menu li", { hasText: "Scene mood art" }).click();
    const mood = gm.locator(`#sots-extras-picker-scene-${sceneId}`);
    await expect(mood.locator(".sots-picker-band")).toContainText("Scene mood art");
    await mood.locator(".sots-picker-grid button").first().click();
    await gm.screenshot({ path: `${SHOTS}/picker-mood.png` });
    await mood.locator("[data-action=choose]").click();
    await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).getFlag("sots-extras", "moodArt") ?? "", sceneId)).toContain("/sots-extras/");
    await expect.poll(() => player.evaluate(() => getComputedStyle(/** @type {HTMLElement} */ (document.querySelector(".sots-extras.sots-hero:not(.sots-foe)"))).backgroundImage)).toContain("url(");

    // and picks an imported journal's header from the banners
    await gm.evaluate(() => /** @type {any} */ (game).journal.find((/** @type {any} */ j) => j.getFlag("sots-extras", "ribbon")).sheet.render(true));
    await gm.locator(".sots-journal .sots-journal-pick").click();
    const head = gm.locator("[id^=sots-extras-picker-journal-]");
    await expect(head.locator(".sots-picker-kind.is-on")).toHaveText("Banners");
    await head.locator(".sots-picker-grid button").first().click();
    await head.locator("[data-action=choose]").click();
    await expect(head).toHaveCount(0);
  } finally {
    await gm.evaluate(() => /** @type {any} */ (game).scenes.viewed?.unsetFlag("sots-extras", "moodArt"));
    await player.evaluate(() => {
      for (const app of /** @type {any} */ (foundry).applications.instances.values()) if (app.id?.startsWith?.("sots-extras-picker") || app.document) void app.close();
    });
    await cleanup(gm);
  }
});
