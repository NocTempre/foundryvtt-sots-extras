/**
 * A fight on an adventure's own scene, for the specs of the fight screen: the
 * actors a spec names, each with a token and a place in the combat, the first
 * one up, and both seats looking at it with nothing over it. `strike` deletes
 * all of it and puts the settings back.
 */
import { expect } from "./fixtures.mjs";

/** @typedef {import("@playwright/test").Page} Page */
/** @typedef {{key: string, name: string, type: "pc"|"npc", own?: boolean, system?: any, flags?: any, abilities?: Record<string, number>, items?: any[]}} Who own: the player's; abilities: each printed name's rating, its pool full */

/**
 * @param {Page} gm
 * @param {Page} player
 * @param {string} name every document's
 * @param {Who[]} people
 * @returns {Promise<{scene: string, book: string, combat: string, actors: Record<string, string>, turns: Record<string, string>, tokens: Record<string, string>, was: any}>} ids by key
 */
export async function stageFight(gm, player, name, people) {
  const playerId = await player.evaluate(() => /** @type {any} */ (game).user.id);
  const was = await gm.evaluate(() => ({ scene: /** @type {any} */ (game).scenes.active?.id ?? null, settings: Object.fromEntries(["rules", "stage", "dashboard"].map((k) => [k, /** @type {any} */ (game).settings.get("sots-extras", k)])) }));
  const ids = await gm.evaluate(async ([name, user, people]) => {
    const F = /** @type {any} */ (foundry);
    const g = /** @type {any} */ (game);
    await g.settings.set("sots-extras", "rules", {});
    const actors = /** @type {Record<string, string>} */ ({});
    for (const p of /** @type {any[]} */ (people)) {
      const actor = await F.documents.Actor.create({ name: `${name} ${p.key}`, type: p.type, system: p.system ?? {}, flags: p.flags ?? {}, ownership: { default: 0, ...(p.own ? { [String(user)]: 3 } : {}) }, items: p.type === "npc" ? p.items ?? [] : [] });
      if (p.type === "pc") {
        // a hero's own items arrive after it does
        for (let i = 0; i < 100 && actor.items.size < 35; i++) await new Promise((r) => setTimeout(r, 100));
        if (p.items) await actor.createEmbeddedDocuments("Item", p.items);
        await actor.updateEmbeddedDocuments("Item", Object.entries(p.abilities ?? {}).map(([k, n]) => ({ _id: actor.items.find((/** @type {any} */ i) => i.name === k && /Ability$/.test(i.type)).id, "system.rating": n, "system.pool": n, "system.max": Math.max(15, Number(n)) })));
        if (p.system) await actor.update({ system: p.system });
      }
      actors[p.key] = actor.id;
    }
    // an adventure's scene, so the fight stands over the stage
    const book = await F.documents.JournalEntry.create({ name, flags: { "sots-extras": { adventure: true } } });
    const scene = await F.documents.Scene.create({ name, width: 1000, height: 800, tokenVision: false, flags: { "sots-extras": { adventure: { journal: book.id, book: book.id, n: 1, title: name, kind: "", ins: [], outs: [], cast: [], foes: [], clues: [], lines: [], sections: {} } } } });
    const tokens = await scene.createEmbeddedDocuments("Token", /** @type {any[]} */ (people).map((p, i) => ({ actorId: actors[p.key], actorLink: p.type === "pc", name: p.name, x: 100 + 150 * i, y: 100 })));
    await scene.activate();
    const combat = await /** @type {any} */ (globalThis).CONFIG.Combat.documentClass.create({ scene: scene.id, active: true });
    const turns = await combat.createEmbeddedDocuments("Combatant", tokens.map((/** @type {any} */ t) => ({ tokenId: t.id, sceneId: scene.id, actorId: t.actorId })));
    await combat.startCombat();
    const { giveTurn } = await import(new URL("/modules/sots-extras/scripts/rules/initiative.mjs", location.href).href);
    // the server gives new documents back in no set order: each is found by its actor
    const of = (/** @type {any[]} */ docs, /** @type {string} */ key) => docs.find((d) => d.actorId === actors[key]);
    await giveTurn(combat, of(turns, /** @type {any[]} */ (people)[0].key).id);
    const byKey = (/** @type {any[]} */ docs, /** @type {string} */ k) => Object.fromEntries(/** @type {any[]} */ (people).map((p) => [p.key, of(docs, p.key)[k]]));
    return { scene: scene.id, book: book.id, combat: combat.id, actors, turns: byKey(turns, "id"), tokens: byKey(tokens, "uuid") };
  }, /** @type {const} */ ([name, playerId, people]));
  for (const page of [gm, player]) {
    // what Foundry and the system ask of a new world is not over the fight
    await page.evaluate(async () => { const F = /** @type {any} */ (foundry); for (const app of [...F.applications.instances.values()]) if (app instanceof F.applications.api.DocumentSheetV2 || app instanceof F.applications.api.DialogV2) await app.close(); });
    await page.waitForFunction((id) => /** @type {any} */ (globalThis).canvas.ready && /** @type {any} */ (globalThis).canvas.scene?.id === id, ids.scene);
    await expect(page.locator("#sots-extras-carousel .sots-carousel-turn")).toHaveCount(people.length);
    await expect(page.locator("#sots-extras-carousel.is-large")).toBeVisible();
    await page.evaluate(() => { const ui = /** @type {any} */ (globalThis).ui; ui.sidebar.expand?.(); ui.sidebar.changeTab("chat", "primary"); });
  }
  return { ...ids, was };
}

/**
 * Deletes all a fight was made of.
 * @param {Page} gm
 * @param {Page} player
 * @param {Awaited<ReturnType<typeof stageFight>>} ids
 */
export async function strikeFight(gm, player, ids) {
  await player.evaluate(() => { for (const x of [.../** @type {any} */ (game).user.targets]) x.setTarget(false, { releaseOthers: false }); });
  await gm.evaluate(async (got) => {
    const g = /** @type {any} */ (game);
    for (const [k, v] of Object.entries(got.was.settings)) await g.settings.set("sots-extras", k, v);
    await g.combats.get(got.combat)?.delete();
    // each seat draws its tokens again without their turn marks: core breaks if the scene goes first
    await new Promise((r) => setTimeout(r, 1000));
    if (got.was.scene) await g.scenes.get(got.was.scene)?.activate();
    else await g.scenes.active?.update({ active: false });
  }, ids);
  for (const page of [gm, player]) await page.waitForFunction(([id, had]) => { const c = /** @type {any} */ (globalThis).canvas; return had ? c.ready && c.scene?.id !== id : !c.ready && !c.scene; }, [ids.scene, ids.was.scene]);
  await gm.evaluate(async (got) => {
    const g = /** @type {any} */ (game);
    await g.scenes.get(got.scene)?.delete();
    await g.journal.get(got.book)?.delete();
    for (const id of Object.values(got.actors)) await g.actors.get(id)?.delete();
  }, ids);
}

/**
 * Aims a seat at one actor's token, by the fight's key. Core breaks on a
 * target it has not drawn yet, which no click could reach: each is drawn first.
 * @param {Page} page
 * @param {string} uuid the token's
 */
export const aimAt = async (page, uuid) => {
  await page.waitForFunction(() => /** @type {any} */ (globalThis).canvas.tokens.placeables.every((/** @type {any} */ x) => x.targetArrows));
  await page.evaluate((id) => { for (const x of /** @type {any} */ (globalThis).canvas.tokens.placeables) x.setTarget(x.document.uuid === id, { releaseOthers: false }); }, uuid);
};
