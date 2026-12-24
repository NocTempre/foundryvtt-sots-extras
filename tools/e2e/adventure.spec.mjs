/**
 * The whole adventure, played from its first scene to its last over an
 * imported Losing Face (the user's own PDF, named by SOTS_PDF_LF; skipped
 * without it). The GM and a player with a pregen go through every scene on the
 * scene screen: each handout and line to read is shown, each person of the
 * scene speaks, every beat is stepped through, every clue is found, and every
 * scene's foe is fought: the player hits it, the turn passes to it and back,
 * the GM marks it defeated and its Refresh tokens reach the party. Then the
 * table moves on, with no core clue owed. Both seats are checked in every
 * scene. One liberty: the hero's Warfare is high enough that no die can miss.
 * What it made is deleted and the world put back after.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { cleanup, importBook, pdf } from "./lf.mjs";
import { SURE, playScenes } from "./play.mjs";
import { poolsBack, poolsNow, setPools, tokensNow } from "./pools.mjs";

/** @typedef {import("@playwright/test").Page} Page */
// each scene on both seats, for review beside the design (local only)
const SHOTS = "aia-tmp/shots/adventure";

/**
 * The title scene: its questions, answered by the GM and read by the player, over the heroes' portraits.
 * @param {Page} gm
 * @param {Page} player
 */
async function opening(gm, player) {
  // the GM activates it, as at the start of a session: both seats see the cover behind it
  await gm.evaluate(() => /** @type {any} */ (game).scenes.find((/** @type {any} */ s) => s.getFlag("sots-extras", "adventure")?.book === "lf" && s.getFlag("sots-extras", "adventure")?.n === 0).activate());
  for (const page of [gm, player]) {
    await expect.poll(() => page.evaluate(() => {
      const c = /** @type {any} */ (globalThis).canvas;
      return c?.ready && !c.loading ? String(c.level?.background?.src ?? "") : "";
    }), { timeout: 30_000 }).toMatch(/lf-art1\.webp/u);
  }
  // the table answers the book's questions before the first scene: the GM writes the answer, every seat reads it
  const card = gm.locator("#sots-extras-dashboard .sots-screen-opening");
  await expect(card.locator(".sots-screen-questions li")).toHaveCount(8);
  await card.locator("[data-question='0'] textarea[data-opening=answer]").fill("Late autumn, the canals half frozen");
  await card.locator("[data-question='0'] textarea[data-opening=answer]").blur();
  const seen = player.locator("#sots-extras-dashboard .sots-screen-opening");
  await expect(seen.locator("[data-question='0'] .sots-screen-answer")).toHaveText("Late autumn, the canals half frozen");
  await expect(seen.locator("[data-question='1'] .sots-screen-answer")).toHaveClass(/is-open/u);
  await expect(seen.locator("textarea, input")).toHaveCount(0);
  // the heroes line up along its foot, as portraits
  await expect(player.locator("#sots-extras-dashboard .sots-screen-foot.is-opening .sots-screen-tile.is-hero").first()).toBeVisible();
  for (const [page, who] of /** @type {const} */ ([[gm, "gm"], [player, "player"]])) {
    // only the screen in the shots: a window the seat has open, such as the player's own settings, is closed
    await page.evaluate(() => Promise.all([.../** @type {any} */ (foundry).applications.instances.values()].filter((app) => app.id !== "sots-extras-dashboard" && app.rendered && app.options.window?.frame !== false && app.window?.header).map((app) => app.close())));
    await page.evaluate(() => /** @type {any} */ (globalThis).ui.notifications?.clear());
    await page.screenshot({ path: `${SHOTS}/scene-0-${who}.png` });
  }
}

test("Losing Face plays from its first scene to its last", { tag: ["@lf.10.1", "@lf.18.1", "@lf.30.1"] }, async ({ gm, player }) => {
  test.skip(!pdf, "SOTS_PDF_LF names the user's own Losing Face PDF");
  test.setTimeout(900_000);
  await cleanup(gm);
  fs.mkdirSync(SHOTS, { recursive: true });
  const playerId = await player.evaluate(() => String(/** @type {any} */ (game).user.id));
  const pools = await poolsNow(gm);
  const was = await gm.evaluate((id) => {
    const g = /** @type {any} */ (game);
    const kept = Object.fromEntries(["dashboard", "stage", "art", "themeArt", "rules"].map((k) => [k, g.settings.get("sots-extras", k)]));
    const ids = (/** @type {any} */ c) => c.map((/** @type {any} */ x) => x.id);
    return { kept, scene: g.scenes.active?.id ?? null, character: g.users.get(id).character?.id ?? null, combats: ids(g.combats), left: ids(g.combats.filter((/** @type {any} */ c) => c.started || !c.getFlag("sots-extras", "import"))), messages: ids(g.messages) };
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
    await importBook(gm);
    const { hero, scenes } = await gm.evaluate(async ([id, sure]) => {
      const g = /** @type {any} */ (game);
      const pc = g.actors.find((/** @type {any} */ a) => a.type === "pc" && a.getFlag("sots-extras", "import")?.book === "lf");
      const book = g.journal.find((/** @type {any} */ x) => x.getFlag("sots-extras", "adventure") && x.getFlag("sots-extras", "import")?.book === "lf");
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
      return { hero: { id: String(pc.id), name: String(pc.name) }, scenes: /** @type {{n: number, outs: number[], beats: number, clues: number, foes: number}[]} */ (list.map((/** @type {any} */ s) => ({ n: s.n, outs: s.outs, beats: s.sections.length, clues: s.sections.reduce((/** @type {number} */ sum, /** @type {any} */ x) => sum + x.clues.length, 0), foes: s.foes.length }))) };
    }, /** @type {const} */ ([playerId, SURE]));
    // the title scene first, then the book's five
    expect(scenes.map((s) => s.n)).toEqual([0, 1, 2, 3, 4, 5]);
    const played = await playScenes(gm, player, hero, scenes, { opening, shots: SHOTS });

    // the end: every scene visited, every clue found, the hero's but for the leads anyone sees, every foe's tokens the party's
    const end = await gm.evaluate((id) => {
      const g = /** @type {any} */ (game);
      const progress = /** @type {any} */ (Object.values(g.settings.get("sots-extras", "dashboard")).find((/** @type {any} */ x) => x?.visited));
      return { visited: [...progress.visited].sort((x, y) => (x < y ? -1 : Number(x > y))), clues: Object.keys(progress.found).length, free: g.items.filter((/** @type {any} */ x) => x.type === "sots-extras.clue" && x.system.general && (x.system.key || x.id) in progress.found).length, own: g.actors.get(id).items.filter((/** @type {any} */ x) => x.type === "sots-extras.clue").length };
    }, hero.id);
    expect(end).toEqual({ visited: scenes.map((s) => s.n), clues: played.clues, free: end.free, own: played.clues - end.free });
    expect(end.free).toBeGreaterThan(0);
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
      for (const app of [...F.applications.instances.values()]) if (app instanceof F.applications.api.DialogV2) await app.close();
      await g.users.get(id).update({ character: before.character });
      for (const c of [...g.combats]) if (!before.combats.includes(c.id)) await c.delete();
      if (before.scene) await g.scenes.get(before.scene)?.activate();
      // a card deleted while another seat still slides it in breaks core's notification
      await new Promise((r) => {
        setTimeout(r, 600);
      });
      for (const m of g.messages.filter((/** @type {any} */ x) => !before.messages.includes(x.id))) await m.delete();
      for (const [k, v] of Object.entries(before.kept)) await g.settings.set("sots-extras", k, v);
    }, /** @type {const} */ ([was, playerId]));
    await poolsBack(gm, pools);
    await cleanup(gm);
  }
});
