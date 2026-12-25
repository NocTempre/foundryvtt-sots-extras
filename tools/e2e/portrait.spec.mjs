/**
 * A player takes a face for their hero from art the GM imported (the user's
 * own Losing Face, named by SOTS_PDF_LF; skipped without it): the picker lists
 * only imported pictures, the square is moved onto the face, and the cut
 * becomes the hero's portrait, saved by the GM's client since a player may not
 * upload. The same picker sets an imported journal's header. Shots of the picker
 * and the cropping go to aia-tmp/shots/session. What it made is deleted after.
 * A journal made by hand opens at the page asked for, however late its banner loads.
 */
import { expect, test, toPageOf } from "./fixtures.mjs";
import { cleanup, importBook, pdf } from "./lf.mjs";

const SHOTS = "aia-tmp/shots/session";
const JOURNAL = "sots-extras late banner";
/** A banner that no other window has loaded already. */
const BANNER = "icons/svg/book.svg?late";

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
    await toPageOf(player.locator(".sots-portrait-img"));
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
    await gm.evaluate((img) => {
      const g = /** @type {any} */ (game);
      const page = g.journal.contents.flatMap((/** @type {any} */ j) => j.pages.contents).find((/** @type {any} */ p) => p.src === img);
      return g.settings.set("sots-extras", "stage", { shown: [page.uuid] });
    }, handout.path);
    await player.evaluate((id) => /** @type {any} */ (foundry).applications.instances.get(`sots-extras-picker-${id}`).render(), heroId);
    await picker.locator("[data-action=kind][data-use=handout]").click();
    await expect(picker.locator(".sots-picker-grid button")).toHaveCount(1);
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

test("a journal opens at the top of the page asked for, however late its banner loads", { tag: ["@antagonist.book-art.15"] }, async ({ gm }) => {
  /** @type {import("@playwright/test").Route[]} */
  const held = [];
  await gm.route(/book\.svg\?late/u, (route) => {
    held.push(route);
  });
  try {
    // every page in one scroll, as the button in the journal's sidebar shows them
    const page = await gm.evaluate(async ([name, ribbon]) => {
      const content = "<p>A line.</p>".repeat(60);
      const journal = await /** @type {any} */ (foundry).documents.JournalEntry.create({ name, flags: { "sots-extras": { adventure: "late", ribbon } }, pages: ["One", "Two", "Three"].map((n, i) => ({ name: n, type: "text", sort: i + 1, text: { content } })) });
      const [, two] = journal.pages.contents;
      await journal.sheet.render({ force: true, pageId: two.id, mode: journal.sheet.constructor.VIEW_MODES.MULTIPLE });
      return String(two.id);
    }, /** @type {const} */ ([JOURNAL, BANNER]));
    const sheet = gm.locator(".journal-entry.sots-journal");
    /** How far the page's top is below the header's foot. */
    const gap = () => sheet.evaluate((el, id) => Math.round(/** @type {HTMLElement} */ (el.querySelector(`.journal-entry-page[data-page-id="${id}"]`)).getBoundingClientRect().top - /** @type {HTMLElement} */ (el.querySelector(".journal-header")).getBoundingClientRect().bottom), page);
    // Foundry slides to the page: it has come to rest when two looks agree
    const slid = async () => {
      const first = await gap();
      await gm.waitForTimeout(250);
      return Math.abs(first - (await gap()));
    };
    await expect.poll(async () => (await gap()) < 200 && (await slid()) === 0).toBe(true);
    const before = await gap();
    expect(held.length).toBeGreaterThan(0);
    for (const route of held.splice(0)) await route.continue();
    await expect.poll(() => sheet.locator(".sots-journal-ribbon").evaluate((img) => img.clientHeight)).toBeGreaterThan(50);
    // the browser moves the page, if it does, with the frames after
    await gm.waitForTimeout(500);
    await gm.screenshot({ path: `${SHOTS}/late-banner.png` });
    expect(await gap(), "the page has not slid under the header").toBeGreaterThanOrEqual(Math.min(before, 0) - 2);
  } finally {
    for (const route of held) await route.abort();
    await gm.evaluate(async (name) => {
      for (const j of /** @type {any} */ (game).journal.filter((/** @type {any} */ x) => x.name === name)) {
        await j.sheet.close();
        await j.delete();
      }
    }, JOURNAL);
    await gm.unroute(/book\.svg\?late/u);
  }
});
