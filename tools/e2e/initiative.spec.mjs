/**
 * Initiative passed from actor to actor: the system's turn-passing tracker,
 * which the module's preset turns on, and a card each turn from which the
 * player whose hero has it passes it on, to anyone left to act, a foe too.
 * What the spec made is deleted after.
 */
import { expect, test } from "./fixtures.mjs";

const ONE = "sots-extras initiative one";
const TWO = "sots-extras initiative two";

test("the player whose hero has the turn passes it to another", { tag: ["@core.64.13", "@lf.3.9"] }, async ({ gm, player }) => {
  const playerId = await player.evaluate(() => String(/** @type {any} */ (game).user.id));
  /** @type {string|null} */
  let combat = null;
  try {
    combat = await gm.evaluate(async ([one, two, id]) => {
      const g = /** @type {any} */ (game);
      for (const a of g.actors.filter((/** @type {any} */ x) => [one, two].includes(x.name))) await a.delete();
      const a = await g.actors.documentClass.create({ name: one, type: "pc", ownership: { [id]: 3 } });
      const b = await g.actors.documentClass.create({ name: two, type: "pc" });
      // ranks to attack with: without any, the GM alone gives a hero the turn while the world has that rule (unrated.spec.mjs)
      for (const x of [a, b]) {
        // a hero's own items arrive after it does
        for (let i = 0; i < 100 && !x.items.getName("Warfare"); i++) {
          await new Promise((r) => {
            setTimeout(r, 100);
          });
        }
        await x.items.getName("Warfare").update({ "system.rating": 1 });
      }
      const c = await /** @type {any} */ (globalThis).CONFIG.Combat.documentClass.create({ active: true });
      await c.createEmbeddedDocuments("Combatant", [{ actorId: a.id }, { actorId: b.id }]);
      await c.startCombat();
      return c.id;
    }, /** @type {const} */ ([ONE, TWO, playerId]));
    expect(await gm.evaluate((id) => /** @type {any} */ (game).combats.get(id).type, combat)).toBe("turnPassing");
    const row = (/** @type {import("@playwright/test").Page} */ page, /** @type {string} */ name) => page.locator("#combat li.combatant", { hasText: name }).locator("button[title=Turn]");
    const onTurn = () => gm.evaluate((id) => /** @type {any} */ (game).combats.get(id).combatant?.name ?? null, combat);
    for (const page of [gm, player]) {
      await page.evaluate(() => {
        const bar = /** @type {any} */ (globalThis).ui.sidebar;
        bar.changeTab("combat", "primary");
        bar.toggleExpanded(true);
      });
    }
    // pass cards earlier specs' fights left in the log
    const earlier = await player.locator("#chat .chat-message", { has: player.locator(".sots-pass-card") }).count();
    // the GM gives the player's hero the first turn; the player passes it on
    await row(gm, ONE).click();
    await expect.poll(onTurn).toBe(ONE);
    for (const page of [gm, player]) await page.evaluate(() => /** @type {any} */ (globalThis).ui.sidebar.changeTab("chat", "primary"));
    const first = player.locator("#chat .chat-message", { has: player.locator(".sots-pass-card") }).last();
    await expect(first).toContainText(ONE);
    // one card for the turn, however it was given
    await gm.waitForTimeout(500);
    await expect(player.locator("#chat .chat-message", { has: player.locator(".sots-pass-card") })).toHaveCount(earlier + 1);
    await first.screenshot({ path: "aia-tmp/shots/turn-card.png" });
    const firstId = await first.getAttribute("data-message-id");
    const card = player.locator(`#chat [data-message-id="${firstId}"]`);
    const pass = card.locator("[data-sots-pass]");
    await expect(pass).toHaveText([TWO]);
    await pass.click();
    await expect.poll(onTurn).toBe(TWO);
    // the round's last turn: its card offers everyone for the next round, and the old card is spent
    const last = gm.locator("#chat .chat-message", { has: gm.locator(".sots-pass-card") }).last();
    await expect(last).toContainText(TWO);
    await expect(last.locator("[data-sots-pass][data-round]")).toHaveText([ONE, TWO]);
    const lastId = await last.getAttribute("data-message-id");
    await expect(card.locator("[data-sots-pass]")).toBeDisabled();
    const old = gm.locator(`#chat [data-message-id="${firstId}"] [data-sots-pass]`);
    await expect(old).toBeDisabled();
    // the GM, acting for the last, opens the next round with them again
    await gm.locator(`#chat [data-message-id="${lastId}"] [data-sots-pass]`, { hasText: TWO }).click();
    await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).combats.get(id).round, combat)).toBe(2);
    await expect.poll(onTurn).toBe(TWO);
    // the fight ends in the middle of a turn: its last card is spent too
    const open = gm.locator("#chat .chat-message", { has: gm.locator(".sots-pass-card") }).last().locator("[data-sots-pass]");
    await expect(open).toHaveText([ONE]);
    await expect(open).toBeEnabled();
    await gm.evaluate((id) => /** @type {any} */ (game).combats.get(id).delete(), combat);
    await expect(open).toBeDisabled();
  } finally {
    await gm.evaluate(async ([one, two, id]) => {
      const g = /** @type {any} */ (game);
      if (id) await g.combats.get(id)?.delete();
      // a card deleted while another seat still slides it in breaks core's notification
      await new Promise((r) => {
        setTimeout(r, 600);
      });
      for (const m of g.messages.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "pass")?.combat === id)) await m.delete();
      for (const a of g.actors.filter((/** @type {any} */ x) => [one, two].includes(x.name))) await a.delete();
    }, /** @type {const} */ ([ONE, TWO, combat]));
  }
});
