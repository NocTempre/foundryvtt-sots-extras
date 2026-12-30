/**
 * Points that go with no roll: a charge the GM names and the party pays, a
 * hero's Wealth spent on a thing and turned into points, and a curse that
 * costs a dying sorcerer their life. Invented names and numbers; all it made
 * is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";

const RULES = {
  internalBase: 1, internalStep: 1, externalBase: 1, externalStep: 1, externalLoss: 2, wealthPoints: 4, buildGeneral: 30,
  tables: {
    lifestyle: [{ name: "Threadbare", cost: 1, repute: -2 }, { name: "Plain", cost: 2, repute: 0 }, { name: "Gilded", cost: 3, repute: 1 }],
    curse: [{ name: "In the dark", points: -1 }, { name: "A last breath", points: 3, dies: true }],
  },
};

test("a charge is paid between heroes, and a death curse ends its caster", { tag: ["@core.57.6", "@core.94.4", "@core.124.3", "@core.125.8"] }, async ({ gm, player }) => {
  fs.mkdirSync("aia-tmp/shots/spending", { recursive: true });
  const ids = await stageFight(gm, player, "sots-extras spending check", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Athletics: 6, Corruption: 2 }, flags: { "sots-extras": { sheet: { wealth: 5 } } } },
  ]);
  const was = await player.evaluate(() => /** @type {any} */ (game).user.character?.id ?? null);
  try {
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), RULES);
    await player.evaluate((id) => /** @type {any} */ (game).user.update({ character: id }), ids.actors.hero);
    const hero = () => gm.evaluate((id) => {
      const a = /** @type {any} */ (game).actors.get(id);
      return { athletics: a.items.getName("Athletics").system.pool, wealth: Number(a.getFlag("sots-extras", "sheet").wealth), dead: a.statuses.has(/** @type {any} */ (globalThis).CONFIG.specialStatusEffects.DEFEATED) };
    }, ids.actors.hero);
    const load = (/** @type {import("@playwright/test").Page} */ page, /** @type {string} */ call) => {
      void page.evaluate(async ([c, id]) => {
        const m = await import(new URL("/modules/sots-extras/scripts/rules/spending.mjs", location.href).href);
        const curses = await import(new URL("/modules/sots-extras/scripts/rules/curses.mjs", location.href).href);
        if (c === "charge") void m.openCharge();
        else void curses.castCurse(/** @type {any} */ (game).actors.get(id).items.getName("Corruption"));
      }, /** @type {const} */ ([call, ids.actors.hero]));
    };

    // the tool is on the GM's rail, not the player's
    const tools = (/** @type {import("@playwright/test").Page} */ page) => page.evaluate(() => Object.keys(/** @type {any} */ (globalThis).ui.controls.controls.sotsRun?.tools ?? {}));
    expect(await tools(gm)).toContain("charge");
    expect(await tools(player)).not.toContain("charge");
    load(gm, "charge");
    const ask = gm.locator(".sots-roll-dialog");
    await ask.locator("[name=what]").fill("Over the wall");
    await ask.locator("[name=ability]").fill("Athletics");
    await ask.locator("[name=need]").fill("5");
    await gm.screenshot({ path: "aia-tmp/shots/spending/charge-ask.png" });
    await ask.locator("button[data-action=ok]").click();
    const card = player.locator("#sidebar .chat-message", { hasText: "Over the wall" });
    const dialog = player.locator(".sots-roll-dialog");
    // the points owed are filled in, and the player types fewer
    await card.locator("[data-sots-charge]").click();
    await expect(dialog.locator("[name=n]")).toHaveValue("5");
    await dialog.locator("[name=n]").fill("3");
    await dialog.locator("button[data-action=ok]").click();
    await expect(card.locator("[data-sots-charge]")).toHaveText("Pay (2 left)");
    expect((await hero()).athletics).toBe(3);
    await expect(dialog).toHaveCount(0);
    await card.locator("[data-sots-charge]").click();
    await dialog.locator("button[data-action=ok]").click();
    await expect(card.locator("[data-sots-charge]")).toBeDisabled();
    expect((await hero()).athletics).toBe(1);
    await player.screenshot({ path: "aia-tmp/shots/spending/charge.png" });
    await expect(dialog).toHaveCount(0);

    // a sorcerer who is well has no death curse; one past 0 Health and awake does
    load(player, "curse");
    await expect(dialog.locator("[name=when]")).toHaveCount(1);
    await dialog.locator("[data-action=close]").click();
    await expect(dialog).toHaveCount(0);
    await gm.evaluate(async (id) => {
      const a = /** @type {any} */ (game).actors.get(id);
      await a.items.find((/** @type {any} */ i) => i.system.linkToResource && i.system.resourceId === "health").update({ "system.pool": -1 });
    }, ids.actors.hero);
    await expect.poll(() => player.evaluate((id) => /** @type {any} */ (game).actors.get(id).system.resources.health.value, ids.actors.hero)).toBe(-1);
    load(player, "curse");
    await dialog.locator("label", { hasText: "A last breath" }).locator("input").check();
    await expect(dialog.locator("[name=power]")).toHaveValue("5");
    await dialog.locator("[name=effect]").fill("No fire warms you.");
    await player.screenshot({ path: "aia-tmp/shots/spending/death-curse.png" });
    await dialog.locator("button[data-action=ok]").click();
    await expect(player.locator("#sidebar .chat-message", { hasText: "No fire warms you." })).toContainText("life");
    await expect.poll(async () => (await hero()).dead).toBe(true);
  } finally {
    await player.evaluate((id) => /** @type {any} */ (game).user.update({ character: id }), was);
    await strikeFight(gm, player, ids);
  }
});
