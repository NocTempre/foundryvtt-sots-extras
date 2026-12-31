/**
 * Attacking with no ranks: the damage it costs, filled in where the attack and
 * the damage are asked, the turn only the GM may give, and a best thing in
 * life that sets both aside for a round. Invented names and numbers.
 */
import fs from "node:fs";
import { expect, test, toTab } from "./fixtures.mjs";
import { aimAt, stageFight, strikeFight } from "./fight-stage.mjs";

const SHOTS = "aia-tmp/shots/unrated";

test("a hero with no ranks attacks at a loss, and goes when the GM says", { tag: ["@core.36.3", "@core.66.4", "@core.70.4", "@core.70.6", "@core.70.7"] }, async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const ids = await stageFight(gm, player, "sots-extras unrated", [
    { key: "able", name: "Able", type: "pc", own: true, abilities: { Warfare: 3, Sway: 3 } },
    { key: "green", name: "Green", type: "pc", own: true },
    { key: "brute", name: "brute", type: "npc", system: { stats: { hitThreshold: 1 }, resources: { health: { min: -12, value: 30, max: 30 } } } },
  ]);
  const dialog = player.locator(".sots-roll-dialog");
  const last = player.locator("#sidebar .chat-message").last();
  const attack = (/** @type {string} */ ability) => player.evaluate(async ([id, name]) => {
    const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href);
    void rollTest(/** @type {any} */ (game).actors.get(id).items.getName(name), { board: true });
  }, /** @type {const} */ ([ids.actors.green, ability]));
  const go = async () => {
    await dialog.locator("button[data-action=ok]").click();
    await expect(dialog).toHaveCount(0);
  };
  const card = () => gm.evaluate(() => /** @type {any} */ (game).messages.contents.at(-1)?.getFlag("sots-extras", "card") ?? {});
  try {
    await gm.evaluate(async ([ids_, value]) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "rules", { unratedDamage: value, bestBonus: 1 });
      await g.actors.get(ids_.green).setFlag("sots-extras", "sheet", { best: [{ id: "b1", text: "a made-up delight", mark: false }] });
      // the first turn again, now that the rule is on
      const { giveTurn } = await import(new URL("/modules/sots-extras/scripts/rules/initiative.mjs", location.href).href);
      const c = g.combats.active;
      await giveTurn(c, ids_.brute);
      await c.nextRound();
      await giveTurn(c, ids_.able);
    }, /** @type {const} */ ([{ green: ids.actors.green, able: ids.turns.able, brute: ids.turns.brute }, 3]));

    // the player whose hero has the turn may pass it to the foe, not to the hero the GM places
    const turn = player.locator("#sidebar .chat-message", { has: player.locator(".sots-pass-card") }).last();
    await expect(turn).toContainText("so the GM picks when they go: Green");
    await expect(turn.locator("[data-sots-pass]", { hasText: "Green" })).toBeDisabled();
    await expect(turn.locator("[data-sots-pass]", { hasText: "brute" })).toBeEnabled();
    await expect(gm.locator("#sidebar .chat-message", { has: gm.locator(".sots-pass-card") }).last().locator("[data-sots-pass]", { hasText: "Green" })).toBeEnabled();
    await turn.screenshot({ path: `${SHOTS}/turn.png` });

    // the loss stands in the window, said and open to change
    await aimAt(player, ids.tokens.brute);
    await attack("Warfare");
    await expect(dialog.locator(".sots-roll-unrated")).toHaveText("No ranks in Warfare: 3 less damage, and the GM picks when you go");
    await expect(dialog.locator("[name=damageModifier]")).toHaveValue("-3");
    await dialog.locator("[name=difficulty]").fill("1");
    await go();
    await expect.poll(async () => String((await card()).damage?.formula ?? "")).toContain("- 3");

    // set aside for the round: the damage comes back, the thing is checked off
    await attack("Warfare");
    await dialog.locator("[name=difficulty]").fill("1");
    await dialog.locator("[data-sots-best]").click();
    await player.locator("#context-menu .context-item", { hasText: "a made-up delight" }).click();
    await expect(dialog.locator("[name=damageModifier]")).toHaveValue("0");
    await dialog.screenshot({ path: `${SHOTS}/attack.png` });
    await go();
    await expect(last.locator(".sots-best-icon.is-used")).toHaveAttribute("aria-label", "Drawbacks of no ranks ignored this round, for a best thing in life: a made-up delight");
    await expect.poll(async () => String((await card()).damage?.formula ?? "")).toBe("1d6");
    await last.screenshot({ path: `${SHOTS}/card.png` });
    await attack("Warfare");
    await expect(dialog.locator(".sots-roll-unrated")).toHaveText("No ranks, but the drawbacks are ignored this round");
    await expect(dialog.locator("[name=damageModifier]")).toHaveValue("0");
    await expect(dialog.locator("[name=best]")).toHaveCount(0);
    await dialog.locator("[data-action=close]").first().click();
    await expect(dialog).toHaveCount(0);

    // the next round they are back
    await gm.evaluate(() => /** @type {any} */ (game).combats.active.nextRound());
    await expect.poll(() => player.evaluate(() => /** @type {any} */ (game).combats.active.round)).toBe(3);
    await attack("Warfare");
    await expect(dialog.locator("[name=damageModifier]")).toHaveValue("-3");
    await dialog.locator("[data-action=close]").first().click();
    await expect(dialog).toHaveCount(0);
    // Sorcery without Corruption says so
    await attack("Sorcery");
    await expect(dialog.locator(".sots-roll-unrated").last()).toContainText("No ranks in Corruption");
    await dialog.locator("[data-action=close]").first().click();
    await expect(dialog).toHaveCount(0);

    // where the GM has the system forbid a test without ranks, nothing opens and nothing is posted
    const forbid = (/** @type {boolean} */ on) => gm.evaluate(async (needsRating) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("investigator", "zeroRatedTests", { ...g.settings.get("investigator", "zeroRatedTests"), needsRating });
    }, on);
    if (await gm.evaluate(() => /** @type {any} */ (game).settings.settings.has("investigator.zeroRatedTests"))) {
      const posted = () => gm.evaluate(() => /** @type {any} */ (game).messages.size);
      const before = await posted();
      await forbid(true);
      try {
        expect(await player.evaluate(async (id) => {
          const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href);
          return rollTest(/** @type {any} */ (game).actors.get(id).items.getName("Warfare"), { board: true });
        }, ids.actors.green)).toBe(false);
        await expect(dialog).toHaveCount(0);
        expect(await posted()).toBe(before);
      } finally {
        await forbid(false);
      }
    }
    // points lent for a spend the system refuses do not stay in the pool
    expect(await player.evaluate(async (id) => {
      const { lending } = await import(new URL("/modules/sots-extras/scripts/sheet/writes.mjs", location.href).href);
      const item = /** @type {any} */ (game).actors.get(id).items.getName("Warfare");
      const was = item.system.pool;
      await lending(item, 2, () => Promise.resolve(false));
      return item.system.pool - was;
    }, ids.actors.able)).toBe(0);

    // the sheet's own damage button takes the loss too
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render({ force: true }), ids.actors.green);
    const sheet = player.locator(".sots-hero:not(.sots-foe)");
    await toTab(sheet, "general");
    await sheet.locator(".sots-grow-row", { hasText: "Warfare" }).locator("[data-action=damage]").click({ button: "right" });
    await expect(dialog.locator("[name=modifier]")).toHaveValue("-3");
    await dialog.locator("[data-action=close]").first().click();
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.close(), ids.actors.green);
  } finally {
    await strikeFight(gm, player, ids);
  }
});
