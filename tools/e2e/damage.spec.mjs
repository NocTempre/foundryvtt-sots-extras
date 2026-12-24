/**
 * Targets and damage on the chat cards: a hero's damage roll names the foe the
 * GM targeted and applies itself to the foe's Health less its Armor; the
 * hero's Warfare test rolls against the foe's Health Threshold and a hit
 * offers its damage roll; a foe's
 * Sway attack names the targeted hero and says whether it reached the hero's
 * Morale Threshold. Everything the spec made is deleted after.
 */
import { bring, expect, test, toTab } from "./fixtures.mjs";

const HERO = "sots-extras damage hero";
const FOE = "sots-extras damage foe";
const FAR = "sots-extras damage far foe";
const SCENE = "sots-extras damage scene";

/**
 * @param {import("@playwright/test").Page} page
 * @param {Record<string, string>} fields
 */
async function answer(page, fields) {
  const dialog = page.locator(".sots-roll-dialog");
  await expect(dialog).toBeVisible();
  for (const [name, value] of Object.entries(fields)) await (await bring(dialog, name)).fill(value);
  await dialog.locator("button[data-action=ok]").click();
  await expect(dialog).toHaveCount(0);
}

test("damage names its target and applies itself less Armor; an attack reads the target's Threshold", { tag: ["@core.17.12", "@core.65.17", "@core.65.21", "@core.68.15", "@core.73.7", "@lf.3.10", "@lf.3.13", "@lf.3.22"] }, async ({ gm }) => {
  const was = await gm.evaluate(() => /** @type {any} */ (game).scenes.viewed?.id ?? null);
  const rulesWas = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"));
  // no rules values: Phase 0's typed rolls
  await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "rules", {}));
  try {
    await gm.evaluate(async ([hero, foe, scene, far]) => {
      const g = /** @type {any} */ (game);
      const F = /** @type {any} */ (foundry);
      for (const app of [...F.applications.instances.values()]) if (app instanceof F.applications.api.DocumentSheetV2) await app.close();
      for (const a of g.actors.filter((/** @type {any} */ x) => [hero, foe, far].includes(x.name))) await a.delete();
      for (const s of g.scenes.filter((/** @type {any} */ x) => x.name === scene)) await s.delete();
      // out of reach: a Health Threshold no d6 reaches
      const away = await F.documents.Actor.create({ name: far, type: "npc", system: { stats: { hitThreshold: 7 } } });
      const pc = await F.documents.Actor.create({ name: hero, type: "pc" });
      for (let i = 0; i < 100 && pc.items.size < 35; i++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
      await pc.update({ "system.stats.moraleThreshold": 4 });
      const npc = await F.documents.Actor.create({ name: foe, type: "npc", system: { stats: { armor: 1 }, resources: { health: { min: -12, value: 10, max: 10 } } }, items: [{ name: "Sway", type: "sots-extras.ability", system: { kind: "attack", ability: "sway", tracks: ["morale"] } }] });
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
      await s.createEmbeddedDocuments("Token", [
        { actorId: pc.id, name: hero, x: 100, y: 100 },
        { actorId: npc.id, name: foe, x: 300, y: 100 },
        { actorId: away.id, name: far, x: 500, y: 100 },
      ]);
    }, /** @type {const} */ ([HERO, FOE, SCENE, FAR]));
    const target = (/** @type {string} */ name) =>
      gm.evaluate((n) => {
        const c = /** @type {any} */ (globalThis).canvas;
        for (const t of c.tokens.placeables) t.setTarget(t.name === n, { releaseOthers: false });
      }, name);
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (globalThis).canvas.tokens.placeables.filter((/** @type {any} */ t) => t.targetArrows).length)).toBe(3);

    // the chat log open in the sidebar, where the cards are read and clicked
    await gm.evaluate(() => {
      const ui = /** @type {any} */ (globalThis).ui;
      ui.sidebar.expand?.();
      ui.sidebar.changeTab("chat", "primary");
    });
    // the hero's Warfare damage, with the foe targeted: Armor 1 comes off
    await target(FOE);
    await gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 980 } }), HERO);
    const hero = gm.locator(".sots-hero:not(.sots-foe)");
    await toTab(hero, "general");
    await hero.locator(".sots-grow-row", { hasText: "Warfare" }).locator("[data-action=damage]").click({ button: "right" });
    await answer(gm, { dice: "1d6", modifier: "2" });
    const card = gm.locator("#sidebar .chat-message").last();
    const total = Number(await card.locator(".dice-total").first().textContent());
    const taken = Math.max(0, total - 1);
    await expect(card.locator(".sots-card-name")).toHaveText(FOE);
    const foeHealth = () =>
      gm.evaluate((n) => /** @type {any} */ (globalThis).canvas.tokens.placeables.find((/** @type {any} */ t) => t.name === n).actor.system.resources.health.value, FOE);
    // one click applies it
    await card.locator("[data-sots-apply=health]").click();
    await expect(card.locator(".sots-card-done")).toHaveText(`${taken} applied to Health`);
    await expect.poll(foeHealth).toBe(10 - taken);

    // the hero's Warfare test, the system's own card: its Difficulty is the foe's
    // Health Threshold, its target line says so, and a hit rolls its damage onto
    // the same card: one button puts it on the target
    await gm.evaluate((n) => /** @type {any} */ (game).actors.getName(n).update({ "system.stats.hitThreshold": 1 }), FOE);
    await hero.locator(".sots-grow-row", { hasText: "Warfare" }).locator(".sots-name").click({ button: "right" });
    await expect(gm.locator(".sots-roll-dialog [name=difficulty]")).toHaveValue("1");
    await answer(gm, { spend: "0", damageModifier: "1" });
    const test = gm.locator("#sidebar .chat-message").last();
    await expect(test.locator(".sots-card-target")).toContainText("hits (Health Threshold 1)");
    await expect(test.locator(".sots-card-damage")).toContainText("1d6 + 1");
    const rolled = Number(await test.locator(".sots-card-damage b").textContent());
    const healthNow = await foeHealth();
    await expect(test.locator("[data-sots-apply=health]")).toBeVisible();
    await test.screenshot({ path: "aia-tmp/shots/attack-apply.png" });
    await test.locator("[data-sots-apply=health]").click();
    await expect(test.locator(".sots-card-done")).toHaveText(`${Math.max(0, rolled - 1)} applied to Health`);
    // Health runs below 0, down to its typed low end
    await expect.poll(foeHealth).toBe(healthNow - Math.max(0, rolled - 1));
    await expect(gm.locator("#sidebar .chat-message").last()).toHaveAttribute("data-message-id", String(await test.getAttribute("data-message-id")));
    // the card keeps the Threshold the attack met: a later edit does not turn the hit into a miss
    await gm.evaluate((n) => /** @type {any} */ (game).actors.getName(n).update({ "system.stats.hitThreshold": 7 }), FOE);
    await gm.evaluate((id) => /** @type {any} */ (globalThis).ui.chat.updateMessage(/** @type {any} */ (game).messages.get(id)), String(await test.getAttribute("data-message-id")));
    await expect(test.locator(".sots-card-target")).toContainText("hits (Health Threshold 1)");
    await gm.evaluate((n) => /** @type {any} */ (game).actors.getName(n).update({ "system.stats.hitThreshold": 1 }), FOE);

    // against two targets, the damage roll names only the one the attack hit
    await gm.evaluate(([a, b]) => {
      for (const t of /** @type {any} */ (globalThis).canvas.tokens.placeables) t.setTarget([a, b].includes(t.name), { releaseOthers: false });
    }, [FOE, FAR]);
    await hero.locator(".sots-grow-row", { hasText: "Warfare" }).locator(".sots-name").click({ button: "right" });
    await answer(gm, { spend: "0", difficulty: "1" });
    const both = gm.locator("#sidebar .chat-message").last();
    await expect(both.locator(".sots-card-target")).toHaveCount(2);
    // only the target the attack hit gets the damage
    await expect(both.locator(".sots-card-target", { hasText: FOE }).locator("[data-sots-apply]")).toHaveCount(1);
    await expect(both.locator(".sots-card-target", { hasText: FAR }).locator("[data-sots-apply]")).toHaveCount(0);

    // with rules values (made up here; the book's come by import): a best thing
    // and an Investigative point add to the attack, a big margin is a critical
    // and reaches more foes, and the damage roll comes with the dice it earned
    await gm.evaluate(async (name) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "rules", { bestBonus: 2, attackSpendBonus: 3, critMargin: 4, cleaveRank: 1, cleaveStep: 2 });
      const pc = g.actors.getName(name);
      await pc.items.find((/** @type {any} */ i) => i.name === "Warfare").update({ "system.rating": 4, "system.pool": 4 });
      await pc.items.find((/** @type {any} */ i) => i.type === "investigativeAbility").update({ "system.rating": 2, "system.pool": 2 });
      await pc.setFlag("sots-extras", "sheet", { best: [{ id: "b1", text: "a made-up delight", mark: false }] });
    }, HERO);
    await target(FOE);
    await hero.locator(".sots-grow-row", { hasText: "Warfare" }).locator(".sots-name").click({ button: "right" });
    const dialog = gm.locator(".sots-roll-dialog");
    await (await bring(dialog, "point")).selectOption({ index: 1 });
    await answer(gm, { spend: "2", difficulty: "1" });
    const boosted = gm.locator("#sidebar .chat-message").last();
    // one line says how the system's Difficulty was made, and nothing says it twice
    await expect(boosted.locator(".sots-card-how summary")).toHaveText("Difficulty 1 = 1 − 3");
    await expect(boosted.locator(".sots-card-how li", { hasText: "Never below 1" })).toHaveCount(1);
    await expect(boosted.locator(".sots-card-bonus")).toHaveCount(0);
    // the best thing goes on the card once the die is seen, and only one to a roll
    await boosted.screenshot({ path: "aia-tmp/shots/best-card.png" });
    await boosted.locator("[data-sots-best]").click();
    await gm.locator("#context-menu .context-item", { hasText: "a made-up delight" }).click();
    await expect(boosted.locator(".sots-best-icon.is-used")).toHaveAttribute("aria-label", "+2 for a best thing in life: a made-up delight");
    // at least 1 + 2 + 5 = 8 against Threshold 1: a critical, and three more foes in reach
    await expect(boosted.locator(".is-crit")).toHaveText("critical");
    await expect(boosted.locator(".sots-card-extra")).toHaveText(/may also attack [3-6] more nearby/u);
    expect(await gm.evaluate((name) => {
      const pc = /** @type {any} */ (game).actors.getName(name);
      return [pc.getFlag("sots-extras", "sheet").best[0].mark, pc.items.find((/** @type {any} */ i) => i.type === "investigativeAbility").system.pool];
    }, HERO)).toEqual([true, 1]);
    // the dice the hit earned: the spend's floor and the critical's die
    await expect(boosted.locator(".sots-card-damage")).toContainText("1d6 (at least 2, the points spent) + 1d6");
    expect(Number(await boosted.locator(".sots-card-damage b").textContent())).toBeGreaterThanOrEqual(3);
    await boosted.screenshot({ path: "aia-tmp/shots/attack-card.png" });

    // a maneuver: no damage roll; the defender accepts the effect or takes the
    // result less the rules' value (made up here) and their Armor of 1
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "rules", { maneuverLoss: 1 }));
    const before = await foeHealth();
    await hero.locator(".sots-grow-row", { hasText: "Warfare" }).locator(".sots-name").click({ button: "right" });
    await answer(gm, { spend: "0", difficulty: "1", maneuver: "drops the knife" });
    const move = gm.locator("#sidebar .chat-message").last();
    await expect(move.locator(".sots-card-maneuver")).toHaveText("Maneuver: drops the knife");
    await expect(move.locator(".sots-card-damage")).toHaveCount(0);
    // less what a refusal is spared, and its Armor
    const result = Number(await move.locator(".dice-total").first().textContent());
    await move.locator("[data-sots-maneuver=take]").click();
    await expect(move.locator(".sots-card-done")).toHaveText(`took ${Math.max(0, result - 2)} Health instead`);
    await expect.poll(foeHealth).toBe(before - Math.max(0, result - 2));
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "rules", {}));

    // a foe the book gives no Health at all is hit by nothing there, whatever the roll
    const none = (/** @type {boolean} */ on) => gm.evaluate(([n, v]) => /** @type {any} */ (globalThis).canvas.tokens.placeables.find((/** @type {any} */ t) => t.name === n).actor.setFlag("sots-extras", "foe", { none: { health: v } }), /** @type {const} */ ([FOE, on]));
    await none(true);
    await hero.locator(".sots-grow-row", { hasText: "Warfare" }).locator(".sots-name").click({ button: "right" });
    await answer(gm, { spend: "0", difficulty: "1" });
    const spared = gm.locator("#sidebar .chat-message").last();
    await expect(spared.locator(".sots-card-target .is-miss")).toHaveText("No Health to hit");
    await expect(spared.locator(".sots-card-damage, [data-sots-apply]")).toHaveCount(0);
    await none(false);

    // a hand-made ability with no printed key does damage once the GM says what
    // it hurts: the rules read the item's role, never a name or a key
    await gm.evaluate(async ([hero, foe]) => {
      const g = /** @type {any} */ (game);
      await g.actors.getName(hero).createEmbeddedDocuments("Item", [{ name: "Knife throwing", type: "generalAbility", system: { categoryId: "General", rating: 2, pool: 2 } }]);
      await /** @type {any} */ (globalThis).canvas.tokens.placeables.find((/** @type {any} */ t) => t.name === foe).actor.update({ "system.resources.health.value": 10 });
    }, [HERO, FOE]);
    const knife = hero.locator(".sots-grow-row", { hasText: "Knife throwing" });
    await expect(knife.locator("[data-action=damage]")).toHaveCount(0);
    await knife.locator(".sots-name").click({ button: "right" });
    await gm.locator(".sots-roll-dialog [data-action=toggleControls]").click();
    await gm.locator("#context-menu li", { hasText: "What it does" }).click();
    // the window it opens has the same look: only the roll's own goes
    await expect(gm.locator(".sots-roll-dialog [name=spend]")).toHaveCount(0);
    const does = gm.locator("dialog.application", { hasText: "What it does: Knife throwing" });
    await does.locator("[name=attacks]").check();
    await does.locator("button[data-action=ok]").click();
    await expect(does).toHaveCount(0);
    await expect(knife.locator("[data-action=damage]")).toHaveCount(1);
    const cards = gm.locator("#sidebar .chat-message");
    let count = await cards.count();
    await knife.locator("[data-action=damage]").click({ button: "right" });
    await answer(gm, { dice: "1d6", modifier: "2" });
    await expect(cards).toHaveCount(count + 1);
    const thrown = cards.last();
    const knifeTaken = Math.max(0, Number(await thrown.locator(".dice-total").first().textContent()) - 1);
    await thrown.locator("[data-sots-apply=health]").click();
    await expect(thrown.locator(".sots-card-done")).toHaveText(`${knifeTaken} applied to Health`);
    await expect.poll(foeHealth).toBe(10 - knifeTaken);

    // an Investigative ability may hurt too (a dragon's lore and its breath): one checkbox gives it the crossed swords; its name still spends, the swords attack
    await gm.evaluate((hero) => {
      const actor = /** @type {any} */ (game).actors.getName(hero);
      const group = actor.items.find((/** @type {any} */ i) => i.type === "investigativeAbility").system.categoryId;
      return actor.createEmbeddedDocuments("Item", [{ name: "Dragon ancestry", type: "investigativeAbility", system: { categoryId: group, rating: 2, pool: 2 } }]);
    }, HERO);
    await toTab(hero, "abilities");
    const dragon = hero.locator("[data-item-id]", { hasText: "Dragon ancestry" });
    await dragon.locator(".sots-name").click({ button: "right" });
    await expect(dragon.locator(".sots-swords")).toHaveCount(0);
    await gm.locator(".sots-roll-dialog [data-action=toggleControls]").click();
    await gm.locator("#context-menu li", { hasText: "What it does" }).click();
    await expect(gm.locator(".sots-roll-dialog [name=spend]")).toHaveCount(0);
    const breath = gm.locator("dialog.application", { hasText: "What it does: Dragon ancestry" });
    await breath.locator("[name=attacks]").check();
    await breath.screenshot({ path: "aia-tmp/shots/attack-checkbox.png" });
    await breath.locator("button[data-action=ok]").click();
    await expect(breath).toHaveCount(0);
    await expect(dragon.locator(".sots-swords")).toBeVisible();
    await hero.locator(".sots-group", { has: gm.locator("[data-item-id]", { hasText: "Dragon ancestry" }) }).screenshot({ path: "aia-tmp/shots/attack-swords.png" });
    await dragon.locator(".sots-swords").click({ button: "right" });
    count = await cards.count();
    await answer(gm, { spend: "0" });
    await expect(cards).toHaveCount(count + 1);
    await expect(cards.last().locator(".sots-card-target")).toHaveCount(1);
    await cards.last().screenshot({ path: "aia-tmp/shots/dragon-breath-card.png" });

    // Sorcery hurts Health or Morale, as its hero picked at creation: its damage offers only the pick
    await toTab(hero, "general");
    const sorcery = hero.locator(".sots-grow-row", { hasText: "Sorcery" });
    await sorcery.locator(".sots-name").click({ button: "right" });
    await gm.locator(".sots-roll-dialog [data-action=toggleControls]").click();
    await gm.locator("#context-menu li", { hasText: "What it does" }).click();
    await expect(gm.locator(".sots-roll-dialog [name=spend]")).toHaveCount(0);
    const pick = gm.locator("dialog.application", { hasText: "What it does: Sorcery" });
    await pick.locator("[name=track]").selectOption("morale");
    await pick.locator("button[data-action=ok]").click();
    await expect(pick).toHaveCount(0);
    await expect.poll(() => gm.evaluate((n) => /** @type {any} */ (game).actors.getName(n).items.getName("Sorcery").getFlag("sots-extras", "role").track, HERO)).toBe("morale");
    count = await cards.count();
    await sorcery.locator("[data-action=damage]").click({ button: "right" });
    await answer(gm, { dice: "1d6" });
    await expect(cards).toHaveCount(count + 1);
    const spell = cards.last();
    await expect(spell.locator("[data-sots-apply=morale]")).toHaveCount(1);
    await expect(spell.locator("[data-sots-apply=health]")).toHaveCount(0);

    // the foe's Sway attack, with the hero targeted: read against Morale Threshold 4
    await target(HERO);
    await gm.evaluate(async (name) => {
      const g = /** @type {any} */ (game);
      await g.actors.getName(name).sheet.render({ force: true, position: { left: 920, top: 10, width: 900, height: 680 } });
    }, FOE);
    const foe = gm.locator(".sots-foe");
    count = await cards.count();
    await foe.locator("[data-action=toggleLock]").click();
    await foe.locator("[data-attack=sway] [data-action=attack]").click({ button: "right" });
    await answer(gm, {});
    await expect(cards).toHaveCount(count + 1);
    const attack = gm.locator(`#sidebar .chat-message[data-message-id="${await cards.last().getAttribute("data-message-id")}"]`);
    const roll = Number(await attack.locator(".dice-total").first().textContent());
    await expect(attack.locator(".sots-card-target")).toContainText(`${roll >= 4 ? "hits" : "misses"} (Morale Threshold 4)`);
    await expect(attack.locator(".sots-card-damage")).toHaveCount(roll >= 4 ? 1 : 0);
    // both cards, for the owner to look at
    await gm.evaluate(async () => {
      const F = /** @type {any} */ (foundry);
      for (const app of [...F.applications.instances.values()]) if (app instanceof F.applications.api.DocumentSheetV2) await app.close();
    });
    await gm.locator("#sidebar .chat-log, #sidebar .chat-scroll").first().screenshot({ path: "aia-tmp/shots/damage-cards.png" });
  } finally {
    await gm.evaluate(async ([hero, foeName, scene, previous, far, rules]) => {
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
      if (previous) await g.scenes.get(previous)?.view();
      for (const s of g.scenes.filter((/** @type {any} */ x) => x.name === scene)) await s.delete();
      for (const a of g.actors.filter((/** @type {any} */ x) => [hero, foeName, far].includes(x.name))) await a.delete();
      // a card deleted while another seat still slides it in breaks core's notification
      await new Promise((r) => {
        setTimeout(r, 600);
      });
      for (const m of g.messages.filter((/** @type {any} */ x) => x.speaker?.alias === hero || x.speaker?.alias === foeName)) await m.delete();
      await g.settings.set("sots-extras", "rules", rules);
    }, /** @type {const} */ ([HERO, FOE, SCENE, was, FAR, rulesWas]));
  }
});
