/**
 * The fight's carousel: with a combat running, every seat sees the
 * combatants across the top, whoever is up larger and marked, who has acted
 * faded; a player never sees a hidden one. It goes with the combat. What it
 * made is deleted after.
 */
import fs from "node:fs";
import { stageFight, strikeFight } from "./fight-stage.mjs";
import { expect, test } from "./fixtures.mjs";
import { setPools, tokensNow } from "./pools.mjs";

const NAME = "sots-extras carousel check";

test("a running fight shows who is up across the top of every seat", async ({ gm, player }) => {
  const ids = await gm.evaluate(async (name) => {
    const g = /** @type {any} */ (game);
    const F = /** @type {any} */ (foundry);
    for (const a of g.actors.filter((/** @type {any} */ x) => x.name.startsWith(name))) await a.delete();
    for (const s of g.scenes.filter((/** @type {any} */ x) => x.name === name)) await s.delete();
    const was = g.scenes.active?.id ?? null;
    const scene = await F.documents.Scene.create({ name, width: 1000, height: 800, tokenVision: false });
    const hero = await F.documents.Actor.create({ name: `${name} hero`, type: "pc", ownership: { default: 2 } });
    const foe = await F.documents.Actor.create({ name: `${name} foe`, type: "npc" });
    const lurker = await F.documents.Actor.create({ name: `${name} lurker`, type: "npc" });
    const tokens = await scene.createEmbeddedDocuments("Token", [
      { actorId: hero.id, x: 100, y: 100 },
      { actorId: foe.id, x: 300, y: 100 },
      { actorId: lurker.id, x: 500, y: 100, hidden: true },
    ]);
    // the tokens first: a seat still changing scene can't draw new ones
    await scene.activate();
    // the system's own Combat class, as the screen readies one
    const combat = await /** @type {any} */ (globalThis).CONFIG.Combat.documentClass.create({ scene: scene.id, active: true });
    await combat.createEmbeddedDocuments("Combatant", tokens.map((t) => ({ tokenId: t.id, sceneId: scene.id, actorId: t.actorId, hidden: t.hidden })));
    await combat.startCombat();
    return { was, scene: scene.id, combat: combat.id, actors: [hero.id, foe.id, lurker.id] };
  }, NAME);
  try {
    for (const page of [gm, player]) await page.waitForFunction((id) => /** @type {any} */ (globalThis).canvas.ready && /** @type {any} */ (globalThis).canvas.scene?.id === id, ids.scene);
    const row = (/** @type {import("@playwright/test").Page} */ page) => page.locator("#sots-extras-carousel .sots-carousel-turn");
    await expect(row(gm)).toHaveCount(3);
    await expect(row(player)).toHaveCount(2);
    await expect(gm.locator("#sots-extras-carousel .is-hidden")).toHaveCount(1);
    // the GM gives the first turn, as the screen's Start with does
    await expect(gm.locator("#sots-extras-carousel .is-now")).toHaveCount(0);
    await gm.evaluate(([combat, n]) => import(new URL("/modules/sots-extras/scripts/rules/initiative.mjs", location.href).href).then(({ giveTurn }) => {
      const c = /** @type {any} */ (game).combats.get(combat);
      return giveTurn(c, c.turns.filter((/** @type {any} */ x) => !x.hidden)[n].id);
    }), /** @type {const} */ ([ids.combat, 0]));
    for (const page of [gm, player]) await expect(page.locator("#sots-extras-carousel .is-now")).toHaveCount(1);
    // whoever is up is drawn larger than the rest
    const size = (/** @type {string} */ sel) => gm.locator(`#sots-extras-carousel ${sel} .sots-carousel-face`).first().evaluate((e) => e.getBoundingClientRect().width);
    await expect.poll(async () => (await size(".is-now")) > (await size(".sots-carousel-turn:not(.is-now)"))).toBe(true);
    // passed on: the next one is up, and the first has acted
    const first = await gm.locator("#sots-extras-carousel .is-now").getAttribute("data-combatant-id");
    await gm.evaluate(([combat, n]) => import(new URL("/modules/sots-extras/scripts/rules/initiative.mjs", location.href).href).then(({ giveTurn }) => {
      const c = /** @type {any} */ (game).combats.get(combat);
      return giveTurn(c, c.turns.filter((/** @type {any} */ x) => !x.hidden)[n].id);
    }), /** @type {const} */ ([ids.combat, 1]));
    await expect.poll(() => gm.locator("#sots-extras-carousel .is-now").getAttribute("data-combatant-id")).not.toBe(first);
    await expect(player.locator(`#sots-extras-carousel [data-combatant-id="${first}"]`)).toHaveClass(/is-acted/u);
    // a click does what the combat tracker's does: the GM's seat selects that token
    await gm.locator(`#sots-extras-carousel [data-combatant-id="${first}"] .sots-carousel-name`).click();
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (globalThis).canvas.tokens.controlled.map((/** @type {any} */ t) => t.combatant?.id))).toEqual([first]);
    // and with any other group of the module's open, whose tools only open windows
    for (const group of ["sotsRun", "sotsReferences", "sotsScreen"]) {
      await gm.locator(`#scene-controls [data-control="${group}"]`).click();
      await expect(gm.locator('#scene-controls-tools [data-tool="pointer"]:visible')).toHaveCount(0);
      await gm.evaluate(() => /** @type {any} */ (globalThis).canvas.tokens.releaseAll());
      await gm.locator(`#sots-extras-carousel [data-combatant-id="${first}"] .sots-carousel-name`).click();
      await expect.poll(() => gm.evaluate(() => /** @type {any} */ (globalThis).canvas.tokens.controlled.map((/** @type {any} */ t) => t.combatant?.id)), group).toEqual([first]);
    }
    fs.mkdirSync("aia-tmp/e2e", { recursive: true });
    await gm.screenshot({ path: "aia-tmp/shots/carousel-gm.png" });
    await player.screenshot({ path: "aia-tmp/shots/carousel-player.png" });
    // the combat over, the carousel goes
    await gm.evaluate((id) => /** @type {any} */ (game).combats.get(id).delete(), ids.combat);
    for (const page of [gm, player]) await expect(page.locator("#sots-extras-carousel")).toBeHidden();
  } finally {
    await gm.evaluate(async ({ was, scene, combat, actors }) => {
      const g = /** @type {any} */ (game);
      await g.combats.get(combat)?.delete();
      // each seat draws its tokens again without their turn marks: core breaks if the scene goes first
      await new Promise((r) => {
        setTimeout(r, 1000);
      });
      if (was) await g.scenes.get(was)?.activate();
      await g.scenes.get(scene)?.delete();
      for (const id of actors) await g.actors.get(id)?.delete();
    }, ids);
  }
});

test("Health and Morale darken band by band on the turn card and on the small tokens", async ({ gm, player }) => {
  const was = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"));
  const ids = await stageFight(gm, player, `${NAME} shades`, [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Health: 10, Morale: 8 } },
    { key: "foe", name: "Foe", type: "npc", system: { resources: { health: { min: -12, value: 5, max: 8 }, morale: { min: -12, value: -7, max: 8 } } } },
  ]);
  try {
    const colors = await gm.evaluate(async (hero) => {
      const { getTable, paletteColor } = await import(new URL("/modules/sots-extras/scripts/rules/table-store.mjs", location.href).href);
      const { setTable } = await import(new URL("/modules/sots-extras/scripts/rules/rules.mjs", location.href).href);
      // the bands come with the user's book, so the spec sets edges of its own
      for (const key of ["healthBands", "moraleBands"]) await setTable(key, getTable(key).map((/** @type {any} */ r, /** @type {number} */ i) => ({ ...r, edge: [null, 1, 6, 10][i] })));
      const items = /** @type {any} */ (game).actors.get(hero).items;
      await items.getName("Health").update({ "system.min": -12, "system.pool": -3 });
      await items.getName("Morale").update({ "system.min": -12, "system.pool": 4 });
      const rgb = (/** @type {string} */ key) => `rgb(${(String(paletteColor(key)).match(/[0-9a-f]{2}/giu) ?? []).map((x) => Number.parseInt(x, 16)).join(", ")})`;
      return { health: rgb("health"), health1: rgb("health1"), morale: rgb("morale"), morale2: rgb("morale2") };
    }, ids.actors.hero);
    const card = player.locator("#sots-extras-carousel .is-card");
    await expect(card.locator(".is-health output")).toHaveCSS("color", colors.health1);
    await expect(card.locator(".is-morale output")).toHaveCSS("color", colors.morale);
    const tokens = gm.locator("#sots-extras-carousel .is-foe .sots-marks .sots-coin");
    await expect(tokens.nth(0)).toHaveCSS("background-color", colors.health);
    await expect(tokens.nth(1)).toHaveCSS("background-color", colors.morale2);
  } finally {
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), was);
    await strikeFight(gm, player, ids);
  }
});

test("a spent attack ability takes a Refresh token from the turn card", async ({ gm, player }) => {
  const rules = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"));
  const ids = await stageFight(gm, player, `${NAME} token`, [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Health: 10, Morale: 8, Warfare: 6 } },
    { key: "foe", name: "Foe", type: "npc" },
  ]);
  try {
    await setPools(gm, [{ id: "p1", value: 0 }]);
    await gm.evaluate(async ([hero, had]) => {
      const g = /** @type {any} */ (game);
      // a made-up rate: each token restores one point
      await g.settings.set("sots-extras", "rules", { .../** @type {any} */ (had), refreshRate: 1 });
      await g.actors.get(hero).items.getName("Warfare").update({ "system.pool": 2 });
    }, /** @type {const} */ ([ids.actors.hero, rules]));
    const take = player.locator("#sots-extras-carousel .is-card [data-action=takeToken]");
    const now = async () => [await gm.evaluate((hero) => /** @type {any} */ (game).actors.get(hero).items.getName("Warfare").system.pool, ids.actors.hero), await tokensNow(gm)];
    // no tokens, no button; it comes with the first ones
    await expect(player.locator("#sots-extras-carousel .is-card [data-action=act]").first()).toBeVisible();
    await expect(take).toHaveCount(0);
    await setPools(gm, [{ id: "p1", value: 3 }]);
    await expect(take).toHaveCount(1);
    await player.screenshot({ path: "aia-tmp/shots/carousel-token.png" });
    await take.click();
    await expect.poll(now).toEqual([3, 2]);
    // the Stage Manager keeps no list of its own
    await expect(gm.locator("#sots-extras-dashboard [data-application-part=tokens]")).toHaveCount(0);
  } finally {
    await gm.evaluate((had) => /** @type {any} */ (game).settings.set("sots-extras", "rules", had), rules);
    await strikeFight(gm, player, ids);
  }
});
