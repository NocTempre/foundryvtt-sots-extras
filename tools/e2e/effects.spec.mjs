/**
 * Temporary effects as Foundry's own: put on from the token's status icons by
 * the GM and by a hero's player, two bought at once both counting, each
 * ending when its time is up, and the sheet's own numbers never written. With
 * made-up rules values; what the spec made is deleted after.
 */
import { expect, test, toTab } from "./fixtures.mjs";
import { asParty, clearMade, makeAdventure } from "./made.mjs";

const NAME = "sots-extras effects";
const RULES = { spendSoak: 5, spendThreshold: 1 };

test("a temporary effect counts while it lasts, and leaves the sheet's own numbers alone", async ({ gm, player }) => {
  const was = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"));
  const seat = await player.evaluate(() => /** @type {any} */ (game).user.id);
  /** @type {string|null} */
  let made = null;
  try {
    const id = await gm.evaluate(async ([name, rules, user]) => {
      await /** @type {any} */ (game).settings.set("sots-extras", "rules", rules);
      const pc = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc", ownership: { [user]: 3 }, system: { stats: { hitThreshold: 3, moraleThreshold: 4, armor: 1 } } });
      return pc.id;
    }, /** @type {const} */ ([NAME, RULES, seat]));
    made = id;
    await player.waitForFunction((a) => /** @type {any} */ (game).actors.get(a), id);
    // saving the rules lays the ready-made ones out again: every status, Foundry's own too, is still found by its id
    const lost = () => gm.evaluate(() => {
      const all = /** @type {any} */ (globalThis).CONFIG.statusEffects;
      return [...all].filter((e) => all[e.id] !== e).map((e) => e.id);
    });
    expect(await lost()).toEqual([]);
    const sizes = [];
    for (const rows of [[{ key: "zz", name: "Made-up mark", stat: "note", lasts: "scene" }], null]) {
      await gm.evaluate(async ([rules, effects]) => {
        await /** @type {any} */ (game).settings.set("sots-extras", "rules", { ...rules, tables: effects ? { effects } : {} });
      }, /** @type {const} */ ([RULES, rows]));
      expect(await lost()).toEqual([]);
      sizes.push(await gm.evaluate(() => [...(/** @type {any} */ (globalThis).CONFIG.statusEffects)].filter((e) => String(e.id).startsWith("sots-")).length));
    }
    expect(sizes[0]).toBe(1);
    expect(sizes[1]).toBeGreaterThan(1);
    const stands = (/** @type {any} */ page) => page.evaluate(async (/** @type {string} */ a) => {
      const { statNow, halvedNow } = await import(new URL("/modules/sots-extras/scripts/rules/round-boost.mjs", location.href).href);
      const actor = /** @type {any} */ (game).actors.get(a);
      return { armor: statNow(actor, "armor"), grit: statNow(actor, "grit"), health: statNow(actor, "hitThreshold"), morale: statNow(actor, "moraleThreshold"), half: halvedNow(actor, "health"), on: actor.effects.size };
    }, id);
    const plain = { armor: 1, grit: 0, health: 3, morale: 4, half: false, on: 0 };
    const flip = (/** @type {any} */ page, /** @type {string[]} */ keys) => page.evaluate(async (/** @type {[string, string[]]} */ [a, ks]) => {
      for (const k of ks) await /** @type {any} */ (game).actors.get(a).toggleStatusEffect(`sots-${k}`);
    }, [id, keys]);

    // the status icons: the GM puts two on, the hero's own player takes one off and puts another on
    await flip(gm, ["armor", "hitThreshold"]);
    await expect.poll(() => stands(player)).toEqual({ ...plain, armor: 5, health: 4, on: 2 });
    await flip(player, ["armor", "half"]);
    await expect.poll(() => stands(gm)).toEqual({ ...plain, health: 4, half: true, on: 2 });
    await flip(gm, ["half", "hitThreshold"]);
    await expect.poll(() => stands(gm)).toEqual(plain);

    // in a fight, two bought at the same moment both count, and one bought again is still one
    const combat = await gm.evaluate(async (a) => {
      const c = await /** @type {any} */ (globalThis).CONFIG.Combat.documentClass.create({ active: true });
      await c.createEmbeddedDocuments("Combatant", [{ actorId: a }]);
      await c.startCombat();
      return c.id;
    }, id);
    await player.waitForFunction((c) => /** @type {any} */ (game).combats.get(c)?.started, combat);
    await player.evaluate(async (a) => {
      const { putOn, readyOf } = await import(new URL("/modules/sots-extras/scripts/rules/effects.mjs", location.href).href);
      const actor = /** @type {any} */ (game).actors.get(a);
      await Promise.all(["grit", "moraleThreshold", "grit"].map((k) => putOn(actor, readyOf(k))));
    }, id);
    await expect.poll(() => stands(gm)).toEqual({ ...plain, grit: 5, morale: 5, on: 2 });

    // the number is typed over, and an attack ends the raise that lasts one attack
    await gm.evaluate(async (a) => {
      const { inEffect, setEffect } = await import(new URL("/modules/sots-extras/scripts/rules/in-effect.mjs", location.href).href);
      const actor = /** @type {any} */ (game).actors.get(a);
      await setEffect(actor, inEffect(actor).find((/** @type {any} */ e) => e.label === "Morale Threshold").key, 3);
    }, id);
    await expect.poll(() => stands(player)).toEqual({ ...plain, grit: 5, morale: 7, on: 2 });
    expect(await gm.evaluate((a) => /** @type {any} */ (game).actors.get(a).effects.map((/** @type {any} */ e) => e.name).sort(), id)).toEqual(["Grit 5", "Morale Threshold +3"]);
    await gm.evaluate(async (a) => {
      const { spendRaise } = await import(new URL("/modules/sots-extras/scripts/rules/round-boost.mjs", location.href).href);
      await spendRaise(/** @type {any} */ (game).actors.get(a), "moraleThreshold");
    }, id);
    await expect.poll(() => stands(gm)).toEqual({ ...plain, grit: 5, on: 1 });

    // the next round ends the rest; the fight's end ends one that would last the round
    await gm.evaluate((c) => /** @type {any} */ (game).combats.get(c).nextRound(), combat);
    await expect.poll(() => stands(player)).toEqual(plain);
    await flip(player, ["grit"]);
    await expect.poll(() => stands(gm)).toEqual({ ...plain, grit: 5, on: 1 });
    await gm.evaluate((c) => /** @type {any} */ (game).combats.get(c).delete(), combat);
    await expect.poll(() => stands(player)).toEqual(plain);

    const kept = await gm.evaluate((a) => {
      const s = /** @type {any} */ (game).actors.get(a)._source;
      return { armor: s.system.stats.armor, hit: s.system.stats.hitThreshold, now: s.flags["sots-extras"]?.now ?? null };
    }, id);
    expect(kept).toEqual({ armor: 1, hit: 3, now: null });
  } finally {
    await gm.evaluate(async ([id, rules]) => {
      const g = /** @type {any} */ (game);
      for (const c of g.combats.filter((/** @type {any} */ y) => y.combatants.some((/** @type {any} */ z) => z.actorId === id))) await c.delete();
      // what the fight's end takes off is gone before the hero is
      for (let i = 0; i < 50 && g.actors.get(id)?.effects.size; i++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
      if (id) await g.actors.get(id)?.delete();
      await g.settings.set("sots-extras", "rules", rules);
    }, /** @type {const} */ ([made, was]));
  }
});

test("what is in effect shows on the hero's sheet and on their tile on the scene, to change and end", async ({ gm, player }) => {
  const [adventure, mine, other] = [`${NAME} adventure`, `${NAME} Mira`, `${NAME} Dorran`];
  const was = await gm.evaluate(() => ({ rules: /** @type {any} */ (game).settings.get("sots-extras", "rules"), stage: /** @type {any} */ (game).settings.get("sots-extras", "stage"), dashboard: /** @type {any} */ (game).settings.get("sots-extras", "dashboard"), active: /** @type {any} */ (game).scenes.active?.id }));
  const seat = await player.evaluate(() => /** @type {any} */ (game).user.id);
  let leave = () => Promise.resolve();
  const clear = async () => {
    for (const hero of [mine, other]) await clearMade(gm, adventure, hero);
  };
  try {
    await clear();
    const made = await makeAdventure(gm, adventure, [{ n: 1, title: "Made-up quay", clues: [] }, { n: 2, title: "Made-up attic", clues: [] }]);
    const ids = await gm.evaluate(async ([a, b, user, rules, scene]) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "rules", rules);
      // the heroes' tiles stand on the stage alone, and the world may stand on the map or the board
      await g.settings.set("sots-extras", "stage", { ...g.settings.get("sots-extras", "stage"), mode: "stage" });
      const out = [];
      for (const [name, ownership] of [[a, { [String(user)]: 3 }], [b, {}]]) {
        const actor = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc", ownership, system: { stats: { hitThreshold: 3, moraleThreshold: 4 } } });
        out.push(actor.id);
      }
      // opening a scene ends what lasts one, so it comes first
      await g.scenes.get(scene).activate();
      const { putOn, readyOf } = await import(new URL("/modules/sots-extras/scripts/rules/effects.mjs", location.href).href);
      const [mira, dorran] = out.map((id) => g.actors.get(id));
      await putOn(mira, { ...readyOf("grit"), n: 2, lasts: "scene" }, { ability: "charm" });
      await putOn(dorran, { ...readyOf("grit"), n: 2, lasts: "scene" }, { ability: "charm", from: mira.uuid });
      await putOn(dorran, readyOf("armor"));
      return out;
    }, /** @type {const} */ ([mine, other, seat, RULES, made.scenes[0]]));
    leave = await asParty(gm, ids);

    // every seat reads every hero's tokens; a player ends only their own
    const tile = (/** @type {import("@playwright/test").Page} */ page, /** @type {string} */ name) => page.locator(".sots-dashboard .sots-screen-tile.is-hero", { has: page.locator(".sots-screen-name", { hasText: name }) });
    for (const page of [gm, player]) {
      await page.evaluate(() => /** @type {any} */ (globalThis).ui.sidebar.toggleExpanded(false));
      await expect(tile(page, mine).locator(".sots-screen-effect")).toHaveText([/Grit 2\s*the scene/u]);
      await expect(tile(page, other).locator(".sots-screen-effect")).toHaveText([/Grit 2\s*the scene, from .*Mira/u, /Armor 5\s*this round/u]);
    }
    await expect(tile(gm, other).locator("[data-action=endEffect]")).toHaveCount(2);
    await expect(tile(player, mine).locator("[data-action=endEffect]")).toHaveCount(1);
    await expect(tile(player, other).locator("[data-action=endEffect]")).toHaveCount(0);
    await gm.locator(".sots-dashboard .sots-screen-foot").screenshot({ path: "aia-tmp/shots/effects/scene-gm.png" });
    await player.locator(".sots-dashboard .sots-screen-foot").screenshot({ path: "aia-tmp/shots/effects/scene-player.png" });
    await tile(gm, other).locator("[data-action=endEffect]").nth(1).click();
    await expect(tile(player, other).locator(".sots-screen-effect")).toHaveCount(1);

    // the player's sheet: the + puts one on, its number is typed over
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render({ force: true, position: { left: 20, top: 10, width: 900, height: 700 } }), ids[0]);
    const sheet = player.locator(".sots-hero:not(.sots-foe)");
    await toTab(sheet, "general");
    const row = sheet.locator(".sots-in-effect");
    await row.locator("[data-add-effect]").selectOption({ label: "Health Threshold" });
    const raise = row.locator(".sots-effect", { hasText: "Health Threshold" });
    await expect(raise.locator("[data-effect]")).toHaveValue("1");
    await raise.locator("[data-effect]").fill("2");
    await raise.locator("[data-effect]").press("Tab");
    await expect(sheet.locator(".sots-with-gear", { hasText: "Health Threshold 5" })).toHaveCount(1);

    // Custom asks what it is
    await row.locator("[data-add-effect]").selectOption({ label: "Custom" });
    const dialog = player.locator(".sots-roll-dialog");
    await dialog.locator("[name=label]").fill("Made-up blessing");
    await dialog.locator("[name=stat]").selectOption("moraleThreshold");
    await dialog.locator("[name=how]").selectOption("add");
    // its number is nobody's but the player's: none is suggested, and it waits for one
    await expect(dialog.locator("[name=n]")).toHaveValue("");
    await dialog.locator("button[data-action=ok]").click();
    await expect(dialog.locator("[name=n]:invalid")).toHaveCount(1);
    await dialog.locator("[name=n]").fill("3");
    await dialog.screenshot({ path: "aia-tmp/shots/effects/custom.png" });
    await dialog.locator("button[data-action=ok]").click();
    await expect(row.locator(".sots-effect", { hasText: "Made-up blessing" })).toContainText("the scene");
    await player.screenshot({ path: "aia-tmp/shots/effects/sheet-open.png" });

    // playing, the boxes show what stands now, and typing elsewhere never writes that down
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.edit(""), ids[0]);
    await expect(sheet.locator(".sots-statbox input.is-changed")).toHaveCount(3);
    expect(await sheet.locator(".sots-statbox input").evaluateAll((els) => els.map((el) => /** @type {HTMLInputElement} */ (el).value))).toEqual(["5", "0", "7", "2"]);
    await expect(row.locator("[data-add-effect]")).toBeEnabled();
    await player.screenshot({ path: "aia-tmp/shots/effects/sheet-playing.png" });
    await raise.locator("[data-action=endEffect]").click();
    await expect(sheet.locator(".sots-statbox input.is-changed")).toHaveCount(2);
    expect(await gm.evaluate((id) => {
      const s = /** @type {any} */ (game).actors.get(id)._source.system.stats;
      return [s.hitThreshold, s.moraleThreshold, s.grit ?? 0];
    }, ids[0])).toEqual([3, 4, 0]);

    // a battle map for the same scene is still that scene; moving on is another
    const lasting = (/** @type {string} */ id) => gm.evaluate((a) => /** @type {any} */ (game).actors.get(a).effects.map((/** @type {any} */ e) => e.name).sort(), id);
    await expect.poll(() => lasting(ids[1])).toEqual(["Grit 2"]);
    await gm.evaluate(async (name) => {
      const map = await /** @type {any} */ (foundry).documents.Scene.create({ name, tokenVision: false });
      await map.activate();
      await new Promise((r) => {
        setTimeout(r, 1500);
      });
    }, `${NAME} map`);
    expect(await lasting(ids[1])).toEqual(["Grit 2"]);
    await gm.evaluate(async (n) => {
      const { sceneInPlay } = await import(new URL("/modules/sots-extras/scripts/dashboard/table-record.mjs", location.href).href);
      const [id] = sceneInPlay().split(".", 1);
      const g = /** @type {any} */ (game);
      const all = g.settings.get("sots-extras", "dashboard");
      const key = Object.keys(all).find((k) => k.includes(id)) ?? id;
      await g.settings.set("sots-extras", "dashboard", { ...all, [key]: { ...all[key], scene: n } });
    }, 2);
    await expect.poll(() => lasting(ids[1])).toEqual([]);
    await expect.poll(() => lasting(ids[0])).toEqual([]);
  } finally {
    await leave();
    await player.evaluate(async () => {
      for (const app of [.../** @type {any} */ (foundry).applications.instances.values()]) if (app.options?.classes?.includes("sots-hero") || app.options?.classes?.includes("sots-roll-dialog")) await app.close();
    });
    await clear();
    await gm.evaluate(async (w) => {
      const g = /** @type {any} */ (game);
      await g.scenes.get(w.active)?.activate();
      await g.scenes.getName(w.map)?.delete();
      await g.settings.set("sots-extras", "stage", w.stage);
      await g.settings.set("sots-extras", "dashboard", w.dashboard);
      await g.settings.set("sots-extras", "rules", w.rules);
    }, { ...was, map: `${NAME} map` });
  }
});
