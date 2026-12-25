/**
 * Health bands with made-up values (the book's come by import): a fall into
 * a band posts its card with the test it calls for, the sheet names the band
 * and what it adds, a General test's dialog says how much its Difficulty
 * rises, the second band leaves a rise that outlasts it until cleared, and the last band is out
 * of the scene. What the spec made is deleted after.
 */
import fs from "node:fs";
import { expect, test, toTab } from "./fixtures.mjs";

const FIGHT = "sots-extras bands fight";
const HERO = "sots-extras bands hero";
const RULES = {
  healthTest: 3,
  healthLasting: 1,
  tables: { healthBands: [{}, { name: "Grazed", edge: 2, penalty: 1 }, { name: "Battered", edge: 5, penalty: 2, does: "Walks with a limp, and says so." }, { name: "Felled", edge: 8 }] },
};

test("a hero's fall through the Health bands", { tag: ["@core.56.14", "@core.77.14", "@core.77.16", "@core.79.2", "@core.79.4"] }, async ({ gm }) => {
  const was = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"));
  try {
    await gm.evaluate(async ([name, rules]) => {
      const g = /** @type {any} */ (game);
      for (const a of g.actors.filter((/** @type {any} */ x) => x.name === name)) await a.delete();
      await g.settings.set("sots-extras", "rules", rules);
      const pc = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc" });
      for (let i = 0; i < 100 && pc.items.size < 35; i++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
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
    await toTab(hero, "general");
    await hero.locator(".sots-grow-row", { hasText: "Warfare" }).locator(".sots-name").click({ button: "right" });
    await expect(gm.locator(".sots-roll-dialog [name='on.band'] option:checked")).toHaveText("Battered (+2)");
    fs.mkdirSync("aia-tmp/shots", { recursive: true });
    await hero.locator(".sots-tracks").screenshot({ path: "aia-tmp/shots/bands-track.png" });
    await gm.locator(".sots-roll-dialog").screenshot({ path: "aia-tmp/shots/bands-dialog.png" });
    await gm.locator(".sots-roll-dialog [data-action=close]").click();
    await expect(gm.locator(".sots-roll-dialog")).toHaveCount(0);

    // the band's own test: its Difficulty, not raised again
    await last().locator("[data-sots-band-test]").click({ button: "right" });
    await expect(gm.locator(".sots-roll-dialog [name=difficulty]")).toHaveValue("3");
    await expect(gm.locator(".sots-roll-dialog [name='on.band']")).toHaveCount(0);
    await gm.locator(".sots-roll-dialog [data-action=close]").click();
    await expect(gm.locator(".sots-roll-dialog")).toHaveCount(0);

    // healed out of the bands, the lasting rise remains
    await setHealth(2);
    await expect(health.locator(".sots-band:not(.is-lasting)")).toHaveCount(0);
    await hero.locator(".sots-grow-row", { hasText: "Warfare" }).locator(".sots-name").click({ button: "right" });
    await expect(gm.locator(".sots-roll-dialog [name='on.band'] option:checked")).toHaveText("Health for the adventure (+1)");
    // rolled, the card says how the system's Difficulty was made
    await gm.locator(".sots-roll-dialog [name=difficulty]").fill("3");
    await gm.locator(".sots-roll-dialog button[data-action=ok]").click();
    await expect(gm.locator(".sots-roll-dialog")).toHaveCount(0);
    await expect(last().locator(".sots-card-how summary")).toHaveText("Difficulty 4 = 3 + 1");
    await expect(last().locator(".sots-card-how li", { hasText: "Health for the adventure +1" })).toHaveCount(1);

    // the GM clears the rise; the last band is out of the scene
    await health.locator(".sots-band.is-lasting").click();
    await expect(health.locator(".sots-band.is-lasting")).toHaveCount(0);
    // straight past the first band: one card, one test
    const cards = gm.locator("#sidebar .chat-message .sots-band-card");
    const were = await cards.count();
    await setHealth(-5);
    await expect(last().locator(".sots-band-card")).toContainText(`${HERO} is Battered.`);
    await expect(cards).toHaveCount(were + 1);
    await setHealth(2);
    await health.locator(".sots-band.is-lasting").click();
    await expect(health.locator(".sots-band.is-lasting")).toHaveCount(0);
    // the points spent on the band's own test lead to the next band: no second test
    await setHealth(-3);
    await last().locator("[data-sots-band-test]").click({ button: "right" });
    await gm.locator(".sots-roll-dialog [name=spend]").fill("2");
    await gm.locator(".sots-roll-dialog button[data-action=ok]").click();
    await expect(gm.locator(".sots-roll-dialog")).toHaveCount(0);
    const battered = gm.locator("#sidebar .chat-message .sots-band-card", { hasText: "is Battered." }).last();
    await expect(health.locator(".sots-band").first()).toHaveText("Battered +2");
    await expect(battered).toBeVisible();
    await expect(battered.locator("[data-sots-band-test]")).toHaveCount(0);
    await setHealth(2);
    await health.locator(".sots-band.is-lasting").click();
    await expect(health.locator(".sots-band.is-lasting")).toHaveCount(0);
    // the track's low end is the GM's: the row and what takes points stop there
    const track = hero.locator(".sots-track", { hasText: "Health" });
    const low = track.locator(".sots-track-floor input");
    await expect(low).toHaveValue("-12");
    await expect(track.locator(".sots-tpip").first()).toHaveText("-12");
    await gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).sheet.edit("character"), HERO);
    await low.fill("-9");
    await low.press("Tab");
    await expect(track.locator(".sots-tpip").first()).toHaveText("-9");
    await setHealth(-20);
    await expect(last().locator(".sots-band-card")).toContainText(`${HERO} is Felled, out of the scene.`);
    await expect(track.locator("[data-field=pool]")).toHaveValue("-9");
    await hero.locator(".sots-tracks").screenshot({ path: "aia-tmp/shots/track-low.png" });
    await expect(health.locator(".sots-band.is-out")).toHaveText("Felled");

    // a misclick, clicked back on the sheet: the fall's card still takes the lasting rise back
    await setHealth(2);
    await gm.locator("#sidebar .chat-message", { hasText: "is Felled" }).locator("[data-sots-band-undo]").click();
    await expect(last().locator(".sots-band-card")).toContainText("goes back to 2");
    await expect(health.locator(".sots-band.is-lasting")).toHaveCount(0);
    await expect.poll(() => gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).items.find((/** @type {any} */ i) => i.system.resourceId === "health" && i.system.linkToResource).system.pool, HERO)).toBe(2);
    await expect(health.locator(".sots-band")).toHaveCount(0);
    await expect(gm.locator("#sidebar .chat-message", { hasText: "is Felled" }).locator("[data-sots-band-undo]")).toHaveCount(0);

    // in a fight, healing in the same round leaves the lasting rise (core p. 79): only the card's Undo takes it back
    await gm.evaluate(async ([c, name]) => {
      const combat = await /** @type {any} */ (globalThis).CONFIG.Combat.documentClass.create({ name: c, active: true });
      await combat.createEmbeddedDocuments("Combatant", [{ actorId: /** @type {any} */ (game).actors.getName(name).id }]);
      await combat.startCombat();
    }, /** @type {const} */ ([FIGHT, HERO]));
    await setHealth(-6);
    await expect(health.locator(".sots-band.is-lasting")).toContainText("+1 for the adventure");
    await setHealth(2);
    await expect(health.locator(".sots-band.is-lasting")).toContainText("+1 for the adventure");
    await expect(health.locator(".sots-band")).toHaveCount(1);
    // the same fall again, undone: the rise from the one before stays
    const falls = gm.locator("#sidebar .chat-message", { hasText: "is Battered" });
    const before = await falls.count();
    await setHealth(-6);
    await expect(falls).toHaveCount(before + 1);
    await falls.last().locator("[data-sots-band-undo]").click();
    await expect(last().locator(".sots-band-card")).toContainText("goes back to 2");
    await expect(health.locator(".sots-band.is-lasting")).toContainText("+1 for the adventure");
    // a rise from each track: they do not add up
    expect(await gm.evaluate(async (name) => {
      const { heroPenalty } = await import(new URL("/modules/sots-extras/scripts/rules/band-watch.mjs", location.href).href);
      const actor = /** @type {any} */ (game).actors.getName(name);
      await actor.setFlag("sots-extras", "lasting", { health: 1, morale: 1 });
      return heroPenalty(actor).map((/** @type {any} */ x) => x.n);
    }, HERO)).toEqual([1]);
  } finally {
    await gm.evaluate(async ([name, rules, fight]) => {
      const g = /** @type {any} */ (game);
      for (const c of g.combats.filter((/** @type {any} */ x) => x.name === fight)) await c.delete();
      // a card deleted while another seat still slides it in breaks core's notification
      await new Promise((r) => {
        setTimeout(r, 600);
      });
      for (const m of g.messages.filter((/** @type {any} */ x) => x.speaker?.alias === name)) await m.delete();
      for (const a of g.actors.filter((/** @type {any} */ x) => x.name === name)) await a.delete();
      await g.settings.set("sots-extras", "rules", rules);
    }, /** @type {const} */ ([HERO, was, FIGHT]));
  }
});
