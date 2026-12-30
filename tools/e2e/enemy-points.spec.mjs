/**
 * What the GM does with a point of a hero's Enemy, from a foe's attack and on
 * the card of the hero's own maneuver, and what a few things in Gear do: a
 * badge, a whistle, two items for one hand, and a true name kept for its
 * person. Invented names and numbers; all it made is deleted.
 */
import fs from "node:fs";
import { bring, expect, test } from "./fixtures.mjs";
import { aimAt, stageFight, strikeFight } from "./fight-stage.mjs";

const SHOTS = "aia-tmp/shots/enemy";
const RULES = { maneuverLoss: 2, enemyRaise: 4, enemyEase: 3, enemyDice: 2, gearFire: 2, gearDisguise: 2, tables: { hazards: [{ kind: "Steam", name: "a wisp", modifier: 3, armor: true }] } };

test("an Enemy's point turns a fight against a hero, and gear does what its page says", { tag: ["@core.121.20", "@core.131.4", "@core.134.5", "@core.134.16", "@core.135.9", "@core.135.12", "@core.137.13", "@core.210.13"] }, async ({ gm, player }) => {
  test.setTimeout(240_000);
  fs.mkdirSync(SHOTS, { recursive: true });
  const ids = await stageFight(gm, player, "sots-extras enemy check", [
    { key: "hero", name: "Mira", type: "pc", own: true, abilities: { Warfare: 12, Health: 12 }, flags: { "sots-extras": { sheet: { allegiances: [{ id: "e1", name: "The Porters", side: "against", rating: 3, pool: 3 }] } } } },
    { key: "foe", name: "Bruiser", type: "npc", system: { stats: { hitThreshold: 3 }, resources: { health: { min: -12, value: 30, max: 30 } } } },
  ]);
  try {
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), RULES);
    const left = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "sheet").allegiances[0].pool, ids.actors.hero);
    const card = (/** @type {number} */ back = 1) => gm.evaluate((n) => /** @type {any} */ (game).messages.contents.filter((/** @type {any} */ m) => m.getFlag("sots-extras", "card")?.kind === "attack").at(-n)?.getFlag("sots-extras", "card"), back);
    const board = gm.locator(".sots-roll-dialog");
    const foeAttacks = async () => {
      await gm.evaluate(async ([id, uuid]) => {
        const { rollFoeAttack } = await import(new URL("/modules/sots-extras/scripts/sheet/foe-rolls.mjs", location.href).href);
        for (const x of /** @type {any} */ (globalThis).canvas.tokens.placeables) x.setTarget(x.document.uuid === uuid, { releaseOthers: false });
        void rollFoeAttack({ board: true, actor: /** @type {any} */ (game).actors.get(id), name: "Shove", ability: "warfare", bonus: 10, tracks: ["health"], dodgeable: false });
      }, [ids.actors.foe, ids.tokens.hero]);
      await expect(board).toBeVisible();
    };

    // a maneuver against the hero is harder by the book's number, or the one typed over it
    await foeAttacks();
    await (await bring(board, "maneuver")).fill("falls down");
    await (await bring(board, "enemy")).selectOption("e1|raise");
    await expect(board.locator("[name=enemyBy]")).toHaveValue("4");
    await board.locator("[name=enemyBy]").fill("5");
    await board.screenshot({ path: `${SHOTS}/board.png` });
    await board.locator("button[data-action=ok]").click();
    await expect(board).toHaveCount(0);
    await expect.poll(left).toBe(2);
    await expect.poll(async () => (await card())?.raised).toBe(5);

    // a hit has more dice; the point is a line with an Undo
    await foeAttacks();
    await (await bring(board, "enemy")).selectOption("e1|die");
    await board.locator("button[data-action=ok]").click();
    await expect(board).toHaveCount(0);
    await expect.poll(async () => (await card())?.damage?.formula).toMatch(/\+ 2d6/u);
    await expect.poll(left).toBe(1);
    const line = gm.locator("#sidebar .chat-message", { hasText: "The Porters" }).last();
    await line.locator("button", { hasText: "Undo" }).click();
    await expect.poll(left).toBe(2);

    // the hero's own maneuver is easier to survive
    await aimAt(player, ids.tokens.foe);
    await player.evaluate(async (id) => {
      const rolls = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
      void rolls.rollTest(/** @type {any} */ (game).actors.get(id).items.getName("Warfare"), { board: true });
    }, ids.actors.hero);
    const dialog = player.locator(".sots-roll-dialog");
    await dialog.locator("[name=spend]").fill("9");
    await (await bring(dialog, "maneuver")).fill("drops the sword");
    await expect(dialog.locator("[name=enemy]")).toHaveCount(0);
    await dialog.locator("button[data-action=ok]").click();
    // the hero's own card, not the foe's above it
    await expect(gm.locator("#sidebar .chat-message").last().locator("[data-sots-grudge]")).toBeVisible();
    const take = gm.locator("#sidebar [data-sots-maneuver=take]").last();
    const n = Number((await take.textContent())?.match(/\d+/u)?.[0]);
    await gm.locator("#sidebar [data-sots-grudge]").last().click();
    await board.locator("[name=enemy]").selectOption("e1|ease");
    await board.locator("button[data-action=ok]").click();
    await expect(board).toHaveCount(0);
    await expect(take).toHaveText(`Take ${n - 3} Health instead`);
    expect(await left()).toBe(1);
    await expect(player.locator("[data-sots-grudge]")).toHaveCount(0);
    await gm.locator("#sidebar .chat-message", { has: gm.locator("[data-sots-maneuver=take]") }).last().screenshot({ path: `${SHOTS}/card.png` });

    // the GM spends the last point from the hero's sheet: the card is the GMs' alone
    const told = (/** @type {import("@playwright/test").Page} */ page) => page.locator("#sidebar .chat-message", { hasText: "The Porters" });
    const seen = [await told(gm).count(), await told(player).count()];
    await gm.evaluate(async (id) => {
      const { sheet } = /** @type {any} */ (game).actors.get(id);
      await sheet.render(true);
      sheet.changeTab("abilities", "primary");
    }, ids.actors.hero);
    await gm.locator(".sots-extras.sheet [data-entry=e1] [data-action=allegiance][data-n='1']").click();
    await expect.poll(left).toBe(0);
    await expect(told(gm)).toHaveCount(seen[0] + 1);
    await expect(told(player)).toHaveCount(seen[1]);
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.close(), ids.actors.hero);

    // gear: two things for one hand, a badge's Favor, a whistle
    const gear = await gm.evaluate(async (id) => {
      const actor = /** @type {any} */ (game).actors.get(id);
      const made = await actor.createEmbeddedDocuments("Item", [
        { name: "Buckler", type: "equipment", system: { categoryId: "protective", fields: { location: "Off Hand", armor: 1 } } },
        { name: "Lantern shield", type: "equipment", system: { categoryId: "protective", fields: { location: "Off-hand", armor: 1 } } },
        { name: "Great cloak", type: "equipment", system: { categoryId: "protective", fields: { location: "Primary and Off Hand", grit: 1 } } },
        { name: "Porter's badge", type: "equipment", system: { categoryId: "general", fields: { favor: 2 } } },
        { name: "Tin whistle", type: "equipment", system: { categoryId: "general", fields: { rolls: "1-6 minutes" } } },
      ]);
      const { wear } = await import(new URL("/modules/sots-extras/scripts/rules/worn.mjs", location.href).href);
      const by = (/** @type {string} */ name) => made.find((/** @type {any} */ i) => i.name === name);
      const on = () => actor.items.filter((/** @type {any} */ i) => i.getFlag("sots-extras", "worn")).map((/** @type {any} */ i) => i.name);
      const seen = [];
      for (const name of ["Buckler", "Lantern shield", "Great cloak"]) {
        await wear(by(name));
        seen.push(on());
      }
      await actor.sheet.render(true);
      actor.sheet.changeTab("inventory", "primary");
      return seen;
    }, ids.actors.hero);
    expect(gear).toEqual([["Buckler"], ["Lantern shield"], ["Great cloak"]]);
    const row = (/** @type {string} */ name) => gm.locator(".sots-extras.sheet [data-gear]", { has: gm.locator(`input[value="${name}"]`) });
    await row("Porter's badge").locator("[data-action=use]").click();
    const last = gm.locator("#sidebar .chat-message").last();
    await expect(last).toContainText("Uses left: 1");
    await expect(last).toContainText("SotS p. 134");
    await last.screenshot({ path: `${SHOTS}/badge.png` });
    await row("Tin whistle").locator("[data-action=use]").click();
    await expect(last).toContainText(/[1-6] minutes/u);
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.close(), ids.actors.hero);

    // a true name is kept by the id of whose it is
    await gm.evaluate(async (id) => {
      const { addEffect } = await import(new URL("/modules/sots-extras/scripts/rules/effect-form.mjs", location.href).href);
      void addEffect(/** @type {any} */ (game).actors.get(id), "knowsName");
    }, ids.actors.hero);
    await board.locator("[name=person]").selectOption({ label: "Bruiser" });
    await board.locator("button[data-action=ok]").click();
    await expect(board).toHaveCount(0);
    await expect.poll(() => gm.evaluate((id) => Object.values(/** @type {any} */ (game).actors.get(id).flags["sots-extras"]?.now?.knows ?? {}), ids.actors.hero)).toEqual([1]);

    // a disguise is offered on every Stealth test of the scene, and counts where the hero would be recognized
    await gm.evaluate(async (id) => {
      const m = await import(new URL("/modules/sots-extras/scripts/rules/effects.mjs", location.href).href);
      await m.putOn(/** @type {any} */ (game).actors.get(id), m.readyOf("disguised"));
    }, ids.actors.hero);
    await player.waitForFunction((id) => /** @type {any} */ (game).actors.get(id).flags["sots-extras"]?.now?.disguise === 2, ids.actors.hero);
    for (let i = 0; i < 2; i++) {
      await player.evaluate(async (id) => {
        const rolls = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
        void rolls.rollTest(/** @type {any} */ (game).actors.get(id).items.getName("Stealth"), { board: true, difficulty: 6 });
      }, ids.actors.hero);
      await expect(dialog.locator("[name=disguise]")).not.toBeChecked();
      await dialog.locator("[name=disguise]").check();
      await expect(dialog.locator("[name=final]")).toHaveValue("4");
      await dialog.locator("button[data-action=ok]").click();
      await expect(dialog).toHaveCount(0);
    }

    // a damped fire takes its number off the fire
    await gm.evaluate(() => {
      /** @type {any} */ (globalThis).ui.controls.controls.sotsScreen.tools.hazards.onChange(new Event("x"));
    });
    const hazard = gm.locator(".sots-hazard-dialog");
    await hazard.locator("[name=stone]").check();
    await expect(hazard.locator("[name=change]")).toHaveValue("-2");
    await expect(hazard.locator(".sots-hazard-does")).toContainText("1d6 + 1");
    await hazard.screenshot({ path: `${SHOTS}/fire-damped.png` });
    await hazard.locator("[data-action=close]").click();
  } finally {
    await strikeFight(gm, player, ids);
  }
});
