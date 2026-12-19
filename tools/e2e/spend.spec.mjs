/**
 * Investigative points spent outside an attack, with made-up rules values
 * (the book's come by import): one on a related General test gives its bonus,
 * and in combat one buys Armor or a Threshold for the round, gone when the
 * round turns. What the spec made is deleted after.
 */
import { expect, test } from "./fixtures.mjs";

const HERO = "sots-extras spend hero";
const RULES = { alertRank: 2, generalSpendBonus: 2, spendSoak: 5, spendThreshold: 1 };

test("an Investigative point helps a General test, or stands firmer for a round", async ({ gm }) => {
  const was = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"));
  /** @type {string|null} */
  let combat = null;
  try {
    combat = await gm.evaluate(async ([name, rules]) => {
      const g = /** @type {any} */ (game);
      const F = /** @type {any} */ (foundry);
      for (const a of g.actors.filter((/** @type {any} */ x) => x.name === name)) await a.delete();
      await g.settings.set("sots-extras", "rules", rules);
      const pc = await F.documents.Actor.create({ name, type: "pc", system: { stats: { hitThreshold: 3, armor: 1 } } });
      for (let i = 0; i < 100 && pc.items.size < 35; i++) await new Promise((r) => setTimeout(r, 100));
      await pc.items.find((/** @type {any} */ i) => i.name === "Charm").update({ "system.rating": 3, "system.pool": 3 });
      await pc.items.find((/** @type {any} */ i) => i.name === "Stealth").update({ "system.rating": 2, "system.pool": 2 });
      await pc.sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 900 } });
      const c = await /** @type {any} */ (globalThis).CONFIG.Combat.documentClass.create({ active: true });
      await c.createEmbeddedDocuments("Combatant", [{ actorId: pc.id }]);
      await c.startCombat();
      return c.id;
    }, /** @type {const} */ ([HERO, RULES]));
    const sheet = gm.locator(".sots-hero:not(.sots-foe)");
    const dialog = gm.locator(".sots-roll-dialog");
    const now = (/** @type {string} */ key) =>
      gm.evaluate(async ([name, k]) => {
        const { statNow } = await import(new URL("/modules/sots-extras/scripts/rules/round-boost.mjs", location.href).href);
        return statNow(/** @type {any} */ (game).actors.getName(name), k);
      }, /** @type {const} */ ([HERO, key]));

    // a General test offers the point for its bonus
    await sheet.locator(".sots-grow-row", { hasText: "Stealth" }).locator(".sots-name").click();
    await expect(dialog.locator("[name=point] option").nth(1)).toHaveText("Charm (3)");
    await expect(dialog.locator(".form-group", { has: gm.locator("[name=point]") }).locator("label")).toHaveText("Spend an Investigative point (+2)");
    await expect(dialog.locator("[name=watch], [name=notice]")).toHaveCount(0);
    await dialog.locator("[data-action=close]").click();
    await expect(dialog).toHaveCount(0);

    // a watcher's senses make sneaking harder, and the hero's Vigilance helps them notice: both on the card
    await gm.evaluate(async (name) => {
      const g = /** @type {any} */ (game);
      await g.actors.getName(name).items.find((/** @type {any} */ i) => i.name === "Vigilance").update({ "system.rating": 2, "system.pool": 2 });
      const foe = await /** @type {any} */ (foundry).documents.Actor.create({ name: `${name} goose`, type: "npc", system: { stats: { alertness: 3 } } });
      const scene = await /** @type {any} */ (foundry).documents.Scene.create({ name: `${name} yard`, width: 1000, height: 1000 });
      await scene.createEmbeddedDocuments("Token", [{ name: "goose", actorId: foe.id, x: 100, y: 100 }]);
      return scene.id;
    }, HERO).then(async (id) => {
      const still = () => gm.waitForFunction(() => !(/** @type {any} */ (globalThis).canvas.loading));
      await still();
      await gm.evaluate((s) => /** @type {any} */ (game).scenes.get(s).view(), id);
      await still();
    });
    await sheet.locator(".sots-grow-row", { hasText: "Stealth" }).locator(".sots-name").click();
    await dialog.locator("[name=difficulty]").fill("6");
    await dialog.locator("[name=watch]").selectOption({ label: "goose on the lookout (+3)" });
    await expect(dialog.locator(".form-group", { has: gm.locator("[name=notice]") }).locator("label")).toHaveText("Noticing something (+4 Alertness)");
    await dialog.locator("[name=notice]").check();
    await gm.screenshot({ path: "aia-tmp/shots/watched.png" });
    await dialog.locator("button[data-action=ok]").click();
    await expect(dialog).toHaveCount(0);
    const card = gm.locator("#chat .message, #chat-notifications .message", { hasText: "on the lookout" }).last();
    await expect(card).toContainText("Difficulty 5");

    // a spend for the round: Armor at least 5, the Threshold up 1
    const spend = async (/** @type {string} */ boost) => {
      await gm.evaluate(async (name) => {
        const { spendInvestigative } = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
        void spendInvestigative(/** @type {any} */ (game).actors.getName(name).items.find((/** @type {any} */ i) => i.name === "Charm"));
      }, HERO);
      await dialog.locator("[name=boost]").selectOption(boost);
      await dialog.locator("button[data-action=ok]").click();
      await expect(dialog).toHaveCount(0);
    };
    await spend("armor");
    await spend("hitThreshold");
    await expect.poll(() => now("armor")).toBe(5);
    expect(await now("hitThreshold")).toBe(4);
    expect(await gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).items.find((/** @type {any} */ i) => i.name === "Charm").system.pool, HERO)).toBe(1);

    // the next round, they are gone
    await gm.evaluate((id) => /** @type {any} */ (game).combats.get(id).nextRound(), combat);
    await expect.poll(() => now("armor")).toBe(1);
    expect(await now("hitThreshold")).toBe(3);
  } finally {
    await gm.waitForFunction(() => !(/** @type {any} */ (globalThis).canvas.loading));
    await gm.evaluate(async ([name, rules, id]) => {
      const g = /** @type {any} */ (game);
      const F = /** @type {any} */ (foundry);
      for (const app of [...F.applications.instances.values()]) if (app instanceof F.applications.api.DocumentSheetV2 || app.options?.classes?.includes("sots-roll-dialog")) await app.close();
      if (id) await g.combats.get(id)?.delete();
      // a card deleted while another seat still slides it in breaks core's notification
      await new Promise((r) => setTimeout(r, 600));
      for (const m of g.messages.filter((/** @type {any} */ x) => x.speaker?.alias === name)) await m.delete();
      for (const a of g.actors.filter((/** @type {any} */ x) => x.name.startsWith(name))) await a.delete();
      for (const x of g.scenes.filter((/** @type {any} */ y) => y.name.startsWith(name))) await x.delete();
      await g.settings.set("sots-extras", "rules", rules);
    }, /** @type {const} */ ([HERO, was, combat]));
  }
});
