/**
 * The ability groups table: the GM renames a printed group, moves an ability
 * to another group and adds one of their own, all in the rules form's grid
 * (a list cell's entries added, typed and removed). A new hero's sheet lays
 * its groups out as the table says, with the GM's own ability in place.
 * Everything the spec made is deleted after, and the world's rules put back.
 */
import { expect, test } from "./fixtures.mjs";

const HERO = "sots-extras groups hero";

test("the GM reorganizes the ability groups and a new hero follows them", async ({ gm }) => {
  const was = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"));
  try {
    await gm.evaluate(async () => {
      const { RulesApp } = await import(new URL("/modules/sots-extras/scripts/rules/rules.mjs", location.href).href);
      await new RulesApp().render({ force: true });
    });
    const grid = gm.locator("#sots-extras-rules .sots-table[data-table=abilityGroups]");
    // the blank sheet's own groups are the starting rows
    await expect(grid.locator("tbody > tr")).toHaveCount(6);
    await expect(grid.locator("input[name='tables.abilityGroups.4.name']")).toHaveValue("Warrior");
    await grid.locator("input[name='tables.abilityGroups.4.name']").fill("Soldier");
    // each group's dots have a colour, which the GM changes here
    const color = grid.locator("color-picker[name='tables.abilityGroups.4.color']");
    await expect(color).toHaveJSProperty("value", "#231f20");
    await color.locator("input[type=text]").fill("#112233");
    await color.locator("input[type=text]").press("Tab");
    await expect(grid.locator("input[name='tables.abilityGroups.4.icon']")).toHaveValue("crossed-swords");
    // Spot Frailty leaves the Warrior group (its second entry) for Thief
    await expect(grid.locator("input[name='tables.abilityGroups.4.abilities.1.key']")).toHaveValue("spot-frailty");
    await grid.locator("[data-action=removeEntry][data-row='4'][data-entry='1']").click();
    await grid.locator("[data-action=addEntry][data-row='2']").click();
    await grid.locator("input[name='tables.abilityGroups.2.abilities.4.key']").fill("spot-frailty");
    await grid.locator("input[name='tables.abilityGroups.2.abilities.4.name']").fill("Spot Frailty");
    // an ability of the GM's own, which the compendium does not have
    await grid.locator("[data-action=addEntry][data-row='4']").click();
    await grid.locator("input[name='tables.abilityGroups.4.abilities.3.key']").fill("knife-lore");
    await grid.locator("input[name='tables.abilityGroups.4.abilities.3.name']").fill("Knife Lore");
    // what was typed survives the redraws
    await expect(grid.locator("input[name='tables.abilityGroups.4.name']")).toHaveValue("Soldier");
    await gm.locator("#sots-extras-rules button[type=submit]").click();
    await expect(gm.locator("#sots-extras-rules")).toHaveCount(0);
    const stored = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules").tables.abilityGroups);
    expect(stored.map((/** @type {any} */ g) => g.name)).toEqual(["Social", "Sentinel", "Thief", "Sorcerer", "Soldier", "General"]);
    expect(stored[4].color).toBe("#112233");
    expect(stored[2].abilities.map((/** @type {any} */ a) => a.key)).toContain("spot-frailty");
    expect(stored[4].abilities.map((/** @type {any} */ a) => a.key)).toEqual(["know-monstrosities", "tactics-of-death", "wilderness-mastery", "knife-lore"]);

    // a new hero follows the table
    await gm.evaluate(async (name) => {
      const g = /** @type {any} */ (game);
      for (const a of g.actors.filter((/** @type {any} */ x) => x.name === name)) await a.delete();
      const pc = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc" });
      for (let i = 0; i < 100 && pc.items.size < 36; i++) await new Promise((r) => setTimeout(r, 100));
      await pc.sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 900 } });
    }, HERO);
    const sheet = gm.locator(".sots-hero:not(.sots-foe)");
    const box = (/** @type {string} */ group) => sheet.locator(`.sots-group[data-category="${group}"]`);
    await expect(box("Thief").locator(".sots-name")).toContainText(["Spot Frailty"]);
    await expect(box("Soldier").locator(".sots-name")).toHaveText(["Know Monstrosities", "Tactics of Death", "Wilderness Mastery", "Knife Lore"]);
    await expect(box("Warrior")).toHaveCount(0);
  } finally {
    await gm.evaluate(async ([name, rules]) => {
      const g = /** @type {any} */ (game);
      const F = /** @type {any} */ (foundry);
      for (const app of [...F.applications.instances.values()]) if (app instanceof F.applications.api.DocumentSheetV2) await app.close();
      F.applications.instances.get("sots-extras-rules")?.close();
      for (const a of g.actors.filter((/** @type {any} */ x) => x.name === name)) await a.delete();
      await g.settings.set("sots-extras", "rules", rules);
    }, /** @type {const} */ ([HERO, was]));
  }
});
