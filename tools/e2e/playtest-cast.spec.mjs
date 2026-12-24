/**
 * Who is in the scene, by hand on the screen's bottom bar: a foe and a hero
 * dragged on from the sidebar and taken off with their ✕. On a small adventure
 * made up here, deleted after.
 */
import { expect, test } from "./fixtures.mjs";
import { asParty, clearMade, makeAdventure } from "./made.mjs";

const NAME = "sots-extras cast adventure";
const [HERO, FOE] = ["sots-extras cast hero", "sots-extras cast foe"];

test("the GM drags a foe and a hero onto the scene's bar, and takes them off", async ({ gm, player }) => {
  const was = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return { stage: g.settings.get("sots-extras", "stage"), active: g.scenes.active?.id };
  });
  let leave = () => Promise.resolve();
  try {
    for (const who of [HERO, FOE]) await clearMade(gm, NAME, who);
    const made = await makeAdventure(gm, NAME, [{ n: 1, title: "Made-up quay", clues: [] }, { n: 2, title: "Made-up attic", clues: [] }]);
    await gm.evaluate(async ([hero, foe]) => {
      await /** @type {any} */ (foundry).documents.Actor.create({ name: hero, type: "pc" });
      await /** @type {any} */ (foundry).documents.Actor.create({ name: foe, type: "npc" });
    }, /** @type {const} */ ([HERO, FOE]));
    // out of the party to begin with
    leave = await asParty(gm, []);
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).activate(), made.scenes[0]);
    const bar = gm.locator(".sots-dashboard [data-sots-region=cast]");
    const [foes, heroes] = [bar.locator(".sots-screen-tile:not(.is-hero)"), bar.locator(".sots-screen-tile.is-hero")];
    await expect(gm.locator(".sots-dashboard .sots-screen")).toHaveAttribute("data-n", "1");
    await gm.waitForFunction((id) => {
      const c = /** @type {any} */ (globalThis).canvas;
      return c.ready && c.scene?.id === id;
    }, made.scenes[0]);
    await gm.evaluate(() => {
      const ui = /** @type {any} */ (globalThis).ui;
      ui.sidebar.toggleExpanded(true);
      ui.sidebar.changeTab("actors", "primary");
    });
    const entry = (/** @type {string} */ name) => gm.locator("#actors .directory-item", { hasText: name });
    const on = (/** @type {import("@playwright/test").Locator} */ cards, /** @type {string} */ name) => cards.filter({ hasText: name });
    const theirs = player.locator(".sots-dashboard .sots-screen-tile");
    await expect(on(heroes, HERO)).toHaveCount(0);

    await entry(FOE).dragTo(bar);
    await expect(on(foes, FOE)).toHaveCount(1);
    await entry(HERO).dragTo(bar);
    await expect(on(heroes, HERO)).toHaveCount(1);
    // the player's bar gains the hero, and not the foe the GM has yet to show
    await expect(on(theirs, HERO)).toHaveCount(1);
    await expect(on(theirs, FOE)).toHaveCount(0);
    await gm.screenshot({ path: "aia-tmp/shots/cast-bar.png" });
    await on(foes, FOE).locator("[data-action=eye]").click();
    await expect(on(theirs, FOE)).toHaveCount(1);

    // the foe is this scene's alone; the hero goes with the table
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).activate(), made.scenes[1]);
    await expect(gm.locator(".sots-dashboard .sots-screen")).toHaveAttribute("data-n", "2");
    await expect(on(heroes, HERO)).toHaveCount(1);
    await expect(on(foes, FOE)).toHaveCount(0);
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).activate(), made.scenes[0]);
    await expect(on(foes, FOE)).toHaveCount(1);

    await on(foes, FOE).locator(".sots-screen-unlist").click();
    await expect(on(foes, FOE)).toHaveCount(0);
    await on(heroes, HERO).locator(".sots-screen-unlist").click();
    await expect(on(heroes, HERO)).toHaveCount(0);
    // the hero sits out this scene, and no other
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).activate(), made.scenes[1]);
    await expect(on(heroes, HERO)).toHaveCount(1);
    // off the bar, both stay in the world
    expect(await gm.evaluate((names) => names.map((n) => Boolean(/** @type {any} */ (game).actors.getName(n))), [HERO, FOE])).toEqual([true, true]);
  } finally {
    await leave();
    for (const who of [HERO, FOE]) await clearMade(gm, NAME, who);
    await gm.evaluate(async (w) => {
      const g = /** @type {any} */ (game);
      await g.scenes.get(w.active)?.activate();
      await g.settings.set("sots-extras", "stage", w.stage);
    }, was);
  }
});
