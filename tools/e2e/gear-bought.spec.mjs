/**
 * What gear costs: a weapon keeps its range and its price, a hero spends
 * Wealth on a poison or has the thing by a Preparedness test, a firearm is
 * empty once it is shot, and the coins say what they come to in Wealth.
 * Invented names and numbers; all it made is deleted.
 */
import { aimAt, stageFight, strikeFight } from "./fight-stage.mjs";
import { expect, penOn, test, toPageOf } from "./fixtures.mjs";

const RULES = {
  attackSpendBonus: 3, generalSpendBonus: 3, handRange: 2, rangeRaise: 2, critMargin: 50,
  tables: {
    ranges: ["Nose to nose", "Same room", "Down the lane", "Far", "Very far"].map((name) => ({ name })),
    coins: [{ each: 7, of: "tin mites", name: "tin moth", wealth: 1 }, { each: 5, of: "tin moths", name: "brass moth", wealth: 3 }],
  },
};
const attack = (/** @type {string} */ name, /** @type {any} */ system) => ({ name, type: "sots-extras.ability", system: { kind: "attack", ability: "warfare", tracks: ["health"], ...system } });

test("gear has its price, bought with Wealth or had by Preparedness", { tag: ["@core.91.3", "@core.126.6", "@core.131.7", "@core.132.2", "@core.134.1"] }, async ({ gm, player }) => {
  const ids = await stageFight(gm, player, "sots-extras bought check", [
    {
      key: "hero", name: "Hero", type: "pc", own: true, abilities: { Warfare: 9, Preparedness: 8 }, flags: { "sots-extras": { sheet: { wealth: 9 } } },
      items: [attack("Spark tube", { damage: { modifier: 1, fixed: 0 }, ranges: [3], size: "Small", price: "Difficulty +3", tags: ["Armor-piercing 1", "Loud", "Reload"] })],
    },
    { key: "foe", name: "brute", type: "npc", system: { stats: { hitThreshold: 2, armor: 3 }, resources: { health: { min: -12, value: 40, max: 40 } } } },
  ]);
  const dialog = player.locator(".sots-roll-dialog");
  const go = async () => {
    await dialog.locator("button[data-action=ok]").click();
    await expect(dialog).toHaveCount(0);
  };
  const ask = async (/** @type {string} */ ability) => {
    void player.evaluate(async ([id, name]) => {
      const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href);
      void rollTest(/** @type {any} */ (game).actors.get(id).items.getName(name), { board: true });
    }, /** @type {const} */ ([ids.actors.hero, ability]));
    await expect(dialog.locator("[name=spend]")).toBeVisible();
  };
  const hero = () => gm.evaluate((id) => {
    const a = /** @type {any} */ (game).actors.get(id);
    return { wealth: Number(a.getFlag("sots-extras", "sheet").wealth), prepared: a.items.getName("Preparedness").system.pool, empty: a.items.getName("Spark tube").getFlag("sots-extras", "unloaded") > 0 };
  }, ids.actors.hero);
  const last = player.locator("#sidebar .chat-message").last();
  try {
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), RULES);

    // the firearm's own sheet has its range and price, and the GM changes the price
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Spark tube").sheet.render({ force: true }), ids.actors.hero);
    const sheet = gm.locator(".sots-ability-sheet");
    await expect(sheet.locator("[name='system.size']")).toHaveValue("Small");
    await expect(sheet.locator("[name='system.price']")).toHaveValue("Difficulty +3");
    await expect(sheet.locator("multi-select[name='system.ranges']")).toContainText("Down the lane");
    await penOn(sheet);
    await toPageOf(sheet.locator("[name='system.price']"));
    await sheet.locator("[name='system.price']").fill("Wealth 2");
    await sheet.locator("[name='system.price']").press("Tab");
    await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Spark tube").system.price, ids.actors.hero)).toBe("Wealth 2");
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Spark tube").sheet.close(), ids.actors.hero);

    // shot, it is empty until it is loaded again, and it goes through a point of Armor
    await aimAt(player, ids.tokens.foe);
    await ask("Warfare");
    await dialog.locator("[name=spend]").fill("9");
    await go();
    await expect.poll(async () => (await hero()).empty).toBe(true);
    await expect(last.locator(".sots-card-target")).toContainText("Armor 2");
    await last.locator("[data-sots-reload]").click();
    await expect.poll(async () => (await hero()).empty).toBe(false);

    // a strong poison is bought
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render({ force: true }), ids.actors.hero);
    const own = player.locator(".sots-hero:not(.sots-foe)");
    await own.locator(".sots-tabs [data-tab=lifestyle]").click();
    await own.locator("[data-life=spend]").fill("4");
    await own.locator("[data-life=spend]").press("Tab");
    await own.locator("[data-life=what]").fill("Made-up nightcap");
    await own.locator("[data-action=lifeSpend]").click();
    await expect.poll(async () => (await hero()).wealth).toBe(5);
    await expect(last).toContainText("spends 4 Wealth.");
    await expect(last).toContainText("Made-up nightcap");

    // or a thing is at hand by a test, points spent on it as on any other
    await ask("Preparedness");
    await dialog.locator("[name=difficulty]").fill("8");
    await dialog.locator("[name=spend]").fill("7");
    await go();
    await expect.poll(async () => (await hero()).prepared).toBe(1);
    expect((await hero()).wealth).toBe(5);

    // what the coins come to, on both seats
    for (const page of [gm, player]) {
      await page.evaluate(() => /** @type {any} */ (globalThis).ui.controls.controls.sotsReferences.tools.coins.onChange(new Event("x"), true));
      await expect(page.locator("#sots-extras-reference-coins tbody tr")).toHaveText([/7\s*tin mites\s*tin moth\s*1/u, /5\s*tin moths\s*brass moth\s*3/u]);
    }
  } finally {
    for (const page of [gm, player]) await page.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-reference-coins")?.close());
    await strikeFight(gm, player, ids);
  }
});
