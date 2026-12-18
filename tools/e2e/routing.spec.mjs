/**
 * Where a hit's damage goes, as the ability says: the GM gives the hero's
 * Warfare a route in "What it does" (one more target, drain the fullest
 * General pool first). The damage on a second hero empties that pool before
 * Health takes the rest; the card's follow-up button sends the same damage on
 * to the foe targeted next, once. Everything the spec made is deleted after.
 */
import { expect, test } from "./fixtures.mjs";

const HERO = "sots-extras routing hero";
const VICTIM = "sots-extras routing victim";
const FOE = "sots-extras routing foe";
const SCENE = "sots-extras routing scene";

test("a hit drains a General pool first, then goes on to the next target", async ({ gm }) => {
  const was = await gm.evaluate(() => /** @type {any} */ (game).scenes.viewed?.id ?? null);
  const rulesWas = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"));
  await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "rules", {}));
  try {
    await gm.evaluate(async ([hero, victim, foe, scene]) => {
      const g = /** @type {any} */ (game);
      const F = /** @type {any} */ (foundry);
      for (const app of [...F.applications.instances.values()]) if (app instanceof F.applications.api.DocumentSheetV2) await app.close();
      for (const a of g.actors.filter((/** @type {any} */ x) => [hero, victim, foe].includes(x.name))) await a.delete();
      for (const s of g.scenes.filter((/** @type {any} */ x) => x.name === scene)) await s.delete();
      const made = [];
      for (const name of [hero, victim]) {
        const pc = await F.documents.Actor.create({ name, type: "pc" });
        for (let i = 0; i < 100 && pc.items.size < 35; i++) await new Promise((r) => setTimeout(r, 100));
        made.push(pc);
      }
      const v = made[1];
      const key = (/** @type {string} */ k) => v.items.find((/** @type {any} */ i) => i.getFlag("sots-extras", "key") === k);
      await key("athletics").update({ "system.rating": 3, "system.pool": 3 });
      await key("health").update({ "system.rating": 10, "system.pool": 10 });
      const npc = await F.documents.Actor.create({ name: foe, type: "npc", system: { resources: { health: { min: -12, value: 10, max: 10 } } } });
      const s = await F.documents.Scene.create({ name: scene, width: 1000, height: 800, tokenVision: false });
      for (const t of [...g.user.targets]) t.setTarget(false, { releaseOthers: false });
      for (let i = 0; i < 100 && /** @type {any} */ (globalThis).canvas?.loading; i++) await new Promise((r) => setTimeout(r, 100));
      await s.view();
      for (let i = 0; i < 100 && /** @type {any} */ (globalThis).canvas?.loading; i++) await new Promise((r) => setTimeout(r, 100));
      await s.createEmbeddedDocuments("Token", [
        { actorId: made[0].id, name: hero, x: 100, y: 100 },
        { actorId: v.id, name: victim, x: 300, y: 100 },
        { actorId: npc.id, name: foe, x: 500, y: 100 },
      ]);
    }, /** @type {const} */ ([HERO, VICTIM, FOE, SCENE]));
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (globalThis).canvas.tokens.placeables.filter((/** @type {any} */ t) => t.targetArrows).length)).toBe(3);
    const target = (/** @type {string} */ name) =>
      gm.evaluate((n) => {
        for (const t of /** @type {any} */ (globalThis).canvas.tokens.placeables) t.setTarget(t.name === n, { releaseOthers: false });
      }, name);
    await gm.evaluate(() => {
      const ui = /** @type {any} */ (globalThis).ui;
      ui.sidebar.expand?.();
      ui.sidebar.changeTab("chat", "primary");
    });

    // the GM gives Warfare its route on the sheet
    await gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 980 } }), HERO);
    const hero = gm.locator(".sots-hero:not(.sots-foe)");
    await hero.locator(".sots-grow-row", { hasText: "Warfare" }).locator(".sots-name").click({ button: "right" });
    await gm.locator("#context-menu li", { hasText: "What it does" }).click();
    const dialog = gm.locator("dialog.application");
    await dialog.locator("[name=chain]").fill("1");
    await dialog.locator("[name=drain]").fill("highest-general");
    await dialog.locator("[name=tags]").fill("steel");
    await dialog.locator("button[data-action=ok]").click();
    await expect
      .poll(() => gm.evaluate((n) => /** @type {any} */ (game).actors.getName(n).items.getName("Warfare").getFlag("sots-extras", "role"), HERO))
      .toMatchObject({ chain: 1, drain: ["highest-general"], tags: ["steel"] });

    // damage on the second hero: Athletics, the fullest General pool, empties first
    await target(VICTIM);
    const cards = gm.locator("#sidebar .chat-message");
    let count = await cards.count();
    await hero.locator(".sots-grow-row", { hasText: "Warfare" }).locator("[data-action=damage]").click();
    const roll = gm.locator(".sots-roll-dialog");
    await roll.locator("[name=dice]").fill("1d6");
    await roll.locator("[name=modifier]").fill("4");
    await roll.locator("button[data-action=ok]").click();
    await expect(cards).toHaveCount(count + 1);
    const card = gm.locator(`#sidebar .chat-message[data-message-id="${await cards.last().getAttribute("data-message-id")}"]`);
    const total = Number(await card.locator(".dice-total").first().textContent());
    await card.locator("[data-sots-apply=health]").click();
    await expect(card.locator(".sots-card-done").first()).toHaveText(`${total} applied to Health (3 from Athletics)`);
    // the token's actor: an unlinked token's hurts are its own
    const pool = (/** @type {string} */ k) => gm.evaluate(([n, key]) => /** @type {any} */ (globalThis).canvas.tokens.placeables.find((/** @type {any} */ t) => t.name === n).actor.items.find((/** @type {any} */ i) => i.getFlag("sots-extras", "key") === key).system.pool, [VICTIM, k]);
    await expect.poll(() => pool("athletics")).toBe(0);
    await expect.poll(() => pool("health")).toBe(10 - (total - 3));

    // the follow-up: the same damage, on to the foe targeted next, once
    await target(FOE);
    count = await cards.count();
    await card.locator("[data-sots-follow]").click();
    await expect(cards).toHaveCount(count + 1);
    await expect(card.locator(".sots-card-extra .sots-card-done")).toHaveText("Sent on");
    const next = cards.last();
    await expect(next.locator(".dice-total").first()).toHaveText(String(total));
    await expect(next.locator(".sots-card-name")).toHaveText(FOE);
    await expect(next.locator(".flavor-text, .message-header .flavor-text").first()).toContainText("Warfare, going on");
    await next.locator("[data-sots-apply=health]").click();
    await expect.poll(() => gm.evaluate((n) => /** @type {any} */ (globalThis).canvas.tokens.placeables.find((/** @type {any} */ t) => t.name === n).actor.system.resources.health.value, FOE)).toBe(10 - total);
    await gm.locator("#sidebar .chat-log, #sidebar .chat-scroll").first().screenshot({ path: "aia-tmp/shots/routing-follow-up.png" });
    // the chain's limit is reached: no more follow-ups
    await expect(next.locator("[data-sots-follow]")).toHaveCount(0);
    // the GM takes the hit back: the foe's Health returns and Apply is offered again
    await next.locator("[data-sots-undo=health]").click();
    await expect.poll(() => gm.evaluate((n) => /** @type {any} */ (globalThis).canvas.tokens.placeables.find((/** @type {any} */ t) => t.name === n).actor.system.resources.health.value, FOE)).toBe(10);
    await expect(next.locator("[data-sots-apply=health]")).toBeVisible();
    // and on the hero, the drained pool too
    await card.locator("[data-sots-undo=health]").click();
    await expect.poll(() => pool("athletics")).toBe(3);
    await expect.poll(() => pool("health")).toBe(10);
  } finally {
    await gm.evaluate(async ([hero, victim, foe, scene, previous, rules]) => {
      const g = /** @type {any} */ (game);
      const F = /** @type {any} */ (foundry);
      for (const app of [...F.applications.instances.values()]) if (app instanceof F.applications.api.DocumentSheetV2) await app.close();
      for (const t of [...g.user.targets]) t.setTarget(false, { releaseOthers: false });
      await new Promise((r) => setTimeout(r, 500));
      for (let i = 0; i < 100 && /** @type {any} */ (globalThis).canvas?.loading; i++) await new Promise((r) => setTimeout(r, 100));
      if (previous) await g.scenes.get(previous)?.view();
      for (const s of g.scenes.filter((/** @type {any} */ x) => x.name === scene)) await s.delete();
      for (const a of g.actors.filter((/** @type {any} */ x) => [hero, victim, foe].includes(x.name))) await a.delete();
      await new Promise((r) => setTimeout(r, 600));
      for (const m of g.messages.filter((/** @type {any} */ x) => x.speaker?.alias === hero)) await m.delete();
      await g.settings.set("sots-extras", "rules", rules);
    }, /** @type {const} */ ([HERO, VICTIM, FOE, SCENE, was, rulesWas]));
  }
});
