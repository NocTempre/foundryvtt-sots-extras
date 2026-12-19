/**
 * A scene's accent: the GM picks it in the scene's settings, and while that
 * scene is viewed each seat's hero sheet shows it as a band under the title
 * bar. Clearing it takes the band away. What it made is deleted after.
 */
import { expect, test } from "./fixtures.mjs";

const NAME = "sots-extras accent check";
const RED = "rgb(204, 51, 0)";
const NIGHT = "rgb(91, 127, 208)";

/**
 * The band under the open hero sheet's title bar.
 * @param {import("@playwright/test").Page} page
 */
const band = (page) => page.evaluate(() => {
  const header = document.querySelector(".sots-extras.sots-hero:not(.sots-foe) > .window-header");
  return header ? getComputedStyle(header).boxShadow : "no sheet";
});

test("the viewed scene's accent edges the hero sheet on every seat", async ({ gm, player }) => {
  const ids = await gm.evaluate(async (name) => {
    const g = /** @type {any} */ (game);
    for (const a of g.actors.filter((/** @type {any} */ x) => x.name === name)) await a.delete();
    for (const s of g.scenes.filter((/** @type {any} */ x) => x.name === name)) await s.delete();
    const was = g.scenes.active?.id ?? null;
    const scene = await /** @type {any} */ (foundry.documents.Scene).create({ name, tokenVision: false, navigation: false });
    await scene.activate();
    const pc = await /** @type {any} */ (foundry.documents.Actor).create({ name, type: "pc", ownership: { default: 3 } });
    return { was, scene: scene.id, pc: pc.id };
  }, NAME);
  try {
    for (const page of [gm, player]) {
      await expect.poll(() => page.evaluate((id) => /** @type {any} */ (canvas).ready && /** @type {any} */ (canvas).scene?.id === id, ids.scene), { timeout: 30_000 }).toBe(true);
      await page.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render({ force: true }), ids.pc);
      await expect(page.locator(".sots-extras.sots-hero:not(.sots-foe)")).toBeVisible();
      expect(await band(page)).toBe("none");
    }

    // the GM sets it by hand in the scene's settings
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).sheet.render({ force: true }), ids.scene);
    const config = gm.locator(`#SceneConfig-Scene-${ids.scene}`);
    await config.locator('[data-tab="basics"]').first().click();
    const field = config.locator(".sots-scene-accent color-picker input[type=text]");
    await field.fill("#cc3300");
    await field.press("Tab");
    await config.locator("button[type=submit]").click();
    await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).getFlag("sots-extras", "accent"), ids.scene)).toBe("#cc3300");
    for (const page of [gm, player]) await expect.poll(() => band(page)).toContain(RED);
    await player.locator(".sots-extras.sots-hero:not(.sots-foe) [data-action=tab]").first().click();

    // Night is ready-made: its button fills the picker, and the sheet and the scene screen take its colour on both seats
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).sheet.render({ force: true }), ids.scene);
    await config.locator('[data-tab="basics"]').first().click();
    await config.getByRole("button", { name: "Night", exact: true }).click();
    await expect(field).toHaveValue("#5b7fd0");
    await config.locator(".sots-scene-accent").screenshot({ path: "aia-tmp/shots/accent-field.png" });
    await config.locator("button[type=submit]").click();
    for (const page of [gm, player]) {
      await expect.poll(() => band(page)).toContain(NIGHT);
      await expect.poll(() => page.evaluate(() => {
        const el = document.createElement("div");
        el.className = "sots-extras sots-dashboard";
        document.body.append(el);
        const shadow = getComputedStyle(el).boxShadow;
        el.remove();
        return shadow;
      })).toContain(NIGHT);
    }
    await player.screenshot({ path: "aia-tmp/shots/accent-sheet.png" });

    // cleared, the band goes
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).unsetFlag("sots-extras", "accent"), ids.scene);
    for (const page of [gm, player]) await expect.poll(() => band(page)).toBe("none");
  } finally {
    await gm.evaluate(async ({ was, scene, pc }) => {
      const g = /** @type {any} */ (game);
      if (was) await g.scenes.get(was)?.activate();
      await g.scenes.get(scene)?.delete();
      await g.actors.get(pc)?.delete();
    }, ids);
  }
});
