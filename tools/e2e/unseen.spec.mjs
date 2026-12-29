/**
 * What a player attacking a foe is not shown (core p. 56): its exact Threshold
 * and Armor, on the board, on the card and on the card's buttons. The GM reads
 * every number, and the attack still meets them.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { aimAt, stageFight, strikeFight } from "./fight-stage.mjs";

const SHOTS = "aia-tmp/shots/unseen";

test("a player attacks a foe without being told its Threshold or Armor", { tag: ["@core.56.14"] }, async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const ids = await stageFight(gm, player, "sots-extras unseen check", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Warfare: 8 }, items: [
      { name: "Long fork", type: "sots-extras.ability", system: { kind: "attack", ability: "warfare", tracks: ["health"], damage: { modifier: 20, fixed: 0 }, ranges: [1] } },
    ] },
    { key: "brute", name: "brute", type: "npc", system: { stats: { hitThreshold: 5, armor: 2 }, resources: { health: { min: -12, value: 90, max: 90 } } } },
  ]);
  const board = player.locator(".sots-roll-dialog");
  const last = (/** @type {import("@playwright/test").Page} */ page) => page.locator("#sidebar .chat-message").last();
  const seen = (/** @type {string} */ to) => gm.evaluate((v) => /** @type {any} */ (game).settings.set("sots-extras", "foeSeen", v), to);
  const open = async () => {
    void player.evaluate(async (id) => {
      const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href);
      void rollTest(/** @type {any} */ (game).actors.get(id).items.getName("Warfare"), { board: true });
    }, ids.actors.hero);
    await expect(board).toHaveCount(1);
  };
  try {
    await seen("tracks");
    await expect.poll(() => player.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "foeSeen"))).toBe("tracks");
    await aimAt(player, ids.tokens.brute);

    // the board says it in words, and holds the number nowhere in the page
    await open();
    await expect(board.locator(".sots-roll-met")).toHaveText(/^Health Threshold: (?<verdict>easier than normal|normal|harder than normal|much harder than normal)$/u);
    await expect(board.locator("[name=final]")).toHaveCount(0);
    await expect(board.locator("[name=difficulty]")).toHaveValue("");
    expect(await board.locator(".sots-roll-mets").getAttribute("data-mets")).not.toMatch(/"met":\d/u);
    await board.locator("[name=spend]").evaluate((el) => {
      const input = /** @type {HTMLInputElement} */ (el);
      input.value = "8";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await board.screenshot({ path: `${SHOTS}/board.png` });
    await board.locator("button[data-action=ok]").click();
    await expect(board).toHaveCount(0);

    // eight points meet a Threshold of 5: it hit, and only the GM reads the numbers
    await expect(last(gm).locator(".sots-card-target")).toContainText("hits (Health Threshold 5)");
    await expect(last(gm).locator("[data-sots-apply]")).toHaveText(/^Apply \d+ to Health$/u);
    await expect(last(gm).locator(".sots-card-target")).toContainText("Armor 2");
    const card = last(player);
    await expect(card.locator(".sots-card-target")).toContainText("hits");
    await expect(card.locator("[data-sots-apply]")).toHaveText("Apply the damage to Health");
    await card.locator(".sots-card-how summary").click();
    await expect(card.locator(".sots-card-how summary")).toHaveText(/^Health Threshold: /u);
    for (const told of [/Threshold 5/u, /Threshold of/u, /Armor \d/u, /Difficulty:? *5/u, /vs\.? *5/iu]) await expect(card).not.toContainText(told);
    await card.screenshot({ path: `${SHOTS}/card-player.png` });
    await last(gm).screenshot({ path: `${SHOTS}/card-gm.png` });

    // applied by the player, less the Armor they were not told of
    const total = Number(await card.locator(".sots-card-damage b").textContent());
    await card.locator("[data-sots-apply]").click();
    await expect.poll(() => gm.evaluate((uuid) => /** @type {any} */ (foundry.utils.fromUuidSync(uuid)).actor.system.resources.health.value, ids.tokens.brute)).toBe(90 - (total - 2));

    // a table that shows everything has the numbers back, on the card already there too
    await seen("all");
    await expect(last(player).locator(".sots-card-target")).toContainText("Threshold 5");
    await open();
    await expect(board.locator("[name=final]")).toHaveValue("5");
    await player.keyboard.press("Escape");
    await expect(board).toHaveCount(0);
  } finally {
    await player.evaluate(async () => {
      for (const app of [.../** @type {any} */ (foundry).applications.instances.values()]) if (app instanceof /** @type {any} */ (foundry).applications.api.DialogV2) await app.close();
    });
    await strikeFight(gm, player, ids);
  }
});
