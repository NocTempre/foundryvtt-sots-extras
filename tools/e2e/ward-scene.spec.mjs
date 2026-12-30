/**
 * A ward with no fight on: woven from the Forgotten Lore window over the
 * heroes of the scene, drawn on against a fall, its uses the GM's to set on
 * the sheet, still there once a fight has come and gone, and over with the
 * scene. Made-up values; all it made is deleted.
 */
import fs from "node:fs";
import { expect, test, toTab } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";

const SHOTS = "aia-tmp/shots/ward-scene";
const RULES = { wardDivisor: 2, tables: { wards: [{ uses: 2, band: null, most: null }] } };

test("a ward lasts for the scene, in a fight or out of one", { tag: ["@core.76.2"] }, async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const ids = await stageFight(gm, player, "sots-extras ward scene", [
    { key: "hero", name: "Bram", type: "pc", own: true, abilities: { "Forgotten Lore": 2, "Athletics": 1 } },
  ]);
  const hero = ids.actors.hero;
  const left = () => gm.evaluate((id) => Object.values(/** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "wards") ?? {}).map((/** @type {any} */ w) => w.left), hero);
  const fall = () => gm.evaluate(async (id) => {
    const { postHarm } = await import(new URL("/modules/sots-extras/scripts/rules/harm.mjs", location.href).href);
    await postHarm({ name: "A made-up fall", formula: "6", on: /** @type {any} */ (game).actors.get(id), track: "health" });
  }, hero);
  try {
    const open = () => player.evaluate(async (id) => {
      const { spendInvestigative } = await import(new URL("/modules/sots-extras/scripts/sheet/spend-board.mjs", location.href).href);
      void spendInvestigative(/** @type {any} */ (game).actors.get(id).items.getName("Forgotten Lore"), { board: true });
    }, hero);
    const board = player.locator(".sots-roll-dialog");
    // with no wards in the rules, none is offered
    await open();
    await expect(board.locator("button[data-action=ok]")).toBeVisible();
    await expect(board.locator("button[data-action=ward]")).toHaveCount(0);
    await board.locator("[data-action=close]").first().click();
    await expect(board).toHaveCount(0);
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), RULES);
    await expect.poll(() => player.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules").wardDivisor)).toBe(2);
    // the fight is over before the ward is woven
    await gm.evaluate((id) => /** @type {any} */ (game).combats.get(id).delete(), ids.combat);
    await expect.poll(() => player.evaluate(() => /** @type {any} */ (game).combat?.started ?? false)).toBe(false);
    await open();
    const button = board.locator("button[data-action=ward]");
    await expect(button).toHaveText("Weave a ward");
    // off the corner, where closing the last window left a tooltip
    await button.hover();
    await expect(player.locator("#tooltip.active", { hasText: "Close Window" })).toHaveCount(0);
    await player.screenshot({ path: `${SHOTS}/board.png` });
    await button.click();
    const weave = player.locator(".sots-ward-dialog");
    await expect(weave.locator(`[name=who][value="Actor.${hero}"]`)).toBeChecked();
    await expect(weave.locator("[name=points] option")).toHaveText(["1: everyone chosen, uses 2"]);
    await player.screenshot({ path: `${SHOTS}/weave.png` });
    await weave.locator("button[data-action=ok]").click();
    await expect.poll(left).toEqual([2]);

    // a fall is a source of damage as good as any blow
    await fall();
    const hurt = player.locator("#sidebar .chat-message").last();
    await expect(hurt.locator("[data-ward]")).toHaveText("With the ward: 3 to Health");
    await hurt.locator("[data-ward]").click();
    await expect.poll(left).toEqual([1]);

    // the uses left are on the sheet: the GM types them over, a player reads them
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render({ force: true }), hero);
    const line = (/** @type {import("@playwright/test").Page} */ page) => page.locator(".sots-in-effect [data-entry^='ward.']").first();
    const sheet = ".sots-hero:not(.sots-foe)";
    await toTab(gm.locator(sheet), "general");
    await line(gm).locator("input").fill("3");
    await line(gm).locator("input").press("Tab");
    await expect.poll(left).toEqual([3]);
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render({ force: true }), hero);
    await toTab(player.locator(sheet), "general");
    await expect(line(player)).toContainText(/Ward by .+, uses left: 3/u);
    await expect(line(player).locator("input, button")).toHaveCount(0);
    await gm.locator(".sots-in-effect", { has: gm.locator("[data-entry^='ward.']") }).first().screenshot({ path: `${SHOTS}/sheet.png` });

    // a fight comes and goes, and the ward stands
    await gm.evaluate(async (id) => {
      const combat = await /** @type {any} */ (globalThis).CONFIG.Combat.documentClass.create({ active: true });
      await combat.createEmbeddedDocuments("Combatant", [{ actorId: id }]);
      await combat.startCombat();
      await combat.delete();
    }, hero);
    expect(await left()).toEqual([3]);
    // the scene ends, and the ward with it
    await gm.evaluate(() => /** @type {any} */ (Hooks).callAll("sots-extras.over", ["scene"]));
    await expect.poll(left).toEqual([]);
    await expect(line(player)).toHaveCount(0);
  } finally {
    await strikeFight(gm, player, ids);
  }
});
