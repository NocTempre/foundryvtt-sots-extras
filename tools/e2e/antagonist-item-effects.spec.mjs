/**
 * What someone who never saw the code expected of a piece of gear: cover goes
 * with the shield it was taken behind, two quick presses spend one use, and
 * Full Cover says what it costs. Made-up things; all it made is deleted.
 */
import { expect, quiet, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";

const gear = (/** @type {string} */ name, /** @type {string} */ categoryId, /** @type {any} */ fields, /** @type {any} */ row) => ({ name, type: "equipment", system: { categoryId, fields }, flags: { "sots-extras": { ranks: [{ from: "", to: "", n: 1, ...row }] } } });

test("cover ends with its shield, a use is spent once, and Full Cover says what it does", { tag: ["@antagonist.item-effects.3", "@antagonist.item-effects.10", "@antagonist.item-effects.18"] }, async ({ gm, player }) => {
  const ids = await stageFight(gm, player, "sots-extras antagonist item effects", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Athletics: 6, Health: 10, Morale: 8 }, system: { stats: { hitThreshold: 3 } } },
    { key: "hound", name: "Hound", type: "npc", system: { stats: { hitThreshold: 3 }, resources: { health: { min: -12, value: 9, max: 9 } } } },
  ]);
  const hero = ids.actors.hero;
  const sheet = player.locator(".sots-hero").first();
  const line = (/** @type {string} */ name) => sheet.locator("[data-gear]", { has: player.locator(`input[value="${name}"]`) });
  const cover = () => gm.evaluate((id) => Number(/** @type {any} */ (game).actors.get(id).flags["sots-extras"]?.now?.cover?.health ?? 0), hero);
  const drop = (/** @type {string} */ name) => player.evaluate(([id, n]) => /** @type {any} */ (game).actors.get(id).items.getName(n).delete(), /** @type {const} */ ([hero, name]));
  try {
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "rules", { coverMost: 3 }));
    await gm.evaluate(([id, items]) => /** @type {any} */ (game).actors.get(id).createEmbeddedDocuments("Item", items), /** @type {const} */ ([hero, [
      gear("Barrel top", "protective", { meets: true }, { kind: "opens", what: "cover" }),
      gear("Spare lid", "protective", { meets: true }, { kind: "opens", what: "cover" }),
      gear("Last jar", "general", { uses: 1 }, { kind: "opens", what: "burn" }),
    ]]));
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render({ force: true, position: { left: 60, top: 10, width: 900, height: 740 } }), hero);
    await sheet.locator("[data-action=tab][data-tab=inventory]").first().click();

    // what it costs is said where it is set
    const box = line("Barrel top").locator(".sots-does", { hasText: "Full Cover" });
    await expect.soft(box).toHaveAttribute("data-tooltip", /your own attacks/u);

    // another shield going changes nothing; the one it was taken behind takes it along
    await line("Barrel top").locator("[data-action=cover]").nth(2).click();
    await expect.poll(cover).toBe(3);
    await drop("Spare lid");
    await expect(line("Spare lid")).toHaveCount(0);
    await expect(line("Barrel top").locator("[data-action=cover].filled")).toHaveCount(3);
    await drop("Barrel top");
    await expect.poll(cover).toBe(0);

    // two presses at once: one use, one card
    await line("Last jar").locator("[data-action=use][data-row]").dblclick();
    await expect(gm.locator(".sots-hazard-dialog")).toBeVisible();
    await gm.locator('.sots-hazard-dialog [data-action="close"]').first().click();
    await quiet();
    await expect(gm.locator("#sidebar .chat-message", { hasText: "Last jar" })).toHaveCount(1);
    await expect(gm.locator(".sots-hazard-dialog")).toHaveCount(0);
  } finally {
    await strikeFight(gm, player, ids);
  }
});
