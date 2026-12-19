/**
 * Corruption spent on a hit, from the player's seat: damage to everyone
 * within a range of the target, whom the sorcerer picks for a point of Lore,
 * and the place scarred by the GM when it is let out. Invented names and
 * numbers; all it made is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { aimAt, stageFight, strikeFight } from "./fight-stage.mjs";

const RULES = {
  attackSpendBonus: 3, corruptionBonus: 2, internalBase: 1, internalStep: 1, externalBase: 1, externalLoss: 2,
  tables: {
    ranges: ["Nose", "Room", "Street", "Field", "Horizon"].map((name) => ({ name, distance: null })),
    corruptionArea: [{ spend: 1, single: "1 die +7", point: "5 damage", close: "-" }, { spend: 2, single: "2 dice +7", point: "1 die +7", close: "4 damage" }],
    corruptionStages: [{ stage: "1", effect: "The milk turns.", heals: "a week", cleanse: "1" }, { stage: "2", effect: "The walls hum.", heals: "a year", cleanse: "5" }],
  },
};
const foe = (/** @type {string} */ key) => ({ key, name: key, type: /** @type {const} */ ("npc"), system: { stats: { hitThreshold: 3, armor: 0 }, resources: { health: { min: -12, value: 30, max: 30 } } } });

test("Corruption on a hit hurts everyone near the target, and scars the place", async ({ gm, player }) => {
  fs.mkdirSync("aia-tmp/shots/area", { recursive: true });
  const ids = await stageFight(gm, player, "sots-extras area check", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Sorcery: 12, Corruption: 3, "Forgotten Lore": 1 } },
    foe("brute"), foe("thug"), foe("archer"),
  ]);
  try {
    await gm.evaluate(async ([rules, hero]) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "rules", rules);
      const sorcery = g.actors.get(hero).items.getName("Sorcery");
      await sorcery.setFlag("sots-extras", "role", { ...sorcery.getFlag("sots-extras", "role"), track: "health" });
    }, /** @type {const} */ ([RULES, ids.actors.hero]));
    // the archer is too far from the brute to be in it; nobody said how far the thug is
    await gm.evaluate(([combat, a, b]) => /** @type {any} */ (game).combats.get(combat).setFlag("sots-extras", "field", { ranges: { [[a, b].sort().join("-")]: 4 } }), [ids.combat, ids.turns.brute, ids.turns.archer]);
    const dialog = player.locator(".sots-roll-dialog");
    const pool = (/** @type {string} */ name) => gm.evaluate(([id, n]) => /** @type {any} */ (game).actors.get(id).items.getName(n).system.pool, [ids.actors.hero, name]);
    // a player's test names the foe they targeted, and tells them of nobody else on the scene
    await gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.update({ "system.stats.alertness": 2, "system.stats.stealth": -1 }), ids.tokens.brute);
    const watched = async (/** @type {string} */ name) => {
      void player.evaluate(async ([id, n]) => { const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href); void rollTest(/** @type {any} */ (game).actors.get(id).items.getName(n)); }, /** @type {const} */ ([ids.actors.hero, name]));
      await expect(dialog.locator("[name=difficulty]")).toBeVisible();
      const said = await dialog.locator("[name=watch] option").allTextContents();
      await dialog.locator("[data-action=close]").click();
      await expect(dialog).toHaveCount(0);
      return said.slice(1);
    };
    expect(await watched("Stealth")).toEqual([]);
    await aimAt(player, ids.tokens.brute);
    expect(await watched("Stealth")).toEqual(["brute on the lookout (+2)", "brute in hiding (−1)"]);
    expect(await watched("Burglary")).toEqual(["brute in hiding (−1)"]);
    expect(await watched("Athletics")).toEqual([]);
    void player.evaluate(async (id) => { const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href); void rollTest(/** @type {any} */ (game).actors.get(id).items.getName("Sorcery")); }, ids.actors.hero);
    await dialog.locator("[name=spend]").fill("12");
    // a Sorcery attack takes more than one point for its roll
    await expect(dialog.locator("[name=point] option", { hasText: "Corruption" })).toHaveText(["Corruption (3)", "Corruption ×2 (+6)", "Corruption ×3 (+9)"]);
    const says = dialog.locator(".sots-roll-corruption");
    await dialog.locator("[name=corruption]").fill("2");
    await expect(says).toHaveText("2d6 + 7 more damage");
    await dialog.locator("[name=corruptionOn]").selectOption("2");
    await expect(says).toHaveText("4 damage to each");
    await dialog.locator("[name=corruption]").fill("1");
    await expect(says).toHaveText("1 Corruption does no damage there.");
    await dialog.locator("[name=corruption]").fill("2");
    await dialog.locator("[name=corruptionSpare]").selectOption("lore");
    await player.screenshot({ path: "aia-tmp/shots/area/dialog.png" });
    await dialog.locator("button[data-action=ok]").click();

    // it hit: who stands there
    const who = dialog.locator("[name=who]");
    await expect(who).toHaveCount(3);
    await expect(dialog.locator("label", { hasText: "brute" }).locator("input")).toBeChecked();
    await expect(dialog.locator("label", { hasText: "archer" })).toHaveCount(0);
    await dialog.locator("label", { hasText: "thug" }).locator("input").check();
    await player.screenshot({ path: "aia-tmp/shots/area/who.png" });
    await dialog.locator("button[data-action=ok]").click();
    const last = () => player.evaluate(() => { const m = /** @type {any} */ (game).messages.contents.at(-1); return { total: m.rolls[0]?.total, card: m.getFlag("sots-extras", "card") }; });
    await expect.poll(async () => (await last()).card?.kind).toBe("damage");
    expect(await last()).toMatchObject({ total: 4, card: { tracks: ["health"], targets: [{ name: "brute" }, { name: "thug" }] } });
    const card = player.locator("#sidebar .chat-message").last();
    await card.locator("[data-sots-apply=health]").last().click();
    await expect.poll(() => gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.system.resources.health.value, ids.tokens.thug)).toBe(26);
    await card.screenshot({ path: "aia-tmp/shots/area/card.png" });
    expect([await pool("Corruption"), await pool("Forgotten Lore")]).toEqual([1, 0]);

    // let out, it scars the place: the GM's to say
    await player.locator("#sidebar [data-sots-corruption=outward]").last().click();
    await expect(player.locator("#sidebar [data-sots-ally-test]")).toBeVisible();
    await expect(player.locator("#sidebar [data-sots-scar]")).toHaveCount(0);
    const scar = gm.locator("#sidebar [data-sots-scar]");
    await expect(scar).toHaveText("Scar this place: stage 2");
    await scar.click();
    const stage = () => gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).getFlag("sots-extras", "scar") ?? 0, ids.scene);
    await expect.poll(stage).toBe(2);
    await gm.evaluate((id) => /** @type {any} */ (game).combats.get(id).delete(), ids.combat);
    const dash = gm.locator("#sots-extras-dashboard");
    await gm.evaluate(() => /** @type {any} */ (foundry.applications.instances.get("sots-extras-dashboard")).togglePane("notes"));
    await expect(dash.locator(".sots-screen-scar")).toContainText("The walls hum.");
    await gm.screenshot({ path: "aia-tmp/shots/area/scar.png" });
    await dash.locator("[name=scar]").fill("1");
    await dash.locator("[name=scar]").press("Tab");
    await expect.poll(stage).toBe(1);
    await expect(dash.locator(".sots-screen-scar")).toContainText("The milk turns.");
    // and in the scene's own settings
    await gm.evaluate((id) => void /** @type {any} */ (game).scenes.get(id).sheet.render({ force: true }), ids.scene);
    await expect(gm.locator(".sots-scene-scar input")).toHaveValue("1");
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).sheet.close(), ids.scene);
  } finally {
    await strikeFight(gm, player, ids);
  }
});
