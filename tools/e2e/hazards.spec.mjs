/**
 * Hazards from the GM's tool: a fall's damage on a hero and a foe, heat or
 * cold raising a hero's tests and taken off again, and rounds without air
 * until the hero is out. Made-up values; all it made is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";

const RULES = {
  airTest: 40, airRise: 3, airActive: 5, airDazed: 6,
  tables: {
    hazards: [{ kind: "Tumble", each: 4, step: 2 }, { kind: "Steam", name: "a wisp", modifier: -3, least: 2 }],
    healthBands: [{ name: "Fine" }, { name: "Sore", edge: 0, penalty: 7 }, { name: "Bad", edge: -5, penalty: 8 }, { name: "Gone", edge: -11 }],
  },
};

test("falls, heat and cold, and no air", async ({ gm, player }) => {
  fs.mkdirSync("aia-tmp/shots/hazards", { recursive: true });
  const ids = await stageFight(gm, player, "sots-extras hazards check", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Athletics: 6, Health: 10, Morale: 8 } },
    { key: "foe", name: "foe", type: "npc", system: { stats: { hitThreshold: 2, armor: 1 }, resources: { health: { min: -12, value: 20, max: 20 } } } },
  ]);
  const dialog = gm.locator(".sots-hazard-dialog");
  const open = async () => {
    await expect(dialog).toHaveCount(0);
    await gm.evaluate(() => { /** @type {any} */ (globalThis).ui.controls.controls.sotsReferences.tools.hazards.onChange(new Event("x")); });
    await expect(dialog).toBeVisible();
  };
  const check = (/** @type {string} */ name) => dialog.locator("label.checkbox", { hasText: name }).locator("input").check();
  const go = () => dialog.locator("button[data-action=ok]").click();
  const card = (/** @type {import("@playwright/test").Page} */ page, /** @type {string} */ text) => page.locator("#sidebar .chat-message", { hasText: text }).last();
  const hero = () => gm.evaluate((id) => { const a = /** @type {any} */ (game).actors.get(id); return { health: a.items.find((/** @type {any} */ i) => i.name === "Health").system.pool, out: a.statuses.has("unconscious"), exposure: a.getFlag("sots-extras", "exposure") ?? {} }; }, ids.actors.hero);
  try {
    expect(await gm.evaluate(() => "hazards" in /** @type {any} */ (globalThis).ui.controls.controls.sotsReferences.tools)).toBe(false);
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), RULES);
    await expect.poll(() => gm.evaluate(() => "hazards" in /** @type {any} */ (globalThis).ui.controls.controls.sotsReferences.tools)).toBe(true);
    expect(await player.evaluate(() => "hazards" in /** @type {any} */ (globalThis).ui.controls.controls.sotsReferences.tools)).toBe(false);

    // a fall of three stories, with some luck: 3 × 4 less 2
    await open();
    await dialog.locator("[name=times]").fill("3");
    await dialog.locator("[name=change]").fill("-2");
    await expect(dialog.locator(".sots-hazard-does")).toContainText("10");
    await check("Hero");
    await check("foe");
    await gm.screenshot({ path: "aia-tmp/shots/hazards/dialog.png" });
    await go();
    const fall = card(gm, "Damage: Tumble");
    await expect(fall.locator("[data-sots-apply], .sots-card-targets button").first()).toBeVisible();
    await fall.screenshot({ path: "aia-tmp/shots/hazards/fall.png" });
    for (const name of ["Hero", "foe"]) await fall.locator(".sots-card-targets > *", { hasText: name }).getByRole("button", { name: /to Health/ }).first().click();
    await expect.poll(async () => (await hero()).health).toBe(0);
    await expect.poll(() => gm.evaluate((u) => /** @type {any} */ (foundry).utils.fromUuidSync(u).actor.system.resources.health.value, ids.tokens.foe)).toBe(11);
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Health").update({ "system.pool": 10 }), ids.actors.hero);

    // the other kind is a die with a least
    await open();
    await dialog.locator("[name=what]").selectOption({ label: "Steam: a wisp" });
    await expect(dialog.locator("[name=times]")).toBeHidden();
    await expect(dialog.locator(".sots-hazard-does")).toContainText("max(1d6 - 3, 2)");

    // heat or cold: the hero's tests are harder until it is taken off
    await dialog.locator("[name=what]").selectOption("climate");
    await expect(dialog.locator("label.checkbox", { hasText: "foe" })).toBeHidden();
    await check("Hero");
    await go();
    await expect.poll(async () => (await hero()).exposure.climate).toBe(7);
    const roll = player.locator(".sots-roll-dialog");
    await player.evaluate(async (id) => { const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href); void rollTest(/** @type {any} */ (game).actors.get(id).items.getName("Athletics")); }, ids.actors.hero);
    await expect(roll.locator(".sots-roll-raise")).toContainText("Heat or cold +7");
    await roll.locator("[data-action=close]").click();
    await expect(roll).toHaveCount(0);
    await open();
    await dialog.locator("[name=what]").selectOption("climate");
    await expect(dialog.locator("label.checkbox", { hasText: "Hero" }).locator("input")).toBeChecked();
    await dialog.locator("label.checkbox", { hasText: "Hero" }).locator("input").uncheck();
    await go();
    await expect.poll(async () => (await hero()).exposure.climate).toBeUndefined();

    // no air: a test no die passes, Dazed, then a harder one, and out
    await open();
    await dialog.locator("[name=what]").selectOption("air");
    await check("Hero");
    await go();
    const round = (/** @type {number} */ n) => card(player, `has no air: round ${n}.`);
    await expect(round(1).locator("[data-sots-air]")).toHaveText(["Health test (Difficulty 40)", "Active this round (Difficulty 45)"]);
    const fail = async (/** @type {number} */ n) => {
      await round(n).locator("[data-sots-air=still]").click();
      await roll.locator("button[data-action=ok]").click();
      await expect(roll).toHaveCount(0);
    };
    await fail(1);
    await expect(card(player, "is Dazed: +6")).toBeVisible();
    await card(gm, "has no air: round 1.").locator("[data-sots-air=next]").click();
    await expect(round(2).locator("[data-sots-air=still]")).toHaveText("Health test (Difficulty 49)");
    await card(gm, "has no air: round 2.").screenshot({ path: "aia-tmp/shots/hazards/air.png" });
    await fail(2);
    await expect(card(player, "falls unconscious")).toBeVisible();
    await expect.poll(async () => (await hero()).out).toBe(true);
    const before = (await hero()).health;
    await card(gm, "has no air: round 2.").locator("[data-sots-air=next]").click();
    await expect(card(gm, "is dying without air")).toBeVisible();
    await expect.poll(async () => (await hero()).health).toBeLessThan(before);
    await card(gm, "is dying without air").locator("[data-sots-air=breathe]").click();
    await expect.poll(async () => (await hero()).exposure.air).toBeUndefined();
    // an old round's card does nothing more
    await round(1).locator("[data-sots-air=still]").click();
    await expect(roll).toHaveCount(0);
  } finally {
    await strikeFight(gm, player, ids);
  }
});
