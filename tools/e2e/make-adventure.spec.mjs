/**
 * A journal made an adventure from Foundry's own menu gets its title scene,
 * which leads to the first scene put in the adventure afterwards. Invented
 * names; all it made is deleted.
 */
import { expect, test } from "./fixtures.mjs";
import { clearMade } from "./made.mjs";

const NAME = "sots-extras menu adventure";

test("a journal used as an adventure opens on a title scene", async ({ gm, player }) => {
  await gm.evaluate((name) => /** @type {any} */ (foundry).documents.JournalEntry.create({ name }), NAME);
  const scenes = () => gm.evaluate((name) => {
    const g = /** @type {any} */ (game);
    const j = g.journal.getName(name);
    return g.scenes.map((/** @type {any} */ s) => s.getFlag("sots-extras", "adventure")).filter((/** @type {any} */ a) => a?.journal === j.id).map((/** @type {any} */ a) => ({ n: a.n, outs: a.outs })).sort((/** @type {any} */ a, /** @type {any} */ b) => a.n - b.n);
  }, NAME);
  try {
    await gm.evaluate(() => {
      const ui = /** @type {any} */ (globalThis).ui;
      ui.sidebar.expand?.();
      ui.sidebar.changeTab("journal", "primary");
    });
    await gm.locator("#journal [data-entry-id]", { hasText: NAME }).click({ button: "right" });
    await gm.locator("#context-menu .context-item", { hasText: "Use as an adventure" }).click();
    await expect.poll(scenes).toEqual([{ n: 0, outs: [] }]);
    await gm.evaluate(async (name) => {
      const { newScene } = await import(new URL("/modules/sots-extras/scripts/adventure/scene-edit.mjs", location.href).href);
      await newScene(/** @type {any} */ (game).journal.getName(name));
    }, NAME);
    await expect.poll(scenes).toEqual([{ n: 0, outs: [1] }, { n: 1, outs: [] }]);
  } finally {
    // Foundry logs an error for a scene deleted while a seat still draws it
    for (const page of [gm, player]) {
      await page.waitForFunction(() => {
        const { canvas, game: g } = /** @type {any} */ (globalThis);
        return !canvas.loading && (!g.scenes.active || (canvas.ready && canvas.scene?.id === g.scenes.active.id));
      }, null, { timeout: 30_000 });
    }
    await clearMade(gm, NAME);
  }
});
