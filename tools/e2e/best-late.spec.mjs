/**
 * What is Best in Life? used after the die, wherever a hero is told to have
 * failed: its circle on the sheet mends a failed Morale test and a missed Sway
 * attack, the player has the icon on a test the GM rolled for them, a failure
 * let stand offers none, a roll takes as many as the rules values say, and points added after the die leave its bonus be.
 * Made-up values; all it made is deleted.
 */
import { expect, test } from "./fixtures.mjs";
import { aimAt, giveBest, stageFight, strikeFight } from "./fight-stage.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const RULES = { bestBonus: 1, moraleTest: 4, tables: { moraleBands: [{}, { name: "Shaky", edge: 1, penalty: 1 }, { name: "Frantic", edge: 6, penalty: 2 }, { name: "Gone", edge: 11 }] } };
const last = (/** @type {Page} */ page) => page.locator("#sidebar .chat-message", { has: page.locator(".dice-total") }).last();

test("a best thing in life counts on a failed Morale test and a missed Sway attack", async ({ gm, player }) => {
  const ids = await stageFight(gm, player, "sots-extras best late", [
    { key: "hero", name: "Mira", type: "pc", own: true, abilities: { Sway: 5 } },
    { key: "foe", name: "Brute", type: "npc", system: { stats: { hitThreshold: 4 } } },
  ]);
  const { hero } = ids.actors;
  const marks = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "sheet").best.filter((/** @type {any} */ b) => b.mark).length, hero);
  const setMorale = (/** @type {number} */ n) => gm.evaluate(([id, to]) => /** @type {any} */ (game).actors.get(id).items.find((/** @type {any} */ i) => i.system.resourceId === "morale" && i.system.linkToResource).update({ "system.pool": to }).then(() => undefined), /** @type {const} */ ([hero, n]));
  const out = (/** @type {Page} */ page) => page.locator("#sidebar .chat-message .sots-band-card", { hasText: "out of the scene" });
  /** The next test this seat rolls is this much short, whatever the die says. */
  const shortBy = (/** @type {Page} */ page, /** @type {number} */ n) => page.evaluate((by) => /** @type {any} */ (globalThis).Hooks.once("preCreateChatMessage", (/** @type {any} */ m) => {
    void m.updateSource({ "system.difficulty.base": m.rolls[0].total + by });
  }), n);
  /** Falls into the first Morale band and fails its test. */
  const failMorale = async (/** @type {Page} */ page, by = 1) => {
    await setMorale(3);
    await setMorale(-2);
    const button = page.locator("#sidebar .chat-message [data-sots-band-test=morale]").last();
    await expect(button).toBeVisible();
    await shortBy(page, by);
    await button.click();
    await expect(last(page).locator("[data-sots-stands]")).toHaveCount(1);
  };
  const circle = (/** @type {number} */ n) => player.locator(".sots-hero .sots-best [data-kind=best]").nth(n);
  try {
    await gm.evaluate((r) => /** @type {any} */ (game).settings.set("sots-extras", "rules", r), RULES);
    await giveBest(gm, hero);
    for (const page of [gm, player]) {
      await page.evaluate(() => {
        const ui = /** @type {any} */ (globalThis).ui;
        ui.sidebar.expand?.();
        ui.sidebar.changeTab("chat", "primary");
      });
    }
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render({ force: true }), hero);
    await expect(circle(3)).toHaveCount(1);
    const were = await out(gm).count();

    // the circle on the sheet is used on the test that waits for it
    await failMorale(player);
    await circle(0).dispatchEvent("click");
    await expect(last(player).locator(".sots-best-icon.is-used")).toHaveCount(1);
    await expect(last(player)).toContainText("Success");
    await expect(last(player).locator("[data-sots-stands]")).toHaveCount(0);
    expect([await marks(), await out(gm).count()]).toEqual([1, were]);
    await last(player).screenshot({ path: "aia-tmp/shots/best-late/morale.png" });

    // rolled by the GM, it is still the player's to use
    await failMorale(gm);
    await last(player).locator("[data-sots-best]").click();
    await player.locator("#context-menu .context-item", { hasText: "A quiet stair" }).click();
    await expect(last(gm)).toContainText("Success");
    expect([await marks(), await out(gm).count()]).toEqual([2, were]);

    // let stand, it is over: no icon, and a circle is a mark alone
    await failMorale(player);
    await last(player).locator("[data-sots-stands]").click();
    await expect(out(gm)).toHaveCount(were + 1);
    await expect(last(player).locator(".sots-best-icon")).toHaveCount(0);
    await circle(2).dispatchEvent("click");
    await expect.poll(marks).toBe(3);
    await expect(last(player)).toContainText("Failure");

    // a Sway attack that missed by one
    await setMorale(3);
    await aimAt(player, ids.tokens.foe);
    await gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.update({ "system.resources.morale": { max: 20, value: 20 } }), ids.tokens.foe);
    await player.evaluate(() => /** @type {any} */ (globalThis).Hooks.once("createChatMessage", (/** @type {any} */ m) => {
      const short = m.rolls[0].total + 1;
      void m.update({ "system.difficulty.base": short, "flags.sots-extras.card.thresholds": [{ health: short, morale: short }] });
    }));
    await player.evaluate(async (id) => (await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href)).rollTest(/** @type {any} */ (game).actors.get(id).items.getName("Sway")), hero);
    await expect(last(player)).toContainText("misses");
    await circle(3).dispatchEvent("click");
    await expect(last(player).locator(".is-hit")).toHaveCount(1);
    await expect.poll(marks).toBe(4);
    await last(player).screenshot({ path: "aia-tmp/shots/best-late/sway.png" });

    // a house rule of three to a roll: two mend what is two short, and it waits between them
    await giveBest(gm, hero);
    await gm.evaluate((r) => /** @type {any} */ (game).settings.set("sots-extras", "rules", r), { ...RULES, bestMost: 3 });
    await expect.poll(() => player.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules").bestMost)).toBe(3);
    await failMorale(player, 2);
    await circle(0).dispatchEvent("click");
    await expect(last(player).locator("[data-sots-best].is-on")).toHaveCount(1);
    await expect(last(player).locator("[data-sots-stands]")).toHaveCount(1);
    await last(player).locator("[data-sots-best]").click();
    await player.locator("#context-menu .context-item", { hasText: "A quiet stair" }).click();
    await expect(last(player)).toContainText("Success");
    await expect(last(player).locator("[data-sots-stands]")).toHaveCount(0);
    await expect(last(player).locator(".sots-best-icon")).toHaveAttribute("aria-label", /\+2 for a best thing in life: Plum brandy, A quiet stair/u);
    expect([await marks(), await out(gm).count()]).toEqual([2, were + 1]);
    await last(player).screenshot({ path: "aia-tmp/shots/best-late/stacked.png" });
    await gm.evaluate((r) => /** @type {any} */ (game).settings.set("sots-extras", "rules", r), RULES);
    await setMorale(3);

    // points added after the die leave the bonus on it
    await giveBest(gm, hero);
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "pointsAfter", true));
    await player.evaluate(async (id) => {
      const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
      void rollTest(/** @type {any} */ (game).actors.get(id).items.getName("Sway"), { difficulty: 30 });
    }, hero);
    const add = player.locator(".sots-add-dialog");
    await expect(add).toBeVisible();
    await last(player).locator("[data-sots-best]").dispatchEvent("click");
    await player.locator("#context-menu .context-item", { hasText: "Fresh ink" }).click();
    await expect(last(player).locator(".sots-best-icon.is-used")).toHaveCount(1);
    await add.locator("[name=n]").fill("2");
    await add.locator("button[data-action=ok]").click();
    await expect.poll(() => gm.evaluate(() => {
      const [roll] = /** @type {any} */ (game).messages.contents.findLast((/** @type {any} */ m) => m.type === "abilityTest").rolls;
      return roll.total - roll.dice[0].total;
    })).toBe(3);
  } finally {
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "pointsAfter", false));
    await strikeFight(gm, player, ids);
  }
});
