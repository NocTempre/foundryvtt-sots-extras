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
  const was = await gm.evaluate(() => { const g = /** @type {any} */ (game); return { stage: g.settings.get("sots-extras", "stage"), active: g.scenes.active?.id }; });
  let leave = async () => {};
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
    const [foes, heroes] = [bar.locator(".sots-dashboard-foes"), bar.locator(".sots-screen-heroes")];
    await expect(gm.locator(".sots-dashboard .sots-screen")).toHaveAttribute("data-n", "1");
    await gm.waitForFunction((id) => { const c = /** @type {any} */ (globalThis).canvas; return c.ready && c.scene?.id === id; }, made.scenes[0]);
    await gm.evaluate(() => { const ui = /** @type {any} */ (globalThis).ui; ui.sidebar.toggleExpanded(true); ui.sidebar.changeTab("actors", "primary"); });
    const entry = (/** @type {string} */ name) => gm.locator("#actors .directory-item", { hasText: name });
    await expect(heroes).not.toContainText(HERO);

    await entry(FOE).dragTo(foes);
    await expect(foes).toContainText(FOE);
    await entry(HERO).dragTo(heroes);
    await expect(heroes).toContainText(HERO);
    // the player's bar gains the hero, and not the foe the GM has yet to show
    await expect(player.locator(".sots-dashboard .sots-screen-heroes")).toContainText(HERO);
    await expect(player.locator(".sots-dashboard .sots-dashboard-foes")).not.toContainText(FOE);
    await gm.screenshot({ path: "aia-tmp/shots/cast-bar.png" });

    // the foe is this scene's alone; the hero goes with the table
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).activate(), made.scenes[1]);
    await expect(gm.locator(".sots-dashboard .sots-screen")).toHaveAttribute("data-n", "2");
    await expect(heroes).toContainText(HERO);
    await expect(foes).not.toContainText(FOE);
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).activate(), made.scenes[0]);
    await expect(foes).toContainText(FOE);

    await foes.locator("li", { hasText: FOE }).locator(".sots-screen-unlist").click();
    await expect(foes).not.toContainText(FOE);
    await heroes.locator("li", { hasText: HERO }).locator(".sots-screen-unlist").click();
    await expect(heroes).not.toContainText(HERO);
    // off the bar, both stay in the world
    expect(await gm.evaluate((names) => names.map((n) => Boolean(/** @type {any} */ (game).actors.getName(n))), [HERO, FOE])).toEqual([true, true]);
  } finally {
    await leave();
    for (const who of [HERO, FOE]) await clearMade(gm, NAME, who);
    await gm.evaluate(async (w) => { const g = /** @type {any} */ (game); await g.scenes.get(w.active)?.activate(); await g.settings.set("sots-extras", "stage", w.stage); }, was);
  }
});
