/**
 * Health bands with made-up values (the book's come by import): a fall into
 * a band posts its card with the test it calls for, the sheet names the band
 * and what it adds, a General test's dialog says how much its Difficulty
 * rises, the second band leaves a rise that outlasts it until cleared, and the last band is out
 * of the scene. What the spec made is deleted after.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";

const FIGHT = "sots-extras bands fight";
const HERO = "sots-extras bands hero";
const RULES = {
  healthTest: 3,
  healthLasting: 1,
  tables: { healthBands: [{}, { name: "Grazed", edge: 2, penalty: 1 }, { name: "Battered", edge: 5, penalty: 2, does: "Walks with a limp, and says so." }, { name: "Felled", edge: 8 }] },
};

test("a hero's fall through the Health bands", async ({ gm }) => {
  const was = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"));
  try {
    await gm.evaluate(async ([name, rules]) => {
      const g = /** @type {any} */ (game);
      for (const a of g.actors.filter((/** @type {any} */ x) => x.name === name)) await a.delete();
      await g.settings.set("sots-extras", "rules", rules);
      const pc = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc" });
      for (let i = 0; i < 100 && pc.items.size < 35; i++) await new Promise((r) => setTimeout(r, 100));
      await pc.sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 980 } });
      const ui = /** @type {any} */ (globalThis).ui;
      ui.sidebar.expand?.();
      ui.sidebar.changeTab("chat", "primary");
    }, /** @type {const} */ ([HERO, RULES]));
    const setHealth = (/** @type {number} */ n) =>
      gm.evaluate(([name, value]) => /** @type {any} */ (game).actors.getName(name).items.find((/** @type {any} */ i) => i.system.resourceId === "health" && i.system.linkToResource).update({ "system.pool": value }), /** @type {const} */ ([HERO, n]));
    const hero = gm.locator(".sots-hero:not(.sots-foe)");
    const health = hero.locator(".sots-track-note", { hasText: "Health" });
    const last = () => gm.locator("#sidebar .chat-message").last();

    // into the first band: its card offers the test, the sheet names it
    await setHealth(-3);
    await expect(last().locator(".sots-band-card")).toContainText(`${HERO} is Grazed.`);
    await expect(last().locator("[data-sots-band-test]")).toHaveText("Roll a Difficulty 3 Health test");
    await expect(health.locator(".sots-band").first()).toHaveText("Grazed +1");

    // through the second: its rise lasts, and a General test says what it adds
    await setHealth(-6);
    await expect(last().locator(".sots-band-card")).toContainText(`${HERO} is Battered.`);
    // the table's own words for the band, where it has any
    await expect(last().locator(".sots-band-does")).toHaveText("Walks with a limp, and says so.");
    await expect(gm.locator("#sidebar .chat-message", { hasText: "is Grazed" }).last().locator(".sots-band-does")).toHaveCount(0);
    fs.mkdirSync("test-results/phase2-small", { recursive: true });
    await last().screenshot({ path: "test-results/phase2-small/band-card.png" });
    await expect(health.locator(".sots-band").first()).toHaveText("Battered +2");
    await expect(health.locator(".sots-band.is-lasting")).toContainText("+1 for the adventure");
    await hero.locator(".sots-grow-row", { hasText: "Warfare" }).locator(".sots-name").click();
    await expect(gm.locator(".sots-roll-dialog .sots-roll-raise")).toHaveText("Difficulty rises by 2 when rolled (Battered +2).");
    fs.mkdirSync("aia-tmp/shots", { recursive: true });
    await hero.locator(".sots-tracks").screenshot({ path: "aia-tmp/shots/bands-track.png" });
    await gm.locator(".sots-roll-dialog").screenshot({ path: "aia-tmp/shots/bands-dialog.png" });
    await gm.locator(".sots-roll-dialog [data-action=close]").click();
    await expect(gm.locator(".sots-roll-dialog")).toHaveCount(0);

    // the band's own test: its Difficulty, not raised again
    await last().locator("[data-sots-band-test]").click();
    await expect(gm.locator(".sots-roll-dialog [name=difficulty]")).toHaveValue("3");
    await expect(gm.locator(".sots-roll-dialog .sots-roll-raise")).toHaveCount(0);
    await gm.locator(".sots-roll-dialog [data-action=close]").click();
    await expect(gm.locator(".sots-roll-dialog")).toHaveCount(0);

    // healed out of the bands, the lasting rise remains
    await setHealth(2);
    await expect(health.locator(".sots-band:not(.is-lasting)")).toHaveCount(0);
    await hero.locator(".sots-grow-row", { hasText: "Warfare" }).locator(".sots-name").click();
    await expect(gm.locator(".sots-roll-dialog .sots-roll-raise")).toHaveText("Difficulty rises by 1 when rolled (Health for the adventure +1).");
    // rolled, the card says how the system's Difficulty was made
    await gm.locator(".sots-roll-dialog [name=difficulty]").fill("3");
    await gm.locator(".sots-roll-dialog button[data-action=ok]").click();
    await expect(gm.locator(".sots-roll-dialog")).toHaveCount(0);
    await expect(last().locator(".sots-card-difficulty")).toHaveText("Difficulty 4: 3 as set, +1 from Health for the adventure +1");

    // the GM clears the rise; the last band is out of the scene
    await health.locator(".sots-band.is-lasting").click();
    await expect(health.locator(".sots-band.is-lasting")).toHaveCount(0);
    await setHealth(-9);
    await expect(last().locator(".sots-band-card")).toContainText(`${HERO} is Felled, out of the scene.`);
    await expect(health.locator(".sots-band.is-out")).toHaveText("Felled");

    // a misclick, clicked back on the sheet: the fall's card still takes the lasting rise back
    await setHealth(2);
    await gm.locator("#sidebar .chat-message", { hasText: "is Felled" }).locator("[data-sots-band-undo]").click();
    await expect(last().locator(".sots-band-card")).toContainText("goes back to 2");
    await expect(health.locator(".sots-band.is-lasting")).toHaveCount(0);
    await expect.poll(() => gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).items.find((/** @type {any} */ i) => i.system.resourceId === "health" && i.system.linkToResource).system.pool, HERO)).toBe(2);
    await expect(health.locator(".sots-band")).toHaveCount(0);
    await expect(gm.locator("#sidebar .chat-message", { hasText: "is Felled" }).locator("[data-sots-band-undo]")).toHaveCount(0);

    // in a fight, a fall put right in the same round drops the lasting rise it set
    await gm.evaluate(async ([c, name]) => {
      const combat = await /** @type {any} */ (globalThis).CONFIG.Combat.documentClass.create({ name: c, active: true });
      await combat.createEmbeddedDocuments("Combatant", [{ actorId: /** @type {any} */ (game).actors.getName(name).id }]);
      await combat.startCombat();
    }, /** @type {const} */ ([FIGHT, HERO]));
    await setHealth(-6);
    await expect(health.locator(".sots-band.is-lasting")).toContainText("+1 for the adventure");
    await setHealth(2);
    await expect(last().locator(".sots-band-card")).toContainText("put right in the same round");
    await expect(health.locator(".sots-band.is-lasting")).toHaveCount(0);
  } finally {
    await gm.evaluate(async ([name, rules, fight]) => {
      const g = /** @type {any} */ (game);
      for (const c of g.combats.filter((/** @type {any} */ x) => x.name === fight)) await c.delete();
      // a card deleted while another seat still slides it in breaks core's notification
      await new Promise((r) => setTimeout(r, 600));
      for (const m of g.messages.filter((/** @type {any} */ x) => x.speaker?.alias === name)) await m.delete();
      for (const a of g.actors.filter((/** @type {any} */ x) => x.name === name)) await a.delete();
      await g.settings.set("sots-extras", "rules", rules);
    }, /** @type {const} */ ([HERO, was, FIGHT]));
  }
});
