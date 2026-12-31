/**
 * The whole adventure, played from its first scene to its last over an
 * imported Losing Face (the user's own PDF, named by SOTS_PDF_LF; skipped
 * without it). The GM and a player with a pregen go through every scene on the
 * scene screen: each handout and line to read is shown, each person of the
 * scene speaks, every beat is stepped through, every clue is found, and every
 * scene's foe is fought: the player hits it, the turn passes to it and back,
 * the GM marks it defeated and its Refresh tokens reach the party. Then the
 * table moves on, with no core clue owed. Both seats are checked in every
 * scene. One liberty: the hero's Warfare is high enough that no die can miss.
 * What it made is deleted and the world put back after.
 */
import { expect, test } from "./fixtures.mjs";
import { haveBook } from "./books.mjs";
import { cleanup, pdf } from "./lf.mjs";
import { playThrough } from "./play-book.mjs";

/** @typedef {import("@playwright/test").Page} Page */
// each scene on both seats, for review beside the design (local only)
const SHOTS = "aia-tmp/shots/play-lf";

/**
 * The title scene: its questions, answered by the GM and read by the player, over the heroes' portraits.
 * @param {Page} gm
 * @param {Page} player
 */
async function opening(gm, player) {
  // the GM activates it, as at the start of a session: both seats see the cover behind it
  await gm.evaluate(() => /** @type {any} */ (game).scenes.find((/** @type {any} */ s) => s.getFlag("sots-extras", "adventure")?.book === "lf" && s.getFlag("sots-extras", "adventure")?.n === 0).activate());
  for (const page of [gm, player]) {
    await expect.poll(() => page.evaluate(() => {
      const c = /** @type {any} */ (globalThis).canvas;
      return c?.ready && !c.loading ? String(c.level?.background?.src ?? "") : "";
    }), { timeout: 30_000 }).toMatch(/lf-art1\.webp/u);
  }
  // the table answers the book's questions before the first scene: the GM or a player writes the answer, every seat reads it
  const card = gm.locator("#sots-extras-dashboard .sots-screen-opening");
  await expect(card.locator(".sots-screen-questions li")).toHaveCount(8);
  const asked = (/** @type {import("@playwright/test").Locator} */ list, /** @type {number} */ i) => list.locator(".sots-screen-questions li").nth(i);
  await asked(card, 0).locator("textarea[data-answer]").fill("Late autumn, the canals half frozen");
  await asked(card, 0).locator("textarea[data-answer]").blur();
  const seen = player.locator("#sots-extras-dashboard .sots-screen-opening");
  await expect(asked(seen, 0).locator("textarea[data-answer]")).toHaveValue("Late autumn, the canals half frozen");
  await expect(asked(seen, 1).locator(".sots-answer")).toHaveClass(/is-blank/u);
  await asked(seen, 1).locator("textarea[data-answer]").fill("Nobody dares");
  await asked(seen, 1).locator("textarea[data-answer]").blur();
  await expect(asked(card, 1).locator("textarea[data-answer]")).toHaveValue("Nobody dares");
  // the heroes line up along its foot, as portraits
  await expect(player.locator("#sots-extras-dashboard .sots-screen-foot.is-opening .sots-screen-tile.is-hero").first()).toBeVisible();
  for (const [page, who] of /** @type {const} */ ([[gm, "gm"], [player, "player"]])) {
    // only the screen in the shots: a window the seat has open, such as the player's own settings, is closed
    await page.evaluate(() => Promise.all([.../** @type {any} */ (foundry).applications.instances.values()].filter((app) => app.id !== "sots-extras-dashboard" && app.rendered && app.options.window?.frame !== false && app.window?.header).map((app) => app.close())));
    await page.evaluate(() => /** @type {any} */ (globalThis).ui.notifications?.clear());
    await page.screenshot({ path: `${SHOTS}/scene-0-${who}.png` });
  }
}

test("Losing Face plays from its first scene to its last", { tag: ["@lf.10.1", "@lf.18.1", "@lf.30.1"] }, async ({ gm, player, steps }) => {
  test.skip(!pdf, "SOTS_PDF_LF names the user's own Losing Face PDF");
  test.setTimeout(900_000);
  await cleanup(gm);
  try {
    const { free, shown } = await playThrough({ gm, player, steps }, { adventure: "lf", scenes: 6, heroes: ["lf.hero1"] }, { bands: true, opening, bring: () => haveBook(gm) });
    expect(shown).toBeGreaterThan(0);
    expect(free, "leads anyone sees are nobody's own").toBeGreaterThan(0);
  } finally {
    await cleanup(gm);
  }
});
