/**
 * The fight's carousel: with a combat running, every seat sees the
 * combatants across the top, whoever is up larger and marked, who has acted
 * faded; a player never sees a hidden one. It goes with the combat. What it
 * made is deleted after.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";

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
    await gm.evaluate((([combat, n]) => import(new URL("/modules/sots-extras/scripts/rules/initiative.mjs", location.href).href).then(({ giveTurn }) => { const c = /** @type {any} */ (game).combats.get(combat); return giveTurn(c, c.turns.filter((/** @type {any} */ x) => !x.hidden)[n].id); })), /** @type {const} */ ([ids.combat, 0]));
    for (const page of [gm, player]) await expect(page.locator("#sots-extras-carousel .is-now")).toHaveCount(1);
    // whoever is up is drawn larger than the rest
    const size = (/** @type {string} */ sel) => gm.locator(`#sots-extras-carousel ${sel} .sots-carousel-face`).first().evaluate((e) => e.getBoundingClientRect().width);
    await expect.poll(async () => (await size(".is-now")) > (await size(".sots-carousel-turn:not(.is-now)"))).toBe(true);
    // passed on: the next one is up, and the first has acted
    const first = await gm.locator("#sots-extras-carousel .is-now").getAttribute("data-combatant-id");
    await gm.evaluate((([combat, n]) => import(new URL("/modules/sots-extras/scripts/rules/initiative.mjs", location.href).href).then(({ giveTurn }) => { const c = /** @type {any} */ (game).combats.get(combat); return giveTurn(c, c.turns.filter((/** @type {any} */ x) => !x.hidden)[n].id); })), /** @type {const} */ ([ids.combat, 1]));
    await expect.poll(() => gm.locator("#sots-extras-carousel .is-now").getAttribute("data-combatant-id")).not.toBe(first);
    await expect(player.locator(`#sots-extras-carousel [data-combatant-id="${first}"]`)).toHaveClass(/is-acted/);
    // a click does what the combat tracker's does: the GM's seat selects that token
    await gm.locator(`#sots-extras-carousel [data-combatant-id="${first}"] .sots-carousel-name`).click();
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (globalThis).canvas.tokens.controlled.map((/** @type {any} */ t) => t.combatant?.id))).toEqual([first]);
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
      await new Promise((r) => setTimeout(r, 1000));
      if (was) await g.scenes.get(was)?.activate();
      await g.scenes.get(scene)?.delete();
      for (const id of actors) await g.actors.get(id)?.delete();
    }, ids);
  }
});
