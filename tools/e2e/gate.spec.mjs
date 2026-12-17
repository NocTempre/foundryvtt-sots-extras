/**
 * The phase 0 gate: a hero and a foe made by hand, a test with a spend and a
 * damage roll, damage marked on a track, an Ally point and a party pool point
 * spent, and every value still there after a reload, with a clean console on
 * both seats.
 */
import { expect, test } from "./fixtures.mjs";

const HERO = "sots-extras gate hero";
const FOE = "sots-extras gate foe";

/**
 * Fills the open roll dialog and presses its button.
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

test("phase 0: enter, roll and track a hero and a foe, and it all persists", async ({ gm }) => {
  // what the world had, put back at the end
  const before = await gm.evaluate(() => ({
    pool: /** @type {any} */ (game).settings.get("sots-extras", "partyPool"),
    factions: /** @type {any} */ (game).settings.get("sots-extras", "factions"),
  }));
  await gm.evaluate(async ([hero, foe]) => {
    const g = /** @type {any} */ (game);
    // sheets other specs left open would match this spec's locators
    for (const app of [...foundry.applications.instances.values()]) if (app instanceof foundry.applications.api.DocumentSheetV2) await app.close();
    for (const a of g.actors.filter((/** @type {any} */ x) => x.name === hero || x.name === foe)) await a.delete();
    for (const m of g.messages.filter((/** @type {any} */ x) => x.speaker?.alias === hero || x.speaker?.alias === foe)) await m.delete();
    await g.settings.set("sots-extras", "partyPool", 3);
    await g.settings.set("sots-extras", "factions", { ...g.settings.get("sots-extras", "factions"), faction2: "Gate faction" });
    const Actor = /** @type {any} */ (foundry.documents.Actor);
    const pc = await Actor.create({ name: hero, type: "pc" });
    for (let i = 0; i < 100 && pc.items.size < 35; i++) await new Promise((r) => setTimeout(r, 100));
    await pc.sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 980 } });
  }, [HERO, FOE]);
  const hero = gm.locator(".sots-hero:not(.sots-foe)");
  await expect(hero.locator(".is-missing")).toHaveCount(0);

  // enter: a profession, ratings, maxima, an Ally line
  await hero.locator("[data-list=profession]").fill("Duelist");
  await hero.locator("[data-list=profession]").press("Tab");
  await expect
    .poll(() => gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).items.find((/** @type {any} */ i) => i.type === "personalDetail")?.name, HERO))
    .toBe("Duelist");
  await hero.locator("[data-action=edit]").click();
  await hero.locator(".sots-grow-row", { hasText: "Warfare" }).locator(".sots-pip").nth(5).click();
  await hero.locator(".sots-row", { hasText: "Taunt" }).locator(".sots-pip").nth(1).click();
  await hero.locator(".sots-track", { hasText: "Health" }).locator(".sots-tpip", { hasText: /^10$/ }).click();
  await hero.locator(".sots-track", { hasText: "Morale" }).locator(".sots-tpip", { hasText: /^8$/ }).click();
  const line = hero.locator(".sots-line-row").first();
  await line.locator("[data-field=slot]").selectOption("faction2");
  await expect(line.locator("[data-field=slot]")).toHaveValue("faction2");
  await hero.locator(".sots-line-row").first().locator(".sots-pip").nth(2).click();
  await hero.locator("[data-action=edit]").click();

  // play: Health refills to its maximum on a refresh; mark damage at 7
  await hero.locator(".sots-track", { hasText: "Health" }).locator(".sots-tpip", { hasText: /^7$/ }).click();
  // spend an Ally point: the line's pool drops from 3 to 2
  await hero.locator(".sots-line-row").first().locator(".sots-pip").nth(2).click();

  // a Warfare test spending 2 against Difficulty 4, then a damage roll
  await hero.locator(".sots-grow-row", { hasText: "Warfare" }).locator(".sots-name").click();
  await answer(gm, { spend: "2", difficulty: "4" });
  await hero.locator(".sots-grow-row", { hasText: "Warfare" }).locator("[data-action=damage]").click();
  await answer(gm, { dice: "1d6", modifier: "1" });

  // spend a party pool point
  await hero.locator("[data-action=partyPool][data-step='-1']").click();

  // a foe by hand
  await gm.evaluate(async (foe) => {
    const npc = await /** @type {any} */ (foundry.documents.Actor).create({ name: foe, type: "npc" });
    await npc.sheet.render({ force: true, position: { left: 920, top: 10, width: 620, height: 780 } });
  }, FOE);
  const foe = gm.locator(".sots-foe");
  await expect(foe).toBeVisible();
  await foe.locator("[name='system.resources.health.max']").fill("12");
  await foe.locator("[name='system.resources.health.max']").blur();
  await foe.locator("[name='system.resources.health.value']").fill("12");
  await foe.locator("[name='system.resources.health.value']").blur();
  await foe.locator("[name='system.stats.hitThreshold']").fill("4");
  await foe.locator("[name='system.stats.hitThreshold']").blur();
  await foe.locator("[name='flags.sots-extras.foe.attacks.sway.bonus']").fill("2");
  await foe.locator("[name='flags.sots-extras.foe.attacks.sway.bonus']").blur();
  await foe.locator("[name='flags.sots-extras.foe.pool.max']").fill("6");
  await foe.locator("[name='flags.sots-extras.foe.pool.max']").blur();
  for (let i = 0; i < 6; i++) await foe.locator("[data-action=step][data-what=pool][data-step='1']").click();
  await foe.locator("[data-action=step][data-what=health][data-step='-1']").click();
  await foe.locator("[data-attack=sway] [data-action=attack]").click();
  await answer(gm, {});
  await expect(foe.locator(".sots-foe-pool")).toHaveText("6");

  const read = () =>
    gm.evaluate(([heroName, foeName]) => {
      const g = /** @type {any} */ (game);
      const pc = g.actors.getName(heroName);
      const npc = g.actors.getName(foeName);
      const ab = (/** @type {string} */ n) => pc.items.find((/** @type {any} */ i) => i.name === n)?.system;
      const al = pc.getFlag("sots-extras", "allegiance");
      return {
        warfare: [ab("Warfare").rating, ab("Warfare").pool],
        taunt: ab("Taunt").rating,
        health: [pc.system.resources.health.value, pc.system.resources.health.max],
        morale: pc.system.resources.morale.max,
        profession: pc.items.find((/** @type {any} */ i) => i.type === "personalDetail" && i.system.slotIndex === -1)?.name,
        ally: [al.lines[0].slot, al.slots.faction2.ally.rating, al.slots.faction2.ally.pool],
        party: g.settings.get("sots-extras", "partyPool"),
        foe: [npc.system.resources.health.value, npc.system.resources.health.max, npc.system.stats.hitThreshold, npc.getFlag("sots-extras", "foe").attacks.sway.bonus, npc.getFlag("sots-extras", "foe").pool.value],
        chat: g.messages.filter((/** @type {any} */ m) => m.speaker?.alias === heroName || m.speaker?.alias === foeName).length,
      };
    }, [HERO, FOE]);
  const expected = {
    warfare: [6, 4],
    taunt: 2,
    health: [7, 10],
    morale: 8,
    profession: "Duelist",
    ally: ["faction2", 3, 2],
    party: 2,
    foe: [11, 12, 4, 2, 6],
    chat: 3,
  };
  await expect.poll(read).toEqual(expected);

  await gm.reload();
  await gm.waitForFunction(() => /** @type {any} */ (game).ready === true, undefined, { timeout: 60_000 });
  expect(await read()).toEqual(expected);

  // the filled sheet, for comparison with the blank one, tall enough to show it whole
  await gm.setViewportSize({ width: 1400, height: 1240 });
  await gm.evaluate(async (name) => {
    await /** @type {any} */ (game).actors.getName(name).sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 1160 } });
  }, HERO);
  const sheet = gm.locator(".sots-hero:not(.sots-foe)");
  await expect(sheet.locator(".sots-name", { hasText: "Warfare" })).toBeVisible();
  await gm.evaluate(() => document.fonts.ready);
  await sheet.screenshot({ path: "aia-tmp/shots/hero-filled.png" });

  await gm.evaluate(async ([heroName, foeName, was]) => {
    const g = /** @type {any} */ (game);
    for (const app of [...foundry.applications.instances.values()]) if (app instanceof foundry.applications.api.DocumentSheetV2) await app.close();
    for (const m of g.messages.filter((/** @type {any} */ x) => x.speaker?.alias === heroName || x.speaker?.alias === foeName)) await m.delete();
    for (const a of g.actors.filter((/** @type {any} */ x) => x.name === heroName || x.name === foeName)) await a.delete();
    await g.settings.set("sots-extras", "partyPool", was.pool);
    await g.settings.set("sots-extras", "factions", was.factions);
  }, /** @type {const} */ ([HERO, FOE, before]));
});
