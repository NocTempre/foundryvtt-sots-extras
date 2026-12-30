/**
 * Hazards from the GM's tool: a fall's damage on a hero and a foe, heat or
 * cold raising a hero's tests and taken off again, and rounds without air
 * until the hero is out, with breath held first, for a foe too. Made-up values; all it made is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";

const RULES = {
  healOther: 2, healSelf: 1, airHeld: 2, climateOne: 1, climateAll: 2, airTest: 40, airRise: 3, airActive: 5, airDazed: 6, airFails: 2, airLoss: 1,
  tables: {
    hazards: [{ kind: "Tumble", each: 4, step: 2 }, { kind: "Steam", name: "a wisp", modifier: -3, least: 2 }],
    healthBands: [{ name: "Fine" }, { name: "Sore", edge: 0, penalty: 7 }, { name: "Bad", edge: -5, penalty: 8 }, { name: "Gone", edge: -11 }],
  },
};

test("falls, heat and cold, and no air", { tag: ["@core.75.13", "@core.79.10", "@core.88.6", "@core.88.7", "@core.88.8", "@core.88.9", "@core.88.12", "@core.88.16", "@core.89.8", "@core.93.20"] }, async ({ gm, player }) => {
  fs.mkdirSync("aia-tmp/shots/hazards", { recursive: true });
  const ids = await stageFight(gm, player, "sots-extras hazards check", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { "Athletics": 6, "Health": 10, "Morale": 8, "Bind Wounds": 4, "Wilderness Mastery": 3 } },
    { key: "foe", name: "foe", type: "npc", system: { stats: { hitThreshold: 2, armor: 1 }, resources: { health: { min: -12, value: 20, max: 20 } } } },
  ]);
  const dialog = gm.locator(".sots-hazard-dialog");
  const open = async () => {
    await expect(dialog).toHaveCount(0);
    await gm.evaluate(() => {
      /** @type {any} */ (globalThis).ui.controls.controls.sotsRun.tools.hazards.onChange(new Event("x"));
    });
    await expect(dialog).toBeVisible();
  };
  const check = (/** @type {string} */ name) => dialog.locator("label.checkbox", { hasText: name }).locator("input").check();
  const go = () => dialog.locator("button[data-action=ok]").click();
  const card = (/** @type {import("@playwright/test").Page} */ page, /** @type {string} */ text) => page.locator("#sidebar .chat-message", { hasText: text }).last();
  const hero = () => gm.evaluate((id) => {
    const a = /** @type {any} */ (game).actors.get(id);
    return { health: a.items.find((/** @type {any} */ i) => i.name === "Health").system.pool, out: a.statuses.has("unconscious"), exposure: a.getFlag("sots-extras", "exposure") ?? {}, now: a.flags["sots-extras"]?.now ?? {} };
  }, ids.actors.hero);
  try {
    expect(await gm.evaluate(() => "hazards" in (/** @type {any} */ (globalThis).ui.controls.controls.sotsRun?.tools ?? {}))).toBe(false);
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), RULES);
    await expect.poll(() => gm.evaluate(() => "hazards" in (/** @type {any} */ (globalThis).ui.controls.controls.sotsRun?.tools ?? {}))).toBe(true);
    expect(await player.evaluate(() => "hazards" in (/** @type {any} */ (globalThis).ui.controls.controls.sotsRun?.tools ?? {}))).toBe(false);

    // a fall of three stories, with some luck: 3 × 4 less 2
    await open();
    await dialog.locator("[name=times]").fill("3");
    await dialog.locator("[name=change]").fill("-2");
    await expect(dialog.locator(".sots-hazard-does")).toContainText("10");
    await check("Hero");
    await check("foe");
    await dialog.screenshot({ path: "aia-tmp/shots/hazards/board.png" });
    await go();
    const fall = card(gm, "Damage: Tumble");
    await expect(fall.locator("[data-sots-apply], .sots-card-targets button").first()).toBeVisible();
    await fall.screenshot({ path: "aia-tmp/shots/hazards/fall.png" });
    for (const name of ["Hero", "foe"]) await fall.locator(".sots-card-targets > *", { hasText: name }).getByRole("button", { name: /to Health/u }).first().click();
    await expect.poll(async () => (await hero()).health).toBe(0);
    // Armor does nothing against a fall
    await expect.poll(() => gm.evaluate((u) => /** @type {any} */ (foundry).utils.fromUuidSync(u).actor.system.resources.health.value, ids.tokens.foe)).toBe(10);
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Health").update({ "system.pool": 10 }), ids.actors.hero);

    // the other kind is a die with a least
    await open();
    await dialog.locator("[name=what]").selectOption({ label: "Steam: a wisp" });
    await expect(dialog.locator("[name=times]")).toBeHidden();
    await expect(dialog.locator(".sots-hazard-does")).toContainText("max(1d6 - 3, 2)");
    // a figure changed on the board is kept in the rules by Save changes, and nobody is hurt
    await expect(dialog.locator("button[data-action=save]")).toBeDisabled();
    await dialog.locator("[name=least]").fill("3");
    await dialog.locator("button[data-action=save]").click();
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules").tables.hazards.map((/** @type {any} */ r) => r.least ?? 0))).toEqual([0, 3]);
    await expect(card(gm, "Saved from a roll's window:")).toContainText("Steam: a wisp: At least 3");

    // one of the GM's own, its damage typed over
    await open();
    await dialog.locator("[name=what]").selectOption("custom");
    await dialog.locator("[name=name]").fill("Falling crate");
    await dialog.locator("[name=fixed]").fill("5");
    await expect(dialog.locator(".sots-hazard-does")).toContainText("Deals 5 damage");
    await check("foe");
    // everyone in one row
    expect(new Set(await dialog.locator(".sots-who label:visible").evaluateAll((all) => all.map((el) => Math.round(el.getBoundingClientRect().top)))).size).toBe(1);
    await dialog.screenshot({ path: "aia-tmp/shots/hazards/board-own.png" });
    await go();
    await expect(card(gm, "Damage: Falling crate")).toContainText("5");

    // a dread sight takes Morale, less Grit where the GM says it helps
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).update({ "system.stats.grit": 1 }), ids.actors.hero);
    await open();
    await dialog.locator("[name=what]").selectOption("custom");
    await dialog.locator("[name=name]").fill("Dread sight");
    await dialog.locator("[name=track]").selectOption("morale");
    await expect(dialog.locator("[name=armor]")).toBeChecked();
    await dialog.locator("[name=fixed]").fill("4");
    await check("Hero");
    await dialog.screenshot({ path: "aia-tmp/shots/hazards/board-morale.png" });
    await go();
    await card(gm, "Damage: Dread sight").getByRole("button", { name: /Apply 3 to Morale/u }).first().click();
    await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Morale").system.pool, ids.actors.hero)).toBe(5);
    await open();

    // heat or cold: the hero's tests are harder until it is taken off
    await dialog.locator("[name=what]").selectOption("climate");
    await expect(dialog.locator("label.checkbox", { hasText: "foe" })).toBeHidden();
    await check("Hero");
    await go();
    await expect.poll(async () => (await hero()).now.climate).toBe(7);
    // a point spares the hero for the scene, and more spare everyone; undone, they feel it again
    const cold = () => card(player, "is in heat or cold: +7");
    await expect(cold().locator("[data-sots-spare]")).toHaveText(["Spared this scene: 1 Wilderness Mastery", "Everyone spared: 2 Wilderness Mastery"]);
    await cold().screenshot({ path: "aia-tmp/shots/hazards/spare.png" });
    await cold().locator("[data-sots-spare=one]").click();
    await expect.poll(async () => (await hero()).now.spared).toBe(true);
    const mastery = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Wilderness Mastery").system.pool, ids.actors.hero);
    expect(await mastery()).toBe(2);
    await card(gm, "is spared heat and cold for this scene.").getByRole("button", { name: "Undo" }).click();
    await expect.poll(async () => (await hero()).now.spared).toBeUndefined();
    await expect.poll(mastery).toBe(3);
    await player.evaluate((id) => /** @type {any} */ (game).user.update({ character: id }), ids.actors.hero);
    await cold().locator("[data-sots-spare=all]").click();
    // a point at a time, from whoever has one
    const share = player.locator("#sidebar .chat-message [data-sots-charge]").last();
    await share.click();
    await expect.poll(mastery).toBe(2);
    expect((await hero()).now.spared).toBeUndefined();
    await share.click();
    await expect.poll(async () => (await hero()).now.spared).toBe(true);
    expect(await mastery()).toBe(1);
    await expect(card(player, "Nobody feels the heat or cold in this scene.")).toBeVisible();
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).toggleStatusEffect("sots-spared"), ids.actors.hero);
    await expect.poll(async () => (await hero()).now.spared).toBeUndefined();
    await player.evaluate(() => /** @type {any} */ (game).user.update({ character: null }));
    const roll = player.locator(".sots-roll-dialog");
    await player.evaluate(async (id) => {
      const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href);
      void rollTest(/** @type {any} */ (game).actors.get(id).items.getName("Athletics"), { board: true });
    }, ids.actors.hero);
    await expect(roll.locator("[name='on.band'] option:checked")).toHaveText("Heat or cold (+7)");
    await roll.locator("[data-action=close]").click();
    await expect(roll).toHaveCount(0);
    await open();
    await dialog.locator("[name=what]").selectOption("climate");
    await expect(dialog.locator("label.checkbox", { hasText: "Hero" }).locator("input")).toBeChecked();
    await dialog.locator("label.checkbox", { hasText: "Hero" }).locator("input").uncheck();
    await go();
    await expect.poll(async () => (await hero()).now.climate).toBeUndefined();
    // the line that took it off puts it back, and it is ended by hand
    await card(gm, "is out of the heat").getByRole("button", { name: "Undo" }).click();
    await expect.poll(async () => (await hero()).now.climate).toBe(7);
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).toggleStatusEffect("sots-climate"), ids.actors.hero);
    await expect.poll(async () => (await hero()).now.climate).toBeUndefined();

    // no air: a test no die passes, Dazed, then a harder one, and out
    await open();
    await dialog.locator("[name=what]").selectOption("air");
    await expect(dialog.locator("[name=held]")).toHaveValue("2");
    await expect(dialog.locator(".sots-hazard-does")).toContainText("holds their breath for 2 rounds");
    await dialog.locator("[name=held]").fill("0");
    await expect(dialog.locator(".sots-hazard-does")).toContainText("Difficulty 40 in the first");
    await check("Hero");
    await dialog.screenshot({ path: "aia-tmp/shots/hazards/board-air.png" });
    await go();
    const round = (/** @type {number} */ n) => card(player, `has no air: round ${n}.`);
    await expect(round(1).locator("[data-sots-air]")).toHaveText(["Health test (Difficulty 40)", "Active this round (Difficulty 45)"]);
    const fail = async (/** @type {number} */ n) => {
      await round(n).locator("[data-sots-air=still]").click({ button: "right" });
      await roll.locator("button[data-action=ok]").click();
      await expect(roll).toHaveCount(0);
    };
    // without air they can't heal themselves
    const bind = () => player.evaluate(async (id) => {
      const { healWith } = await import(new URL("/modules/sots-extras/scripts/rules/healing.mjs", location.href).href);
      void healWith(/** @type {any} */ (game).actors.get(id).items.getName("Bind Wounds"));
    }, ids.actors.hero);
    await bind();
    // said in the window where there are others to heal, and in its place where there are none
    await expect(player.locator("#notifications, .sots-roll-dialog").filter({ hasText: "can't heal their own Health without air" })).toBeVisible();
    if (await roll.count()) {
      await expect(roll.locator("[name=patient] option", { hasText: "hazards check hero" })).toHaveCount(0);
      await roll.locator("[data-action=close]").click();
    }
    await expect(roll).toHaveCount(0);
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
    await expect.poll(async () => {
      const h = await hero();
      return [h.exposure.air, h.now.dazed];
    }).toEqual([undefined, undefined]);
    // with a warning they hold their breath first; a foe tests with a die and the points the GM spends
    await open();
    await dialog.locator("[name=what]").selectOption("air");
    await check("foe");
    await go();
    const foe = () => gm.evaluate((u) => {
      const a = /** @type {any} */ (foundry).utils.fromUuidSync(u).actor;
      return { air: a.getFlag("sots-extras", "exposure")?.air ?? null, health: a.system.resources.health.value, dazed: a.flags["sots-extras"]?.now?.dazed ?? 0 };
    }, ids.tokens.foe);
    await expect(card(gm, "holds their breath. Rounds left: 2.")).toBeVisible();
    await expect(card(gm, "holds their breath").locator("[data-sots-air=still]")).toHaveCount(0);
    await card(gm, "Rounds left: 2.").locator("[data-sots-air=next]").click();
    await card(gm, "Rounds left: 1.").screenshot({ path: "aia-tmp/shots/hazards/held.png" });
    await card(gm, "Rounds left: 1.").locator("[data-sots-air=next]").click();
    await expect(card(gm, "foe has no air: round 1.").locator("[data-sots-air=still]")).toHaveText("Health test (Difficulty 40)");
    await expect(card(player, "foe has no air: round 1.").locator("[data-sots-air]")).toHaveCount(0);
    await expect.poll(async () => (await foe()).air?.round).toBe(1);
    const had = (await foe()).health;
    await card(gm, "foe has no air: round 1.").locator("[data-sots-air=still]").click();
    await gm.locator(".sots-roll-dialog [name=n]").fill("2");
    await gm.locator(".sots-roll-dialog button[data-action=ok]").click();
    await expect.poll(foe).toMatchObject({ health: had - 2, dazed: 6 });
    await card(gm, "foe has no air: round 1.").locator("[data-sots-air=breathe]").click();
    await expect.poll(foe).toMatchObject({ air: null, dazed: 0 });
    // a player takes nobody's air without an attack of their own, and ends no other's hold
    const starts = await gm.locator("#sidebar .chat-message", { hasText: "foe has no air" }).count();
    await player.evaluate(async (u) => {
      const { relay } = await import(new URL("/modules/sots-extras/scripts/relay.mjs", location.href).href);
      const actor = String(/** @type {any} */ (foundry).utils.fromUuidSync(u).actor.uuid);
      await relay("airless", { actor, message: "", at: 0 });
      await relay("letGo", { actor });
    }, ids.tokens.foe);
    expect((await foe()).air).toBeNull();
    await expect(gm.locator("#sidebar .chat-message", { hasText: "foe has no air" })).toHaveCount(starts);
    // a hand at its throat takes its air, and gives it back
    const throat = (/** @type {boolean} */ on) => gm.evaluate(async ([u, held]) => {
      const { kindOf, swap } = await import(new URL("/modules/sots-extras/scripts/rules/effects.mjs", location.href).href);
      await swap(/** @type {any} */ (foundry).utils.fromUuidSync(u).actor, held ? [] : ["strangled"], held ? kindOf("strangled") : null);
    }, /** @type {const} */ ([ids.tokens.foe, on]));
    await throat(true);
    await expect.poll(async () => (await foe()).air?.round).toBe(1);
    await throat(false);
    await expect.poll(foe).toMatchObject({ air: null });

    // an old round's card does nothing more
    await card(player, "check hero has no air: round 1.").locator("[data-sots-air=still]").click({ button: "right" });
    await expect(roll).toHaveCount(0);

    // a hero with no token on the scene is offered too, and what the hazard does to them goes on
    await gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).delete(), ids.tokens.hero);
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Health").update({ "system.pool": 10 }), ids.actors.hero);
    await expect.poll(async () => (await hero()).health).toBe(10);
    await open();
    await dialog.locator("[name=fixed]").fill("4");
    await check("sots-extras hazards check hero");
    await go();
    const away = card(gm, "Damage: Tumble").locator(".sots-card-targets > *", { hasText: "sots-extras hazards check hero" });
    await away.getByRole("button", { name: /to Health/u }).first().click();
    await expect.poll(async () => (await hero()).health).toBe(6);
  } finally {
    await strikeFight(gm, player, ids);
  }
});
