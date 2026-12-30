/**
 * A failed test tried again: its card asks for more points than it spent, the
 * next try's card asks for more still, and a pool that cannot pay, a passed
 * test and an attack offer nothing. Blinded, the same hero is asked how much
 * sight matters. Made-up values; all it made is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { aimAt, stageFight, strikeFight } from "./fight-stage.mjs";

const SHOTS = "test-results/phase2-small";

test("a failed test is tried again for more points, and a blinded hero meets higher Difficulties", { tag: ["@core.58.7", "@core.84.13"] }, async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const ids = await stageFight(gm, player, "sots-extras retry check", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Athletics: 5, Warfare: 4, Health: 10, Morale: 8 } },
    { key: "foe", name: "foe", type: "npc", system: { stats: { hitThreshold: 30 }, resources: { health: { min: -12, value: 20, max: 20 } } } },
  ]);
  const dialog = player.locator(".sots-roll-dialog");
  const open = (/** @type {string} */ name) => player.evaluate(async ([id, ability]) => {
    const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href);
    void rollTest(/** @type {any} */ (game).actors.get(id).items.getName(ability), { board: true });
  }, /** @type {const} */ ([ids.actors.hero, name]));
  const roll = async (/** @type {string} */ spend, /** @type {string} */ difficulty) => {
    await dialog.locator("[name=spend]").fill(spend);
    await dialog.locator("[name=difficulty]").fill(difficulty);
    await dialog.locator("button[data-action=ok]").click();
    await expect(dialog).toHaveCount(0);
  };
  const pool = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Athletics").system.pool, ids.actors.hero);
  const last = (/** @type {import("@playwright/test").Page} */ page) => page.locator("#sidebar .chat-message").last();
  const retries = player.locator("#sidebar [data-sots-retry]");
  // the card that says whose turn it is comes after the fight has begun
  await expect.poll(() => player.evaluate(() => Boolean(/** @type {any} */ (game).messages.contents.at(-1)?.getFlag("sots-extras", "pass")?.from))).toBe(true);
  const before = await player.evaluate(() => /** @type {any} */ (game).messages.size);
  const cards = (/** @type {number} */ n) => expect.poll(() => player.evaluate(() => /** @type {any} */ (game).messages.size)).toBe(before + n);
  try {
    // failed with a point: the next try costs 2 or more, at the same Difficulty
    await open("Athletics");
    await roll("1", "30");
    await cards(1);
    await expect(retries).toHaveText(["Try again (at least 2 points)"]);
    await last(player).screenshot({ path: `${SHOTS}/retry-card.png` });
    await retries.click({ button: "right" });
    await expect(dialog.locator("[name=spend]")).toHaveValue("2");
    await expect(dialog.locator("[name=spend]")).toHaveAttribute("min", "2");
    await expect(dialog.locator("[name=difficulty]")).toHaveValue("30");
    await dialog.screenshot({ path: `${SHOTS}/retry-dialog.png` });
    // closed, it is still there to take
    await dialog.locator("[data-action=close]").first().click();
    await expect(dialog).toHaveCount(0);
    await expect(retries).toBeEnabled();
    await retries.click({ button: "right" });
    await roll("2", "30");
    await cards(2);
    await expect.poll(pool).toBe(2);
    // 2 left cannot pay for more than 2: neither card offers another
    await expect(retries).toHaveCount(0);

    // a passed test and an attack are not tried again
    await open("Athletics");
    await roll("0", "1");
    await cards(3);
    await aimAt(player, ids.tokens.foe);
    await open("Warfare");
    await roll("0", "30");
    await cards(4);
    await expect(last(player)).toContainText("misses");
    await expect(retries).toHaveCount(0);

    // blinded, with no figures yet: nothing is asked
    const blinded = (/** @type {string} */ key) => gm.evaluate((id) => /** @type {any} */ (foundry).utils.fromUuidSync(id).actor.statuses.has("blind"), ids.tokens[key]);
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).toggleStatusEffect("blind", { active: true }), ids.actors.hero);
    await expect.poll(() => player.evaluate((id) => /** @type {any} */ (game).actors.get(id).statuses.has("blind"), ids.actors.hero)).toBe(true);
    await open("Athletics");
    await expect(dialog.locator("[name=difficulty]")).toBeVisible();
    await expect(dialog.locator("[name=blind]")).toHaveCount(0);
    await dialog.locator("[data-action=close]").first().click();
    await expect(dialog).toHaveCount(0);
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).toggleStatusEffect("blind", { active: false }), ids.actors.hero);

    // the GM's Hazards tool blinds both, with one figure left blank
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "rules", { blindNear: 2, blindLost: 7 }));
    const hazards = gm.locator(".sots-hazard-dialog");
    const set = async (/** @type {boolean} */ on) => {
      await expect.poll(() => gm.evaluate(() => "hazards" in (/** @type {any} */ (globalThis).ui.controls.controls.sotsRun?.tools ?? {}))).toBe(true);
      await gm.evaluate(() => {
        /** @type {any} */ (globalThis).ui.controls.controls.sotsRun.tools.hazards.onChange(new Event("x"));
      });
      await hazards.locator("[name=what]").selectOption("blind");
      for (const name of ["Hero", "foe"]) await hazards.locator("label.checkbox", { hasText: name }).locator("input").setChecked(on);
      if (on) await hazards.screenshot({ path: `${SHOTS}/blind-hazards.png` });
      await hazards.locator("button[data-action=ok]").click();
      await expect(hazards).toHaveCount(0);
      for (const key of ["hero", "foe"]) await expect.poll(() => blinded(key)).toBe(on);
    };
    await set(true);
    await open("Athletics");
    await expect(dialog.locator("[name=blind] option")).toHaveText(["No", "It touches them (+2)", "Nothing to go by (+7)"]);
    await dialog.locator("[name=blind]").selectOption("blindLost");
    await dialog.screenshot({ path: `${SHOTS}/blind-dialog.png` });
    await roll("0", "3");
    await cards(5);
    await expect(last(player).locator(".sots-card-how summary")).toHaveText("Difficulty 10 = 3 + 7");
    await expect(last(player).locator(".sots-card-how li", { hasText: "Blinded +7" })).toHaveCount(1);
    await last(player).screenshot({ path: `${SHOTS}/blind-card.png` });
    // another try meets the Difficulty as set, and is asked again
    await retries.click({ button: "right" });
    await expect(dialog.locator("[name=difficulty]")).toHaveValue("3");
    await expect(dialog.locator("[name=blind]")).toHaveValue("");
    await dialog.locator("[data-action=close]").first().click();
    await expect(dialog).toHaveCount(0);
    // a test of Health asks nothing of the eyes
    await open("Health");
    await expect(dialog.locator("[name=difficulty]")).toBeVisible();
    await expect(dialog.locator("[name=blind]")).toHaveCount(0);
    await dialog.locator("[data-action=close]").first().click();
    await expect(dialog).toHaveCount(0);

    // a blinded foe's attack loses as much
    await aimAt(gm, ids.tokens.hero);
    await gm.evaluate(async (uuid) => {
      const { rollFoeAttack } = await import(new URL("/modules/sots-extras/scripts/sheet/foe-rolls.mjs", location.href).href);
      void rollFoeAttack({ board: true, actor: /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor, name: "Peck", ability: "warfare", bonus: 1, tracks: ["health"] });
    }, ids.tokens.foe);
    const peck = gm.locator(".sots-roll-dialog");
    await peck.locator("[name=blind]").selectOption("blindNear");
    await peck.locator("button[data-action=ok]").click();
    await cards(6);
    await expect(last(gm).locator(".sots-card-how summary")).toHaveText("1d6 + 1 − 2");
    await expect(last(gm).locator(".sots-card-how li", { hasText: "Blinded +2" })).toHaveCount(1);
    await set(false);
  } finally {
    await strikeFight(gm, player, ids);
  }
});

test("with points added after the die, another try adds more than the last", async ({ gm, player }) => {
  const ids = await stageFight(gm, player, "sots-extras retry after check", [{ key: "hero", name: "Hero", type: "pc", own: true, abilities: { Athletics: 5 } }]);
  const was = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "pointsAfter"));
  const dialog = player.locator(".sots-roll-dialog:not(.sots-add-dialog)");
  const add = player.locator(".sots-add-dialog");
  const retry = player.locator("#sidebar [data-sots-retry]");
  try {
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "pointsAfter", true));
    await expect.poll(() => player.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "pointsAfter"))).toBe(true);
    await player.evaluate(async (id) => {
      const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href);
      void rollTest(/** @type {any} */ (game).actors.get(id).items.getName("Athletics"), { board: true });
    }, ids.actors.hero);
    await dialog.locator("[name=difficulty]").fill("30");
    await dialog.locator("button[data-action=ok]").click();
    // nothing is offered while the points are still being asked for
    await expect(add).toBeVisible();
    await expect(retry).toHaveCount(0);
    await add.locator("[name=n]").fill("1");
    await add.locator("button[data-action=ok]").click();
    await expect(retry).toHaveText("Try again (at least 2 points)");
    await expect(dialog).toHaveCount(0);
    await expect(add).toHaveCount(0);
    await retry.click({ button: "right" });
    await expect(dialog.locator("[name=spend]")).toHaveCount(0);
    await dialog.locator("button[data-action=ok]").click();
    await expect(add.locator("[name=n]")).toHaveValue("2");
    await add.locator("button[data-action=ok]").click();
    await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Athletics").system.pool, ids.actors.hero)).toBe(2);
    await expect(retry).toHaveCount(0);
  } finally {
    await gm.evaluate((v) => /** @type {any} */ (game).settings.set("sots-extras", "pointsAfter", v), was);
    await strikeFight(gm, player, ids);
  }
});
