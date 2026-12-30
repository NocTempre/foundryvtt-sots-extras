/**
 * The automations from a player's seat, where the cards are the GM's and the
 * writes go through the GM's client: a foe's Warfare hit dodged with the
 * Athletics Talent, a foe's maneuver answered by taking the damage, a foe's
 * damage applied by the hero's player, and an ally's Morale test called for
 * by a sorcerer's outward Corruption. The rules values are made up; the
 * book's come by import. What the spec made is deleted after.
 */
import { bring, expect, test } from "./fixtures.mjs";

const HERO = "sots-extras table hero";
const SORCERER = "sots-extras table sorcerer";
const FOE = "sots-extras table foe";
const SCENE = "sots-extras table scene";
const RULES = { talentRank: 5, maneuverLoss: 1, internalBase: 2, internalStep: 1, externalBase: 1, externalStep: 1, externalLoss: 2 };

test("a player answers the GM's cards through the GM", async ({ gm, player }) => {
  const playerId = await player.evaluate(() => String(/** @type {any} */ (game).user.id));
  const was = await gm.evaluate((id) => {
    const g = /** @type {any} */ (game);
    return { rules: g.settings.get("sots-extras", "rules"), scene: g.scenes.viewed?.id ?? null, character: g.users.get(id).character?.id ?? null };
  }, playerId);
  try {
    await gm.evaluate(async ([hero, sorcerer, foe, scene, rules, id]) => {
      const g = /** @type {any} */ (game);
      const F = /** @type {any} */ (foundry);
      for (const a of g.actors.filter((/** @type {any} */ x) => [hero, sorcerer, foe].includes(x.name))) await a.delete();
      for (const s of g.scenes.filter((/** @type {any} */ x) => x.name === scene)) await s.delete();
      await g.settings.set("sots-extras", "rules", rules);
      const track = (/** @type {any} */ pc, /** @type {string} */ key) => pc.items.find((/** @type {any} */ i) => i.system.linkToResource && i.system.resourceId === key);
      const pc = await F.documents.Actor.create({ name: hero, type: "pc", ownership: { [id]: 3 }, system: { stats: { hitThreshold: 1 } } });
      const mage = await F.documents.Actor.create({ name: sorcerer, type: "pc" });
      for (let i = 0; i < 100 && (pc.items.size < 35 || mage.items.size < 35); i++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
      await pc.items.find((/** @type {any} */ i) => i.name === "Athletics").update({ "system.rating": 6, "system.pool": 6 });
      await track(pc, "health").update({ "system.rating": 10, "system.pool": 10 });
      await track(pc, "morale").update({ "system.rating": 5, "system.pool": 5 });
      await mage.items.find((/** @type {any} */ i) => i.name === "Corruption").update({ "system.rating": 2, "system.pool": 2 });
      await g.users.get(id).update({ character: pc.id });
      const npc = await F.documents.Actor.create({ name: foe, type: "npc", flags: { "sots-extras": { foe: { locked: true } } }, items: [{ name: "Warfare", type: "sots-extras.ability", system: { kind: "attack", ability: "warfare", tracks: ["health"], dodgeable: true } }] });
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
      await s.createEmbeddedDocuments("Token", [{ actorId: pc.id, actorLink: true, name: hero, x: 100, y: 100 }, { actorId: npc.id, name: foe, x: 300, y: 100 }]);
      await npc.sheet.render({ force: true, position: { left: 920, top: 10, width: 900, height: 680 } });
      const ui = /** @type {any} */ (globalThis).ui;
      ui.sidebar.expand?.();
      ui.sidebar.changeTab("chat", "primary");
    }, /** @type {const} */ ([HERO, SORCERER, FOE, SCENE, RULES, playerId]));
    await player.evaluate(() => {
      const ui = /** @type {any} */ (globalThis).ui;
      ui.sidebar.expand?.();
      ui.sidebar.changeTab("chat", "primary");
    });
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (globalThis).canvas.tokens.placeables.filter((/** @type {any} */ t) => t.targetArrows).length)).toBe(2);
    await gm.evaluate((n) => {
      for (const t of /** @type {any} */ (globalThis).canvas.tokens.placeables) t.setTarget(t.name === n, { releaseOthers: false });
    }, HERO);
    const health = () => gm.evaluate((n) => /** @type {any} */ (game).actors.getName(n).items.find((/** @type {any} */ i) => i.system.linkToResource && i.system.resourceId === "health").system.pool, HERO);
    const gmDialog = gm.locator(".sots-roll-dialog");
    const playerDialog = player.locator(".sots-roll-dialog");
    /** The foe's Warfare attack on the hero; the card's id. */
    const attack = async (/** @type {string} */ maneuver = "") => {
      const count = await gm.locator("#sidebar .chat-message").count();
      await gm.locator(".sots-foe [data-attack=warfare] [data-action=attack]").click({ button: "right" });
      if (maneuver) await (await bring(gmDialog, "maneuver")).fill(maneuver);
      await gmDialog.locator("button[data-action=ok]").click();
      await expect(gmDialog).toHaveCount(0);
      // the new card, not the one before it
      await expect(gm.locator("#sidebar .chat-message")).toHaveCount(count + 1);
      return String(await gm.locator("#sidebar .chat-message").last().getAttribute("data-message-id"));
    };
    const cardOf = (/** @type {import("@playwright/test").Page} */ page, /** @type {string} */ id) => page.locator(`#sidebar .chat-message[data-message-id="${id}"]`);

    // a dodge: the player's Athletics test, sure with a spend of 6, marks the GM's card
    const first = await attack();
    const dodge = cardOf(player, first).locator("[data-sots-dodge]");
    await expect(dodge).toBeEnabled();
    await dodge.click({ button: "right" });
    await playerDialog.locator("[name=spend]").fill("6");
    await playerDialog.locator("button[data-action=ok]").click();
    await expect(cardOf(player, first).locator(".sots-card-done")).toHaveText("dodged");

    // a maneuver: the player takes the damage instead, less the rules' 1
    const second = await attack("Disarm");
    const result = Number(await cardOf(player, second).locator(".dice-total").first().textContent());
    await cardOf(player, second).locator("[data-sots-maneuver=take]").click();
    await expect(cardOf(player, second).locator(".sots-card-done")).toHaveText(`took ${result - 1} Health instead`);
    await expect.poll(health).toBe(10 - (result - 1));
    const left = await health();

    // the foe's damage, rolled with the GM's attack, applied by the hero's player
    const third = await attack();
    const apply = cardOf(player, third).locator("[data-sots-apply=health]");
    await expect(apply).toBeEnabled();
    const taken = Number(/\d+/u.exec(String(await apply.textContent()))?.[0]);
    await apply.click();
    await expect.poll(health).toBe(left - taken);

    // the GM's sorcerer turns Corruption outward; the player's hero answers with Morale
    await gm.evaluate(async (name) => {
      const { addressCorruption } = await import(new URL("/modules/sots-extras/scripts/rules/corruption-cost.mjs", location.href).href);
      await addressCorruption(/** @type {any} */ (game).actors.getName(name), 1);
    }, SORCERER);
    const corruption = String(await gm.locator("#sidebar .chat-message").filter({ has: gm.locator(".sots-corruption-card") }).last().getAttribute("data-message-id"));
    await cardOf(gm, corruption).locator("[data-sots-corruption=outward]").click();
    // outward posts the allies' own card
    const ally = player.locator("#sidebar .chat-message [data-sots-ally-test]").last();
    await expect(ally).toHaveText("Roll my Morale test (Difficulty 2, Loss 2)");
    await ally.click({ button: "right" });
    await playerDialog.locator("[name=spend]").fill("0");
    await playerDialog.locator("[name=difficulty]").fill("20");
    await playerDialog.locator("button[data-action=ok]").click();
    await expect.poll(() => gm.evaluate((n) => /** @type {any} */ (game).actors.getName(n).items.find((/** @type {any} */ i) => i.system.linkToResource && i.system.resourceId === "morale").system.pool, HERO)).toBe(3);
  } finally {
    await gm.evaluate(async ([hero, sorcerer, foe, scene, before, id]) => {
      const g = /** @type {any} */ (game);
      const F = /** @type {any} */ (foundry);
      for (const app of [...F.applications.instances.values()]) if (app instanceof F.applications.api.DocumentSheetV2 || app.options?.classes?.includes("sots-roll-dialog")) await app.close();
      await g.users.get(id).update({ character: before.character });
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
      for (const m of g.messages.filter((/** @type {any} */ x) => [hero, sorcerer, foe].includes(x.speaker?.alias))) await m.delete();
      for (const a of g.actors.filter((/** @type {any} */ x) => [hero, sorcerer, foe].includes(x.name))) await a.delete();
      await g.settings.set("sots-extras", "rules", before.rules);
    }, /** @type {const} */ ([HERO, SORCERER, FOE, SCENE, was, playerId]));
    await player.evaluate(async () => {
      for (const app of [.../** @type {any} */ (foundry).applications.instances.values()]) if (app.options?.classes?.includes("sots-roll-dialog")) await app.close();
    });
  }
});
