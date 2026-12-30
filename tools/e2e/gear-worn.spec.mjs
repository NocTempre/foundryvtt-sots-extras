/**
 * What gear does while it is on: Armor on the sheet, the fight card and a
 * hit, one thing in one place, a dodge that need only meet, harder swimming,
 * lent Corruption and help with a Maneuver. Made-up values; all it made is
 * deleted.
 */
import fs from "node:fs";
import { bring, expect, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";

const gear = (/** @type {string} */ name, /** @type {string} */ categoryId, /** @type {any} */ fields) => ({ name, type: "equipment", system: { categoryId, fields } });

test("gear that is worn counts, and gear taken off does not", { tag: ["@core.37.12", "@core.75.10", "@core.136.2", "@core.137.5"] }, async ({ gm, player }) => {
  fs.mkdirSync("aia-tmp/shots/gear", { recursive: true });
  const ids = await stageFight(gm, player, "sots-extras gear check", [
    {
      key: "hero", name: "Hero", type: "pc", own: true, abilities: { Athletics: 9, Sorcery: 4, Health: 10, Morale: 8 }, system: { stats: { hitThreshold: 2, armor: 1 } },
      items: [
        gear("Bark coat", "protective", { location: "Body", armor: 4, swim: 7 }),
        gear("Wicker coat", "protective", { location: "Body", armor: 2 }),
        gear("Pot lid", "protective", { location: "Off Hand", meets: true }),
        gear("Damp almanac", "sorcerous", { location: "Head", corruption: 2 }),
        gear("Lucky button", "sorcerous", { location: "Any", maneuver: 5 }),
        gear("Plain lamp", "general", {}),
      ],
    },
    { key: "foe", name: "foe", type: "npc", system: { stats: { hitThreshold: 2 }, resources: { health: { min: -12, value: 20, max: 20 } } }, items: [{ name: "Warfare", type: "sots-extras.ability", system: { kind: "attack", ability: "warfare", tracks: ["health"], dodgeable: true } }] },
  ]);
  const flag = (/** @type {string} */ name, /** @type {string} */ key) => gm.evaluate(([id, n, k]) => /** @type {any} */ (game).actors.get(id).items.getName(n).getFlag("sots-extras", k), [ids.actors.hero, name, key]);
  const roll = player.locator(".sots-roll-dialog");
  const test1 = async (/** @type {string} */ name) => {
    await expect(roll).toHaveCount(0);
    await player.evaluate(async ([id, n]) => {
      const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href);
      void rollTest(/** @type {any} */ (game).actors.get(id).items.getName(n), { board: true });
    }, [ids.actors.hero, name]);
    await expect(roll).toBeVisible();
  };
  try {
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), { talentRank: 5, maneuverLoss: 1, generalSpendBonus: 2, attackSpendBonus: 3 });
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render({ force: true, position: { left: 320, top: 10, width: 900, height: 900 } }), ids.actors.hero);
    const sheet = player.locator(".sots-hero").first();
    await sheet.locator("[data-action=tab][data-tab=inventory]").first().click();
    const line = (/** @type {string} */ name) => sheet.locator("[data-gear]", { has: player.locator(`input[value="${name}"]`) });
    await expect(line("Plain lamp").locator("[data-action=wear]")).toHaveCount(0);
    await line("Wicker coat").locator("[data-action=wear]").click();
    await expect.poll(() => flag("Wicker coat", "worn")).toBe(true);
    // the other coat takes its place
    await line("Bark coat").locator("[data-action=wear]").click();
    await expect.poll(() => flag("Bark coat", "worn")).toBe(true);
    await expect.poll(() => flag("Wicker coat", "worn")).toBe(false);
    for (const name of ["Pot lid", "Damp almanac", "Lucky button"]) {
      await line(name).locator("[data-action=wear]").click();
      await expect.poll(() => flag(name, "worn")).toBe(true);
    }
    expect(await flag("Bark coat", "worn")).toBe(true);
    await player.screenshot({ path: "aia-tmp/shots/gear/list.png" });
    // the sheet keeps the hero's own number and says what it comes to; the fight card shows that
    await sheet.locator("[data-action=tab][data-tab=abilities]").first().click();
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.edit("character"), ids.actors.hero);
    await expect(sheet.locator(".sots-with-gear")).toHaveText("Armor 4 with gear");
    await expect(sheet.locator('input[name="system.stats.armor"]')).toHaveValue("1");
    await player.screenshot({ path: "aia-tmp/shots/gear/stats.png" });
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.close(), ids.actors.hero);

    // the water: only when it is ticked
    await test1("Athletics");
    await roll.locator("[name=swim]").check();
    await player.screenshot({ path: "aia-tmp/shots/gear/swim.png" });
    await roll.locator("[name=difficulty]").fill("3");
    await roll.locator("button[data-action=ok]").click();
    await expect(player.locator("#sidebar .chat-message", { hasText: "Bark coat in the water +7" })).toHaveCount(1);

    // a foe's hit: the lid's dodge need only meet it, and the coat takes 4 off
    await gm.evaluate(([hero, foe]) => {
      for (const t of /** @type {any} */ (globalThis).canvas.tokens.placeables) t.setTarget(t.document.uuid === hero, { releaseOthers: false });
      void import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href).then(({ rollFoeAttack }) => rollFoeAttack({ board: true, actor: /** @type {any} */ (foundry).utils.fromUuidSync(foe).actor, name: "Shove", ability: "warfare", bonus: 9, modifier: 9, fixed: 0, tracks: ["health"], dodgeable: true }));
    }, [ids.tokens.hero, ids.tokens.foe]);
    await gm.locator(".sots-roll-dialog button[data-action=ok]").click();
    const hit = player.locator("#sidebar .chat-message", { has: player.locator("[data-sots-dodge]") }).last();
    const total = Number(await hit.locator(".dice-total").first().textContent());
    await expect(hit.locator("[data-sots-dodge]")).toHaveText(`Dodge with Athletics (Difficulty ${total})`);
    await expect(hit).toContainText("Armor 4");

    // Sorcery: the almanac's points, and the button with a Maneuver
    await player.evaluate((uuid) => {
      for (const t of /** @type {any} */ (globalThis).canvas.tokens.placeables) t.setTarget(t.document.uuid === uuid, { releaseOthers: false });
    }, ids.tokens.foe);
    await test1("Sorcery");
    await (await bring(roll, "point")).selectOption({ label: "Damp almanac ×2 (+6)" });
    await (await bring(roll, "maneuver")).fill("falls asleep");
    await (await bring(roll, "aid")).selectOption({ label: "Lucky button (+5)" });
    await player.screenshot({ path: "aia-tmp/shots/gear/sorcery.png" });
    await roll.locator("button[data-action=ok]").click();
    await expect.poll(() => flag("Damp almanac", "lent")).toBe(2);
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).messages.contents.findLast((/** @type {any} */ m) => m.getFlag("sots-extras", "card")?.maneuver)?.getFlag("sots-extras", "card").raised)).toBe(5);
  } finally {
    await strikeFight(gm, player, ids);
  }
});
