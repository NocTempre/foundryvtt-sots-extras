/**
 * What a disease's own numbers do: a harder test beside its usual one, what a
 * stage adds to some tests and to those without air, Health lost as a scene
 * starts, its commands, the time it moves in, and catching one. Made-up
 * diseases; all it made is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";

const NAME = "sots-extras disease check";
const ill = (/** @type {string} */ name, /** @type {Record<string, unknown>} */ fields) => ({ name, type: "equipment", system: { categoryId: "disease", fields: { difficulty: 5, resist: "Health", stage1: "You squeak.", stage2: "You whistle.", ...fields } } });

test("a disease does what its numbers say", { tag: ["@core.86.5", "@core.86.12", "@core.87.11", "@core.87.14", "@core.186.8"] }, async ({ gm, player }) => {
  fs.mkdirSync("aia-tmp/shots/diseases", { recursive: true });
  const ids = await stageFight(gm, player, NAME, [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Athletics: 6, Health: 12, Morale: 9 }, items: [
      ill("The wheezes", { moves: "scene", harder: 11, harderWhen: "it rains", raises: "0, 3", raisesOn: "Athletics", raisesWhen: "sing", breath: "0, 4", dice: "0, 1", commands: "0, 7", refuse: "0, 2" }),
      ill("The earworm", { difficulty: 0, resist: "", stage1: "You hum.", stage2: "", dice: "1", diceOn: "Morale" }),
    ] },
    { key: "foe", name: "foe", type: "npc" },
  ]);
  const dialog = (/** @type {import("@playwright/test").Page} */ page) => page.locator(".sots-roll-dialog");
  const card = (/** @type {import("@playwright/test").Page} */ page, /** @type {string} */ text) => page.locator("#sidebar .chat-message", { hasText: text }).last();
  const pool = (/** @type {string} */ name) => gm.evaluate(([id, n]) => /** @type {any} */ (game).actors.get(id).items.getName(n).system.pool, /** @type {const} */ ([ids.actors.hero, name]));
  const stage = (/** @type {string} */ name) => gm.evaluate(([id, n]) => /** @type {any} */ (game).actors.get(id).items.getName(n)?.getFlag("sots-extras", "stage") ?? 0, /** @type {const} */ ([ids.actors.hero, name]));
  const kept = await gm.evaluate((d) => /** @type {any} */ (foundry).documents.Item.create(d).then((/** @type {any} */ i) => i.id), ill("Marsh cough", { caught: 1, tainted: 60 }));
  try {
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "rules", { airTest: 3, airRise: 1, airFails: 2, airHeld: 2 }));
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("The wheezes").setFlag("sots-extras", "stage", 2), ids.actors.hero);
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("The earworm").setFlag("sots-extras", "stage", 1), ids.actors.hero);

    // the sheet: how often it moves, the harder test beside the usual one, and what commands it for the GM alone
    for (const page of [gm, player]) {
      await page.evaluate(async (id) => {
        const s = /** @type {any} */ (game).actors.get(id).sheet;
        await s.render(true);
        s.changeTab("inventory", "primary");
      }, ids.actors.hero);
    }
    const box = (/** @type {import("@playwright/test").Page} */ page) => page.locator(".sots-hero:not(.sots-foe) .sots-ail", { hasText: "The wheezes" });
    await expect(box(player)).toContainText("scene");
    await expect(box(player).locator("[data-action=resist]")).toHaveCount(2);
    await expect(box(player).locator("[data-action=command]")).toHaveCount(0);
    await box(gm).scrollIntoViewIfNeeded();
    await gm.locator(".sots-hero:not(.sots-foe)").screenshot({ path: "aia-tmp/shots/diseases/sheet.png" });
    await box(player).locator("[data-action=resist]").nth(1).click({ button: "right" });
    await expect(dialog(player).locator("[name=difficulty]")).toHaveValue("11");
    await dialog(player).locator("[data-action=close]").click();
    await expect(dialog(player)).toHaveCount(0);

    // a command: obey, or lose Morale
    await box(gm).locator("[data-action=command]").click();
    await expect(dialog(gm).locator("[name=n]")).toHaveValue("7");
    await expect(dialog(gm).locator("[name=loss]")).toHaveValue("2");
    await dialog(gm).locator("[name=says]").fill("Leave the window open.");
    await dialog(gm).screenshot({ path: "aia-tmp/shots/diseases/command.png" });
    await dialog(gm).locator("button[data-action=ok]").click();
    await card(player, "Leave the window open.").locator("[data-sots-disease=refuse]").click();
    await expect.poll(() => pool("Morale")).toBe(7);
    await expect(card(player, "Leave the window open.").locator("[data-sots-disease=obey]")).toBeDisabled();
    for (const page of [gm, player]) await page.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.close(), ids.actors.hero);

    // what the stage adds to a test, offered on the board of that ability's alone
    const board = (/** @type {string} */ name) => player.evaluate(async ([id, n]) => {
      const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href);
      void rollTest(/** @type {any} */ (game).actors.get(id).items.getName(n), { board: true, difficulty: 4 });
    }, /** @type {const} */ ([ids.actors.hero, name]));
    await board("Athletics");
    await expect(dialog(player)).toContainText("To sing: The wheezes (+3)");
    await dialog(player).locator("[name=ill0]").check();
    await dialog(player).screenshot({ path: "aia-tmp/shots/diseases/raises.png" });
    await dialog(player).locator("button[data-action=ok]").click();
    await expect(player.locator("#sidebar .chat-message", { hasText: "Athletics" }).last()).toContainText("The wheezes +3");
    await expect(dialog(player)).toHaveCount(0);
    await board("Burglary");
    await expect(dialog(player)).toBeVisible();
    await expect(dialog(player).locator("[name=ill0]")).toHaveCount(0);
    await dialog(player).locator("[data-action=close]").click();
    await expect(dialog(player)).toHaveCount(0);

    // and to the tests without air, after which the GM may ask what the water held
    await gm.evaluate(async () => {
      const { openHazards } = await import(new URL("/modules/sots-extras/scripts/rules/hazards.mjs", location.href).href);
      void openHazards();
    });
    await dialog(gm).locator("[name=what]").selectOption("air");
    await dialog(gm).locator("[name=held]").fill("0");
    await dialog(gm).locator("label", { hasText: "Hero" }).locator("[name=who]").check();
    await dialog(gm).locator("button[data-action=ok]").click();
    await expect(card(gm, "has no air: round 1.").locator("[data-sots-air=still]")).toHaveText("Health test (Difficulty 7)");
    await card(gm, "has no air: round 1.").locator("[data-sots-air=breathe]").click();
    await expect(card(player, "breathes again.").locator("[data-sots-air]")).toHaveCount(0);
    await card(gm, "breathes again.").locator("[data-sots-air=expose]").click();
    await dialog(gm).locator("[name=which]").selectOption({ label: "Marsh cough" });
    await expect(dialog(gm).locator("[name=n]")).toHaveValue("1");
    await dialog(gm).locator("[name=meant]").check();
    await expect(dialog(gm).locator("[name=n]")).toHaveValue("60");
    await dialog(gm).screenshot({ path: "aia-tmp/shots/diseases/catching.png" });
    await dialog(gm).locator("button[data-action=ok]").click();
    await expect(card(player, "may have caught something.")).not.toContainText("Marsh cough");
    await card(player, "may have caught something.").locator("[data-sots-disease=test]").click();
    await expect.poll(() => stage("Marsh cough")).toBe(1);
    await expect(card(gm, "has caught Marsh cough.")).toBeVisible();
    await expect(player.locator("#sidebar .chat-message", { hasText: "has caught Marsh cough." })).toHaveCount(0);

    // a scene starts: the test falls due, and the stage takes its Health where the GM says so
    // the GM opens the adventure's next scene (one of no adventure would be a battle map for this one); the heroes of the table are its players', where there is no Party
    await gm.evaluate(async ([name, book]) => {
      const s = await /** @type {any} */ (foundry).documents.Scene.create({ name: `${name} next`, tokenVision: false, flags: { "sots-extras": { adventure: { journal: book, book, n: 2, title: `${name} next`, kind: "", ins: [], outs: [], clues: [], lines: [], sections: {} } } } });
      await s.activate();
    }, /** @type {const} */ ([NAME, ids.book]));
    const toll = card(player, "The wheezes takes its toll on");
    await expect(toll).toContainText("You whistle.");
    await toll.screenshot({ path: "aia-tmp/shots/diseases/toll.png" });
    // another takes Morale, by its own field, and leaves Health alone
    const hum = card(player, "The earworm takes its toll on");
    await expect(hum.locator("[data-sots-disease=lose]")).toHaveText("Lose Morale: 1d6");
    await hum.screenshot({ path: "aia-tmp/shots/diseases/toll-morale.png" });
    const [health, morale] = [await pool("Health"), await pool("Morale")];
    await hum.locator("[data-sots-disease=lose]").click();
    await expect.poll(() => pool("Morale")).toBeLessThan(morale);
    expect(await pool("Health")).toBe(health);
    await expect(card(player, "Morale to The earworm.")).toBeVisible();
    await expect(hum.locator("[data-sots-disease=lose]")).toBeDisabled();
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Health").update({ "system.pool": 12 }), ids.actors.hero);
    await toll.locator("[data-sots-disease=lose]").click({ button: "right" });
    await expect(dialog(player).locator("[name=dice]")).toHaveValue("1");
    await dialog(player).locator("button[data-action=ok]").click();
    await expect.poll(() => pool("Health")).toBeLessThan(12);
    await expect(dialog(player)).toHaveCount(0);
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Health").update({ "system.pool": 12 }), ids.actors.hero);
    await expect(card(player, "tests to resist The wheezes.").locator("[data-sots-disease]")).toHaveText(["Health test (Difficulty 5)", "Health test (Difficulty 11): it rains"]);
    await gm.evaluate(async (id) => {
      const { askResist } = await import(new URL("/modules/sots-extras/scripts/rules/diseases.mjs", location.href).href);
      await askResist([/** @type {any} */ (game).actors.get(id)], "scene", 2);
    }, ids.actors.hero);
    const due = card(player, "tests to resist The wheezes, 2 times");
    await due.screenshot({ path: "aia-tmp/shots/diseases/due.png" });
    await due.locator("[data-sots-disease=test]").click({ button: "right" });
    await dialog(player).locator("[name=difficulty]").fill("1");
    await dialog(player).locator("button[data-action=ok]").click();
    await expect.poll(() => stage("The wheezes")).toBe(1);
    // it was due twice
    await expect(due.locator("[data-sots-disease=test]")).toBeEnabled();
  } finally {
    await gm.evaluate(async ([id, scene]) => {
      const g = /** @type {any} */ (game);
      await g.items.get(id)?.delete();
      await g.scenes.get(scene)?.activate();
    }, /** @type {const} */ ([kept, ids.scene]));
    for (const page of [gm, player]) {
      await page.waitForFunction((id) => {
        const c = /** @type {any} */ (globalThis).canvas;
        return c.ready && c.scene?.id === id;
      }, ids.scene);
    }
    await gm.evaluate(async (name) => {
      for (const s of /** @type {any} */ (game).scenes.filter((/** @type {any} */ x) => x.name === `${name} next`)) await s.delete();
    }, NAME);
    await strikeFight(gm, player, ids);
  }
});
