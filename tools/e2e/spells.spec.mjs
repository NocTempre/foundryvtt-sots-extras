/**
 * A spell of a sorcerer's own: against nobody it takes its Corruption and says
 * what it does; against someone it opens the Sorcery test with its words as the
 * Maneuver and its points picked, all of it still to change. Invented names
 * and numbers; all it made is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";

const RULES = { internalBase: 1, internalStep: 1, externalBase: 1, externalStep: 1, externalLoss: 2, attackSpendBonus: 3, maneuverLoss: 2 };

test("a spell of the hero's own, with nobody to resist it and against someone", { tag: ["@core.74.7", "@core.115.10", "@core.116.6", "@core.120.8"] }, async ({ gm, player }) => {
  fs.mkdirSync("aia-tmp/shots/spells", { recursive: true });
  const ids = await stageFight(gm, player, "sots-extras spell check", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Sorcery: 6, Corruption: 4 } },
    { key: "foe", name: "Foe", type: "npc", system: { stats: { hitThreshold: 4, moraleThreshold: 5 }, resources: { health: { value: 8, max: 8 }, morale: { value: 8, max: 8 } } } },
  ]);
  try {
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), RULES);
    const pool = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Corruption").system.pool, ids.actors.hero);
    const spend = () => {
      void player.evaluate(async (id) => {
        const { spendInvestigative } = await import(new URL("/modules/sots-extras/scripts/sheet/spend-board.mjs", location.href).href);
        void spendInvestigative(/** @type {any} */ (game).actors.get(id).items.getName("Corruption"));
      }, ids.actors.hero);
    };
    const dialog = player.locator(".sots-roll-dialog").last();

    spend();
    await dialog.locator("button[data-action=spell]").click();
    await dialog.locator("[name=effect]").fill("The lock rusts through.");
    await dialog.locator("[name=takes]").fill("An hour of quiet.");
    await dialog.locator("[name=points]").fill("2");
    await dialog.locator("[name=against]").uncheck();
    await expect(dialog.locator("[name=partial]")).toBeHidden();
    await dialog.locator("button[data-action=ok]").click();
    const card = player.locator("#sidebar .chat-message", { hasText: "The lock rusts through." });
    await expect(card).toContainText("An hour of quiet.");
    await expect(card).toContainText("2 Corruption");
    await expect.poll(pool).toBe(2);
    await expect(player.locator(".sots-roll-dialog")).toHaveCount(0);

    await player.evaluate((uuid) => /** @type {any} */ (globalThis).fromUuidSync(uuid).object.setTarget(true, { releaseOthers: true }), ids.tokens.foe);
    spend();
    await dialog.locator("button[data-action=spell]").click();
    await expect(dialog.locator("[name=against]")).toBeChecked();
    await dialog.locator("[name=effect]").fill("Their boots root to the floor.");
    await dialog.locator("[name=partial]").fill("They stumble.");
    await dialog.locator("[name=points]").fill("2");
    await player.screenshot({ path: "aia-tmp/shots/spells/spell.png" });
    await dialog.locator("button[data-action=ok]").click();
    // the test opens with the spell filled in, and nothing is paid yet
    await expect(dialog.locator("[name=maneuver]")).toHaveValue(/Their boots root to the floor\..*They stumble\./u);
    await expect(dialog.locator("[name=point] option:checked")).toHaveText(/Corruption ×2/u);
    const [difficulty, final] = [Number(await dialog.locator("[name=difficulty]").inputValue()), Number(await dialog.locator("[name=final]").inputValue())];
    expect(difficulty).toBeGreaterThan(1);
    // two points at three each, and never below 1
    expect(final).toBe(Math.max(1, difficulty - 6));
    expect(await pool()).toBe(2);
    await player.screenshot({ path: "aia-tmp/shots/spells/test.png" });
    await dialog.locator("button[data-action=ok]").click();
    await expect(player.locator("#sidebar .chat-message", { hasText: "Their boots root to the floor." }).last()).toBeVisible();
    await expect.poll(pool).toBe(0);
  } finally {
    await strikeFight(gm, player, ids);
  }
});
