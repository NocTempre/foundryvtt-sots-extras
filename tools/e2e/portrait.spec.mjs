/**
 * A player takes a face for their hero from art the GM imported (the user's
 * own Losing Face, named by SOTS_PDF_LF; skipped without it): the picker lists
 * only imported pictures, the square is moved onto the face, and the cut
 * becomes the hero's portrait, saved by the GM's client since a player may not
 * upload. The same picker sets an imported journal's header. Shots of the picker
 * and the cropping go to aia-tmp/shots/session. What it made is deleted after.
 */
import { expect, penOn, test, toPageOf } from "./fixtures.mjs";
import { haveBook } from "./books.mjs";
import { cleanup, pdf } from "./lf.mjs";

const SHOTS = "aia-tmp/shots/session";

test("a player cuts their hero's portrait from an imported picture", async ({ gm, player }) => {
  test.skip(!pdf, "SOTS_PDF_LF names the user's own Losing Face PDF");
  test.setTimeout(240_000);
  const playerId = await player.evaluate(() => /** @type {any} */ (game).user.id);
  await cleanup(gm);
  try {
    await haveBook(gm);
    const heroId = await gm.evaluate(async (id) => {
      const g = /** @type {any} */ (game);
      const pc = g.actors.find((/** @type {any} */ a) => a.type === "pc" && a.getFlag("sots-extras", "import")?.book === "lf");
      await pc.update({ [`ownership.${id}`]: 3 });
      return pc.id;
    }, playerId);
    // a player may not upload: the GM's client saves the cut
    expect(await player.evaluate(() => /** @type {any} */ (game).user.can("FILES_UPLOAD"))).toBe(false);
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render(true), heroId);
    await toPageOf(player.locator(".sots-portrait-img"));
    await player.locator(".sots-portrait-img").click();
    const picker = player.locator(`#sots-extras-picker-${heroId}`);
    await expect(picker.locator(".sots-picker-grid button").first()).toBeVisible();
    // a player is offered the portraits alone: any other picture could give the adventure away, a handout shown to the table too
    const library = await player.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "library"));
    const portraits = library.filter((/** @type {any} */ e) => e.use === "foe").map((/** @type {any} */ e) => String(e.path)).sort();
    expect(portraits.length).toBeGreaterThan(0);
    const offered = () => picker.locator(".sots-picker-thumb").evaluateAll((all) => all.map((b) => String(/** @type {HTMLElement} */ (b).dataset.path)).sort());
    expect(await offered()).toEqual(portraits);
    // each is a square cut from the top, where the face is
    const face = picker.locator(".sots-picker-grid img").first();
    await expect(face).toHaveCSS("object-position", "50% 0%");
    expect(await face.evaluate((el) => el.clientWidth / el.clientHeight)).toBeCloseTo(1, 1);
    await picker.screenshot({ path: "aia-tmp/shots/whole-pages/player-portraits.png" });
    const handout = library.find((/** @type {any} */ e) => e.use === "handout");
    await gm.evaluate((img) => {
      const g = /** @type {any} */ (game);
      const page = g.journal.contents.flatMap((/** @type {any} */ j) => j.pages.contents).find((/** @type {any} */ p) => p.src === img);
      return g.settings.set("sots-extras", "stage", { shown: [page.uuid] });
    }, handout.path);
    await player.evaluate((id) => /** @type {any} */ (foundry).applications.instances.get(`sots-extras-picker-${id}`).render(), heroId);
    expect(await offered()).toEqual(portraits);
    await picker.locator(".sots-picker-grid button").first().click();
    await expect(picker.locator(".sots-picker-grid button").first()).toHaveClass(/is-on/u);
    await picker.locator("[data-action=choose]").click();
    const box = picker.locator(".sots-crop-box");
    await expect(box).toBeVisible();
    // the square is cut to the picture once it has loaded
    await expect(picker.locator("input[name=size]")).toHaveAttribute("max", /\d/u);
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

    // and picks an imported journal's header from the banners
    await gm.evaluate(() => /** @type {any} */ (game).journal.find((/** @type {any} */ j) => j.getFlag("sots-extras", "ribbon")).sheet.render(true));
    await penOn(gm.locator(".sots-journal"));
    await gm.locator(".sots-journal .sots-journal-pick").click();
    const head = gm.locator("[id^=sots-extras-picker-journal-]");
    await expect(head.locator(".sots-picker-kind.is-on")).toHaveText("Banners");
    await head.locator(".sots-picker-grid button").first().click();
    await head.locator("[data-action=choose]").click();
    await expect(head).toHaveCount(0);
  } finally {
    await player.evaluate(() => {
      for (const app of /** @type {any} */ (foundry).applications.instances.values()) if (app.id?.startsWith?.("sots-extras-picker") || app.document) void app.close();
    });
    await cleanup(gm);
  }
});
