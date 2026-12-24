/**
 * The Athletics Talent (its rank made up here; the book's comes by import): a
 * hero rated high enough in Athletics can answer a foe's Warfare hit with an
 * Athletics test one higher than the attack, and a success marks the hit
 * dodged, with no damage roll for it. What the spec made is deleted after.
 */
import { expect, test } from "./fixtures.mjs";

const HERO = "sots-extras dodge hero";
const FOE = "sots-extras dodge foe";
const SCENE = "sots-extras dodge scene";

test("a hero with the Athletics Talent dodges a Warfare hit", { tag: ["@core.37.12", "@lf.6.30", "@lf.7.7"] }, async ({ gm }) => {
  const was = await gm.evaluate(() => ({ rules: /** @type {any} */ (game).settings.get("sots-extras", "rules"), scene: /** @type {any} */ (game).scenes.viewed?.id ?? null }));
  try {
    await gm.evaluate(async ([hero, foe, scene]) => {
      const g = /** @type {any} */ (game);
      const F = /** @type {any} */ (foundry);
      for (const a of g.actors.filter((/** @type {any} */ x) => [hero, foe].includes(x.name))) await a.delete();
      for (const s of g.scenes.filter((/** @type {any} */ x) => x.name === scene)) await s.delete();
      await g.settings.set("sots-extras", "rules", { talentRank: 5 });
      const pc = await F.documents.Actor.create({ name: hero, type: "pc", system: { stats: { hitThreshold: 1 } } });
      for (let i = 0; i < 100 && pc.items.size < 35; i++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
      await pc.items.find((/** @type {any} */ i) => i.name === "Athletics").update({ "system.rating": 6, "system.pool": 6 });
      const npc = await F.documents.Actor.create({ name: foe, type: "npc", items: [{ name: "Warfare", type: "sots-extras.ability", system: { kind: "attack", ability: "warfare", tracks: ["health"], dodgeable: true } }] });
      const s = await F.documents.Scene.create({ name: scene, width: 1000, height: 800, tokenVision: false });
      // targets left from an earlier scene animate their arrows into the new one
      for (const t of [...g.user.targets]) t.setTarget(false, { releaseOthers: false });
      for (let i = 0; i < 100 && /** @type {any} */ (globalThis).canvas?.loading; i++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
      await s.view();
      for (let i = 0; i < 100 && /** @type {any} */ (globalThis).canvas?.loading; i++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
      await s.createEmbeddedDocuments("Token", [{ actorId: pc.id, name: hero, x: 100, y: 100 }, { actorId: npc.id, name: foe, x: 300, y: 100 }]);
      const ui = /** @type {any} */ (globalThis).ui;
      ui.sidebar.expand?.();
      ui.sidebar.changeTab("chat", "primary");
    }, /** @type {const} */ ([HERO, FOE, SCENE]));
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (globalThis).canvas.tokens.placeables.filter((/** @type {any} */ t) => t.targetArrows).length)).toBe(2);
    await gm.evaluate((n) => {
      for (const t of /** @type {any} */ (globalThis).canvas.tokens.placeables) t.setTarget(t.name === n, { releaseOthers: false });
    }, HERO);
    // the foe's Warfare attack always reaches Health Threshold 1
    await gm.evaluate((n) => /** @type {any} */ (game).actors.getName(n).sheet.render({ force: true, position: { left: 920, top: 10, width: 900, height: 680 } }), FOE);
    const count = await gm.locator("#sidebar .chat-message").count();
    await gm.locator(".sots-foe [data-action=toggleLock]").click();
    await gm.locator(".sots-foe [data-attack=warfare] [data-action=attack]").click({ button: "right" });
    const dialog = gm.locator(".sots-roll-dialog");
    await dialog.locator("button[data-action=ok]").click();
    await expect(dialog).toHaveCount(0);
    // the new card, not the one before it
    await expect(gm.locator("#sidebar .chat-message")).toHaveCount(count + 1);
    const id = await gm.locator("#sidebar .chat-message").last().getAttribute("data-message-id");
    const card = gm.locator(`#sidebar .chat-message[data-message-id="${id}"]`);
    const total = Number(await card.locator(".dice-total").first().textContent());
    await expect(card.locator("[data-sots-dodge]")).toHaveText(`Dodge with Athletics (Difficulty ${total + 1})`);
    await card.locator("[data-sots-dodge]").click({ button: "right" });
    await expect(dialog.locator("[name=difficulty]")).toHaveValue(String(total + 1));
    // spending 6 makes it sure: at least 7 against at most 7
    await dialog.locator("[name=spend]").fill("6");
    await dialog.locator("button[data-action=ok]").click();
    await expect(card.locator(".sots-card-done")).toHaveText("dodged");
    await expect(card.locator("[data-sots-apply]")).toHaveCount(0);
  } finally {
    await gm.evaluate(async ([hero, foe, scene, before]) => {
      const g = /** @type {any} */ (game);
      const F = /** @type {any} */ (foundry);
      for (const app of [...F.applications.instances.values()]) if (app instanceof F.applications.api.DocumentSheetV2) await app.close();
      // a target's arrows still animating when its scene goes away break core's ticker
      for (const t of [...g.user.targets]) t.setTarget(false, { releaseOthers: false });
      await new Promise((r) => {
        setTimeout(r, 500);
      });
      // core refuses a scene switch while the current one still loads
      for (let i = 0; i < 100 && /** @type {any} */ (globalThis).canvas?.loading; i++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
      if (before.scene) await g.scenes.get(before.scene)?.view();
      for (const s of g.scenes.filter((/** @type {any} */ x) => x.name === scene)) await s.delete();
      // a card deleted while another seat still slides it in breaks core's notification
      await new Promise((r) => {
        setTimeout(r, 600);
      });
      for (const m of g.messages.filter((/** @type {any} */ x) => [hero, foe].includes(x.speaker?.alias))) await m.delete();
      for (const a of g.actors.filter((/** @type {any} */ x) => [hero, foe].includes(x.name))) await a.delete();
      await g.settings.set("sots-extras", "rules", before.rules);
    }, /** @type {const} */ ([HERO, FOE, SCENE, was]));
  }
});
