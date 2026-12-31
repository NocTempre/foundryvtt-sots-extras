/**
 * A foe a book names but does not print has numbers nobody filled in: each
 * reads "?" in the fight and on its sheet, and is typed right there. A 0 typed
 * is a 0, as one the foe came with is, and such a foe is not defeated.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";

const SHOTS = "aia-tmp/shots/unfilled";
const HEALTH = 12;
const ARMOR = 3;
const UNKNOWN = ["?", "?", "?", "?"];

test("a foe's numbers nobody filled in read as unknown, and are typed there", async ({ gm, player, steps }) => {
  test.setTimeout(180_000);
  fs.mkdirSync(SHOTS, { recursive: true });
  const unfilled = Object.fromEntries(["health", "morale", "hitThreshold", "armor", "moraleThreshold", "grit", "alertness", "stealth"].map((k) => [k, true]));
  const got = await stageFight(gm, player, "sots-extras unfilled", [
    { key: "hero", name: "Made-up hero", type: "pc", own: true, abilities: { Warfare: 6, Health: 12, Morale: 8 } },
    { key: "blank", name: "Made-up stranger", type: "npc", system: { stats: { hitThreshold: 0 } }, flags: { "sots-extras": { unfilled } } },
    { key: "zero", name: "Made-up rat", type: "npc", system: { stats: { hitThreshold: 0, armor: 0, moraleThreshold: 0, grit: 0 }, resources: { health: { min: 0, value: 4, max: 4 }, morale: { min: 0, value: 0, max: 0 } } } },
  ]);
  const giveTurn = (/** @type {string} */ turn) => gm.evaluate(([combat, id]) => import(new URL("/modules/sots-extras/scripts/rules/initiative.mjs", location.href).href).then(({ giveTurn: give }) => give(/** @type {any} */ (game).combats.get(combat), id, true)), /** @type {const} */ ([got.combat, turn]));
  const now = () => gm.evaluate((u) => {
    const { system } = /** @type {any} */ (globalThis).fromUuidSync(u).actor;
    return { health: [system.resources?.health?.value ?? null, system.resources?.health?.max ?? null], armor: system.stats.armor };
  }, got.tokens.blank);
  const isOut = () => gm.evaluate(([combat, turn]) => Boolean(/** @type {any} */ (game).combats.get(combat).combatants.get(turn).isDefeated), /** @type {const} */ ([got.combat, got.turns.blank]));
  try {
    const small = (/** @type {import("@playwright/test").Page} */ page, /** @type {string} */ turn) => page.locator(`#sots-extras-carousel .sots-carousel-turn:not(.is-card)[data-combatant-id="${turn}"]`);
    for (const page of [gm, player]) {
      await expect(small(page, got.turns.blank).locator(".sots-marks .sots-coin")).toHaveText(["?", "?"]);
      await expect(small(page, got.turns.blank).locator(".sots-marks-box output")).toHaveText(UNKNOWN);
      await expect(small(page, got.turns.zero).locator(".sots-marks .sots-coin")).toHaveText(["4", "0"]);
      await expect(small(page, got.turns.zero).locator(".sots-marks-box output")).toHaveText(["0", "0", "0", "0"]);
    }
    await gm.screenshot({ path: `${SHOTS}/fight.png` });

    steps.step("on its turn the GM types them where they stand", async () => {
      await giveTurn(got.turns.blank);
      const card = gm.locator("#sots-extras-carousel .is-card .sots-foe-card");
      const theirs = player.locator("#sots-extras-carousel .is-card .sots-foe-card");
      const blank = (/** @type {string} */ key) => card.locator(`[data-unfilled=${key}]`);
      await expect(blank("health")).toHaveAttribute("placeholder", "?");
      await expect(theirs.locator(".sots-statbox output")).toHaveText(UNKNOWN);
      await gm.screenshot({ path: `${SHOTS}/turn.png` });
      await blank("health").fill(String(HEALTH));
      await blank("health").press("Tab");
      await expect.poll(async () => (await now()).health).toEqual([HEALTH, HEALTH]);
      await expect(card.locator("[data-track-value=health]")).toHaveValue(String(HEALTH));
      await blank("armor").fill("0");
      await blank("armor").press("Tab");
      await expect(card.locator("[data-stat=armor]")).toHaveText("0");
      await expect(blank("armor")).toHaveCount(0);
      await expect(blank("grit")).toBeVisible();
      expect(await isOut()).toBe(false);
    });

    steps.step("Edit has them empty, and saves only what is typed", async () => {
      await gm.evaluate((u) => /** @type {any} */ (globalThis).fromUuidSync(u).actor.sheet.render({ force: true }), got.tokens.blank);
      const sheet = gm.locator(".application .sots-foe-card").filter({ has: gm.locator("[name='system.stats.armor']") });
      await expect(sheet.locator("[name='system.stats.armor']")).toHaveValue("0");
      const grit = sheet.locator("[name='system.stats.grit']");
      await expect(grit).toHaveValue("");
      await sheet.locator("[name='system.stats.armor']").fill(String(ARMOR));
      await sheet.locator("[name='system.stats.armor']").press("Tab");
      await expect.poll(async () => (await now()).armor).toBe(ARMOR);
      await expect(grit).toHaveValue("");
      await sheet.screenshot({ path: `${SHOTS}/edit.png` });
      await grit.fill("0");
      await grit.press("Tab");
      await expect(grit).toHaveValue("0");
      const morale = sheet.locator("[name='system.resources.morale.max']");
      await morale.fill("0");
      await morale.press("Tab");
      await expect(morale).toHaveValue("0");
      expect(await isOut()).toBe(false);
    }, { needs: ["on its turn the GM types them where they stand"] });
    await steps.play();
  } finally {
    await gm.evaluate((u) => /** @type {any} */ (globalThis).fromUuidSync(u)?.actor?.sheet?.close(), got.tokens.blank);
    await strikeFight(gm, player, got);
  }
});
