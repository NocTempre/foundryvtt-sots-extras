/**
 * Corruption with made-up values (the book's come by import): spending it
 * posts the choice it calls for; inward opens the sorcerer's Health test at
 * its Difficulty, outward asks allies for a Morale test whose failure costs
 * Morale. What the spec made is deleted after.
 */
import { expect, test } from "./fixtures.mjs";

const HERO = "sots-extras corruption hero";
const ALLY = "sots-extras corruption ally";
const RULES = { internalBase: 2, internalStep: 2, externalBase: 1, externalStep: 1, externalLoss: 3, tables: { difficulty: [{ n: 4, name: "Fair" }, { n: 6, name: "Grim" }] } };

/**
 * @param {import("@playwright/test").Page} page
 * @param {Record<string, string>} fields
 */
async function answer(page, fields) {
  const dialog = page.locator(".sots-roll-dialog");
  await expect(dialog).toBeVisible();
  for (const [name, value] of Object.entries(fields)) await dialog.locator(`[name="${name}"]`).fill(value);
  await dialog.locator("button[data-action=ok]").click();
  await expect(dialog).toHaveCount(0);
}

test("spending Corruption is addressed inward or outward", { tag: ["@core.101.18", "@core.101.19", "@core.117.11", "@core.118.4", "@lf.8.16", "@lf.8.22"] }, async ({ gm, player }) => {
  const was = await gm.evaluate(() => ({ rules: /** @type {any} */ (game).settings.get("sots-extras", "rules"), character: /** @type {any} */ (game).user.character?.id ?? null }));
  try {
    const mine = await player.evaluate(() => String(/** @type {any} */ (game).user.id));
    await gm.evaluate(async ([name, friend, rules, user]) => {
      const g = /** @type {any} */ (game);
      for (const a of g.actors.filter((/** @type {any} */ x) => [name, friend].includes(x.name))) await a.delete();
      await g.settings.set("sots-extras", "rules", rules);
      const make = (/** @type {string} */ x) => /** @type {any} */ (foundry).documents.Actor.create({ name: x, type: "pc", ownership: { default: 0, [user]: 3 } });
      const [pc, ally] = [await make(name), await make(friend)];
      for (let i = 0; i < 100 && (pc.items.size < 35 || ally.items.size < 35); i++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
      await pc.items.find((/** @type {any} */ i) => i.name === "Corruption").update({ "system.rating": 3, "system.pool": 3 });
      await ally.items.find((/** @type {any} */ i) => i.system.linkToResource && i.system.resourceId === "morale").update({ "system.rating": 5, "system.pool": 5 });
      await g.user.update({ character: ally.id });
      const ui = /** @type {any} */ (globalThis).ui;
      ui.sidebar.expand?.();
      ui.sidebar.changeTab("chat", "primary");
    }, /** @type {const} */ ([HERO, ALLY, RULES, mine]));
    const spend = () =>
      gm.evaluate(async (name) => {
        const { spendInvestigative } = await import(new URL("/modules/sots-extras/scripts/sheet/spend-board.mjs", location.href).href);
        void spendInvestigative(/** @type {any} */ (game).actors.getName(name).items.find((/** @type {any} */ i) => i.name === "Corruption"));
      }, HERO);
    const card = () => gm.locator("#sidebar .sots-corruption-card").last();

    // two points inward: the Health test at 2 + 2 x 2
    await spend();
    await answer(gm, { spend: "2" });
    await expect(card().locator("[data-sots-corruption=inward]")).toHaveText("Inward: a Difficulty 6 Health test");
    await card().locator("[data-sots-corruption=inward]").click({ button: "right" });
    await expect(gm.locator(".sots-roll-dialog [name=difficulty]")).toHaveValue("6");
    // the quick reference names the Difficulty, and follows what is typed
    await expect(gm.locator(".sots-roll-dialog .sots-roll-levels [aria-pressed=true] span")).toHaveText("Grim");
    await gm.locator(".sots-roll-dialog [name=difficulty]").fill("5");
    await expect(gm.locator(".sots-roll-dialog .sots-roll-levels [aria-pressed=true] span")).toHaveText("Fair");
    await gm.locator(".sots-roll-dialog [data-action=close]").click();
    await expect(gm.locator(".sots-roll-dialog")).toHaveCount(0);
    await expect(gm.locator("#sidebar .chat-message").filter({ has: gm.locator("[data-sots-corruption]") }).last().locator("[data-sots-corruption=outward]")).toBeDisabled();

    // kept in the body, something about it changes: the card says if that shows, and it goes on the sheet
    await gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).items.find((/** @type {any} */ i) => i.name === "Corruption").update({ "system.pool": 3 }), HERO);
    await spend();
    await answer(gm, { spend: "1" });
    // the card before this one is answered: its button is off
    await expect(card().locator("[data-sots-corruption=inward]")).toHaveText("Inward: a Difficulty 4 Health test");
    await card().locator("[data-sots-corruption=inward]").click({ button: "right" });
    await answer(gm, { spend: "0", difficulty: "20" });
    const change = gm.locator("#sidebar .chat-message", { hasText: "The Corruption shows on" }).last();
    await change.screenshot({ path: "aia-tmp/shots/corruption-shows.png" });
    // the GM rolled it; the hero's player writes it
    await player.evaluate(() => {
      const bar = /** @type {any} */ (globalThis).ui.sidebar;
      bar.changeTab("chat", "primary");
      bar.expand();
    });
    await player.locator("#sidebar .chat-message", { hasText: "The Corruption shows on" }).last().locator("[data-sots-changed]").click();
    await player.locator(".sots-roll-dialog [name=text]").fill("One green ear");
    await player.locator(".sots-roll-dialog button[data-action=ok]").click();
    await expect.poll(() => gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).getFlag("sots-extras", "sheet")?.changes?.at(-1)?.text, HERO)).toBe("One green ear (noticeable)");
    await expect(change.locator("[data-sots-changed]")).toBeDisabled();

    // the board says both ways as the points go on, until a number is typed over; the card names that one
    await gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).items.find((/** @type {any} */ i) => i.name === "Corruption").update({ "system.pool": 3 }), HERO);
    await spend();
    const board = gm.locator(".sots-roll-dialog");
    const way = (/** @type {string} */ name) => board.locator(`[name="way.${name}"]`);
    await expect(way("inward")).toHaveValue("4");
    await way("outward").fill("9");
    await board.locator("[data-stack='1']").click();
    await expect(way("inward")).toHaveValue("6");
    await expect(way("outward")).toHaveValue("9");
    await board.screenshot({ path: "aia-tmp/shots/corruption-board.png" });
    await board.locator("[data-action=close]").click();
    await expect(board).toHaveCount(0);
    await spend();
    await answer(gm, { "spend": "2", "way.loss": "1" });
    await expect(card()).toContainText("Loss set to 1, not 3.");
    await expect(card().locator("[data-sots-corruption=outward]")).toHaveText("Outward: allies test Morale at Difficulty 3, Loss 1");

    await gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).items.find((/** @type {any} */ i) => i.name === "Corruption").update({ "system.pool": 3 }), HERO);
    // one point outward: an ally's Morale test, and a failure costs the Loss
    await spend();
    await answer(gm, { spend: "1" });
    // the card before this one can still be answered too
    await expect(card()).toContainText("Difficulty 2, Loss 3");
    await card().locator("[data-sots-corruption=outward]").click();
    await expect(card().locator("[data-sots-ally-test]")).toHaveText("Roll my Morale test (Difficulty 2, Loss 3)");
    await card().locator("[data-sots-ally-test]").click({ button: "right" });
    await answer(gm, { spend: "0", difficulty: "20" });
    await expect.poll(() => gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).items.find((/** @type {any} */ i) => i.system.linkToResource && i.system.resourceId === "morale").system.pool, ALLY)).toBe(2);
  } finally {
    await gm.evaluate(async ([name, friend, before]) => {
      const g = /** @type {any} */ (game);
      for (const app of [.../** @type {any} */ (foundry).applications.instances.values()]) if (app.options?.classes?.includes("sots-roll-dialog")) await app.close();
      await g.user.update({ character: before.character });
      // a card deleted while another seat still slides it in breaks core's notification
      await new Promise((r) => {
        setTimeout(r, 600);
      });
      for (const m of g.messages.filter((/** @type {any} */ x) => [name, friend].includes(x.speaker?.alias))) await m.delete();
      for (const a of g.actors.filter((/** @type {any} */ x) => [name, friend].includes(x.name))) await a.delete();
      await g.settings.set("sots-extras", "rules", before.rules);
    }, /** @type {const} */ ([HERO, ALLY, was]));
  }
});
