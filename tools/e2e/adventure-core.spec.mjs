/**
 * The core book's own adventure, played from its first scene to its last over
 * an import of the user's own PDF (named by SOTS_PDF_CORE; skipped without
 * it), as adventure.spec.mjs plays Losing Face. What it made is deleted and
 * the world put back after.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { cleanup, importBook } from "./lf.mjs";
import { SURE, playScenes } from "./play.mjs";
import { poolsBack, poolsNow, setPools, tokensNow } from "./pools.mjs";

/** @typedef {import("@playwright/test").Page} Page */
const file = process.env.SOTS_PDF_CORE;
const HERO = "sots-extras core hero";
// each scene on both seats, for review (local only)
const SHOTS = "aia-tmp/shots/adventure-core";

/**
 * The title scene: every question the book asks is there, an answer reaches the player.
 * @param {Page} gm
 * @param {Page} player
 */
async function opening(gm, player) {
  const card = gm.locator("#sots-extras-dashboard .sots-screen-opening");
  expect(await card.locator(".sots-screen-questions li").count()).toBeGreaterThan(0);
  const answer = card.locator("[data-question='0'] textarea[data-opening=answer]");
  await answer.fill("They owe the captain a favour");
  await answer.blur();
  await expect(player.locator("#sots-extras-dashboard .sots-screen-opening [data-question='0'] .sots-screen-answer")).toHaveText("They owe the captain a favour");
  for (const [page, who] of /** @type {const} */ ([[gm, "gm"], [player, "player"]])) await page.screenshot({ path: `${SHOTS}/scene-0-${who}.png` });
}

test("the core book's adventure plays from its first scene to its last", { tag: ["@core.329.1", "@core.342.1", "@core.357.1"] }, async ({ gm, player }) => {
  test.skip(!file, "SOTS_PDF_CORE names the user's own core book PDF");
  test.setTimeout(1_800_000);
  // a world that has the book already keeps it
  const had = await gm.evaluate(() => /** @type {any} */ (game).journal.some((/** @type {any} */ j) => j.getFlag("sots-extras", "adventure") && j.getFlag("sots-extras", "import")?.book === "core"));
  fs.mkdirSync(SHOTS, { recursive: true });
  const playerId = await player.evaluate(() => String(/** @type {any} */ (game).user.id));
  const pools = await poolsNow(gm);
  const was = await gm.evaluate((id) => {
    const g = /** @type {any} */ (game);
    const kept = Object.fromEntries(["dashboard", "stage", "art", "themeArt", "rules"].map((k) => [k, g.settings.get("sots-extras", k)]));
    const ids = (/** @type {any} */ c) => c.map((/** @type {any} */ x) => x.id);
    return { kept, scene: g.scenes.active?.id ?? null, character: g.users.get(id).character?.id ?? null, combats: ids(g.combats), left: ids(g.combats.filter((/** @type {any} */ c) => c.started || !c.getFlag("sots-extras", "import"))), messages: ids(g.messages), tokens: g.scenes.contents.flatMap((/** @type {any} */ x) => ids(x.tokens)), foes: g.actors.filter((/** @type {any} */ a) => a.type === "npc").map((/** @type {any} */ a) => ({ _id: a.id, resources: a.toObject().system.resources, effects: ids(a.effects), refreshed: a.getFlag("sots-extras", "foe")?.refreshed ?? false, given: a.getFlag("sots-extras", "foe")?.given ?? null })) };
  }, playerId);
  try {
    expect(was.left, "no fight left over from another session, but those an import saved").toEqual([]);
    // Foundry opens a player with no character on their own settings
    await player.evaluate(() => Promise.all([.../** @type {any} */ (foundry).applications.instances.values()].filter((app) => app.document?.documentName === "User").map((app) => app.close())));
    await gm.evaluate(async () => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "dashboard", {});
    });
    await setPools(gm, [{ id: "party", value: 0 }]);
    if (!had) await importBook(gm, { id: "core", label: "Swords of the Serpentine", file });
    const { hero, scenes } = await gm.evaluate(async ([id, sure, name]) => {
      const g = /** @type {any} */ (game);
      // the book has no heroes of its own: one of the table's, whose abilities the system fills in after it is made
      const pc = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc" });
      for (let i = 0; i < 100 && pc.items.size < 35; i++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
      const book = g.journal.find((/** @type {any} */ x) => x.getFlag("sots-extras", "adventure") && x.getFlag("sots-extras", "import")?.book === "core");
      const list = g.modules.get("sots-extras").api.scenesOf(book);
      await pc.update({ [`ownership.${id}`]: 3 });
      await g.users.get(id).update({ character: pc.id });
      const pool = sure * list.filter((/** @type {any} */ s) => s.foes.length).length;
      await pc.items.find((/** @type {any} */ i) => i.name === "Warfare").update({ "system.rating": pool, "system.pool": pool });
      const { DashboardApp } = await import(new URL("/modules/sots-extras/scripts/dashboard/dashboard.mjs", location.href).href);
      // another book's adventure may be in the world too
      const dashboard = new DashboardApp();
      await dashboard.runAdventure(book.id);
      await dashboard.render({ force: true });
      return { hero: { id: String(pc.id), name: String(pc.name) }, scenes: /** @type {{n: number, outs: number[], beats: number, places: boolean[], clues: number, foes: number}[]} */ (list.map((/** @type {any} */ s) => ({ n: s.n, outs: s.outs, beats: s.sections.length, places: s.sections.map((/** @type {any} */ x) => Boolean(x.place)), clues: s.sections.reduce((/** @type {number} */ sum, /** @type {any} */ x) => sum + x.clues.length, 0), foes: s.foes.length }))) };
    }, /** @type {const} */ ([playerId, SURE, HERO]));
    // the title scene first, then the book's seven
    expect(scenes.map((s) => s.n)).toEqual([0, 1, 2, 3, 4, 5, 6, 7]);
    const played = await playScenes(gm, player, hero, scenes, { opening, shots: SHOTS });

    // the end: every scene visited, every clue the hero's, every foe's tokens the party's
    const end = await gm.evaluate((id) => {
      const g = /** @type {any} */ (game);
      const progress = /** @type {any} */ (Object.values(g.settings.get("sots-extras", "dashboard")).find((/** @type {any} */ x) => x?.visited));
      return { visited: [...progress.visited].sort((x, y) => (x < y ? -1 : Number(x > y))), clues: g.actors.get(id).items.filter((/** @type {any} */ x) => x.type === "sots-extras.clue").length };
    }, hero.id);
    expect(end).toEqual({ visited: scenes.map((s) => s.n), clues: played.clues });
    expect(played.fights).toBe(scenes.filter((s) => s.foes).length);
    expect(played.shown).toBeGreaterThan(0);
    expect(await tokensNow(gm)).toBe(played.refresh);
  } finally {
    await player.evaluate(async () => {
      const F = /** @type {any} */ (foundry);
      for (const t of [.../** @type {any} */ (game).user.targets]) t.setTarget(false, { releaseOthers: false });
      for (const app of [...F.applications.instances.values()]) if (app instanceof F.applications.api.DialogV2) await app.close();
    });
    await gm.evaluate(async ([before, id]) => {
      const g = /** @type {any} */ (game);
      const F = /** @type {any} */ (foundry);
      const ids = (/** @type {any} */ c) => c.map((/** @type {any} */ x) => x.id);
      for (const app of [...F.applications.instances.values()]) if (app instanceof F.applications.api.DialogV2) await app.close();
      await g.users.get(id).update({ character: before.character });
      for (const c of [...g.combats]) if (!before.combats.includes(c.id)) await c.delete();
      // a book the world had keeps its foes as they were: their tokens are the actors themselves
      for (const { _id, resources, effects, refreshed, given } of before.foes) {
        const foe = g.actors.get(_id);
        if (!foe) continue;
        const made = ids(foe.effects).filter((/** @type {string} */ e) => !effects.includes(e));
        if (made.length) await foe.deleteEmbeddedDocuments("ActiveEffect", made);
        await foe.update({ "system.resources": resources });
        // its tokens go to the party once, so it has them to give again
        if ((foe.getFlag("sots-extras", "foe")?.refreshed ?? false) !== refreshed) await foe.setFlag("sots-extras", "foe", { refreshed, given });
      }
      // the foes and the hero the fights put on the scenes
      for (const x of g.scenes) {
        const made = x.tokens.map((/** @type {any} */ t) => t.id).filter((/** @type {string} */ t) => !before.tokens.includes(t));
        if (made.length) await x.deleteEmbeddedDocuments("Token", made);
      }
      if (before.scene) await g.scenes.get(before.scene)?.activate();
      // a card deleted while another seat still slides it in breaks core's notification
      await new Promise((r) => {
        setTimeout(r, 600);
      });
      for (const m of g.messages.filter((/** @type {any} */ x) => !before.messages.includes(x.id))) await m.delete();
      for (const [k, v] of Object.entries(before.kept)) await g.settings.set("sots-extras", k, v);
    }, /** @type {const} */ ([was, playerId]));
    await poolsBack(gm, pools);
    await gm.evaluate(async (name) => {
      for (const a of /** @type {any} */ (game).actors.filter((/** @type {any} */ x) => x.name === name)) await a.delete();
    }, HERO);
    if (!had) await cleanup(gm, "core");
  }
});
