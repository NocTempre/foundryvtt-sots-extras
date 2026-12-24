/**
 * Phase 1's played session, over an imported Losing Face (the user's own PDF,
 * named by SOTS_PDF_LF; skipped without it), with the book's own rules values:
 * the GM runs Scene 1 from the dashboard while a player's pregen finds a
 * clue, moves on to Scene 2 and readies its foe; the player hits the foe from
 * their sheet and applies the damage through the GM; the GM marks the foe
 * defeated, its Refresh tokens reach the party, and the player takes one
 * back into Warfare. What it made is deleted and the world put back after.
 */
import fs from "node:fs";
import { expect, test, toTab } from "./fixtures.mjs";
import { begin, cleanup, importBook, moveTo, pdf } from "./lf.mjs";
import { savedFight } from "./play.mjs";

const SCENE = "sots-extras session scene";
// what the session looked like, surface by surface, for review beside the design (local only)
const SHOTS = "aia-tmp/shots/session";

test("a session runs from the dashboard with the imported rules", async ({ gm, player }) => {
  test.skip(!pdf, "SOTS_PDF_LF names the user's own Losing Face PDF");
  test.setTimeout(300_000);
  await cleanup(gm);
  const playerId = await player.evaluate(() => String(/** @type {any} */ (game).user.id));
  const was = await gm.evaluate((id) => {
    const g = /** @type {any} */ (game);
    const get = (/** @type {string} */ k) => g.settings.get("sots-extras", k);
    return { dashboard: get("dashboard"), art: get("art"), theme: get("themeArt"), rules: get("rules"), pools: get("partyPools"), scene: g.scenes.active?.id ?? null, character: g.users.get(id).character?.id ?? null, combats: g.combats.map((/** @type {any} */ c) => c.id) };
  }, playerId);
  try {
    await gm.evaluate(async () => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "dashboard", {});
      await g.settings.set("sots-extras", "partyPools", [{ id: "party", name: "Tokens", value: 0, max: 0 }]);
    });
    await importBook(gm);

    // the player takes a pregen; the GM opens the dashboard on the title scene, and goes on to Scene 1
    const hero = await gm.evaluate(async (id) => {
      const g = /** @type {any} */ (game);
      const pc = g.actors.find((/** @type {any} */ a) => a.type === "pc" && a.getFlag("sots-extras", "import")?.book === "lf");
      await pc.update({ [`ownership.${id}`]: 3 });
      await g.users.get(id).update({ character: pc.id });
      // a sure hit for the spec: Warfare's pool high enough to reach any Threshold
      await pc.items.find((/** @type {any} */ i) => i.name === "Warfare").update({ "system.rating": 8, "system.pool": 8 });
      const { DashboardApp } = await import(new URL("/modules/sots-extras/scripts/dashboard/dashboard.mjs", location.href).href);
      await new DashboardApp().render({ force: true });
      return { id: pc.id, name: pc.name };
    }, playerId);
    const dash = gm.locator("#sots-extras-dashboard");
    await begin(gm, player);

    // a clue the player's hero can find, marked found by them
    // hero-first: pick their hero in the cast, mark found the first clue they can find, then back to every hero
    const face = dash.locator(`button[data-action="look"][data-hero="${hero.id}"]`).first();
    await face.click();
    await expect(face).toHaveAttribute("aria-pressed", "true");
    const id = await dash.locator(".sots-dashboard-section li[data-clue]:not(.is-dim):not(.is-gated):has([data-state=clue]:enabled)").first().getAttribute("data-clue");
    await dash.locator(`.sots-dashboard-section li[data-clue="${id}"] [data-state=clue]`).click();
    await expect(dash.locator(`.sots-dashboard-section li[data-clue="${id}"]`)).toHaveClass(/is-clue/u);
    await face.click();
    const clue = dash.locator(`.sots-dashboard-section li[data-clue="${id}"]`);
    await dash.locator(`[data-action=beatTo][data-section="${await clue.evaluate((e) => e.closest("[data-section]")?.getAttribute("data-section"))}"]`).click();
    await expect(clue.locator(".sots-clue-sub")).toContainText(hero.name);
    fs.mkdirSync(SHOTS, { recursive: true });
    await dash.screenshot({ path: `${SHOTS}/dashboard.png` });

    // on to Scene 2, activated in Foundry's navigation, where the import saved its fight
    await moveTo(gm, 2);
    await expect(dash.locator(".sots-screen")).toHaveAttribute("data-n", "2");
    // the table's scene is Foundry's active one: the player's canvas moves there before anything else happens
    await expect.poll(() => player.evaluate(() => {
      const c = /** @type {any} */ (globalThis).canvas;
      return c?.ready ? Number(c.scene?.getFlag("sots-extras", "adventure")?.n) : 0;
    }), { timeout: 30_000 }).toBe(2);
    await savedFight(gm);
    const foe = await gm.evaluate(async ([scene, heroId]) => {
      const g = /** @type {any} */ (game);
      const F = /** @type {any} */ (foundry);
      let combatant = null;
      for (let i = 0; i < 50 && !combatant; i++) {
        combatant = g.combat?.combatants.find((/** @type {any} */ c) => c.actor?.type !== "pc") ?? null;
        if (!combatant) {
          await new Promise((r) => {
            setTimeout(r, 100);
          });
        }
      }
      const npc = combatant.actor;
      // the GM places the hero and the foe on a scene everyone sees
      const s = await F.documents.Scene.create({ name: scene, width: 1000, height: 800, tokenVision: false });
      const [, token] = await s.createEmbeddedDocuments("Token", [{ actorId: heroId, actorLink: true, x: 100, y: 100 }, { actorId: npc.id, x: 300, y: 100 }]);
      // the tokens first: a seat still changing scene can't draw new ones
      await s.activate();
      return { id: npc.id, name: npc.name, token: token.id, combatant: combatant.id, health: token.actor.system.resources.health.value, refresh: npc.getFlag("sots-extras", "foe")?.refresh ?? 0 };
    }, /** @type {const} */ ([SCENE, hero.id]));
    expect(foe.refresh, "the foe's Refresh tokens came with the import").toBeGreaterThan(0);

    // the player targets the foe and attacks from their sheet
    // drawn, not only listed: the canvas may still be drawing the scene the GM just activated
    await expect.poll(() => player.evaluate((id) => {
      const c = /** @type {any} */ (globalThis).canvas;
      return Boolean(c?.ready && c.tokens?.get(id)?.targetArrows);
    }, foe.token)).toBe(true);
    await player.evaluate(async ([id, heroId]) => {
      const g = /** @type {any} */ (game);
      /** @type {any} */ (globalThis).canvas.tokens.get(id).setTarget(true, { releaseOthers: true });
      await g.actors.get(heroId).sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 900 } });
      const ui = /** @type {any} */ (globalThis).ui;
      ui.sidebar.expand?.();
      ui.sidebar.changeTab("chat", "primary");
    }, /** @type {const} */ ([foe.token, hero.id]));
    const sheet = player.locator(".sots-hero:not(.sots-foe)");
    await toTab(sheet, "general");
    await sheet.locator(".sots-grow-row", { hasText: "Warfare" }).locator(".sots-name").click({ button: "right" });
    const dialog = player.locator(".sots-roll-dialog");
    await dialog.locator("[name=spend]").fill("8");
    await dialog.locator("button[data-action=ok]").click();
    await expect(dialog).toHaveCount(0);
    const attackId = await player.locator("#sidebar .chat-message").filter({ has: player.locator(".sots-card-target") }).last().getAttribute("data-message-id");
    const attack = player.locator(`#sidebar .chat-message[data-message-id="${attackId}"]`);
    await expect(attack.locator(".is-hit")).toHaveCount(1);

    // the hit's damage, rolled with the attack and applied through the GM
    const damage = attack;
    const apply = damage.locator("[data-sots-apply=health]");
    await apply.click();
    await expect(damage.locator(".sots-card-done")).toBeVisible();
    await sheet.screenshot({ path: `${SHOTS}/hero-sheet.png` });
    await player.locator("#sidebar #chat").screenshot({ path: `${SHOTS}/chat-cards.png` });
    await expect.poll(() => gm.evaluate(([scene, id]) => /** @type {any} */ (game).scenes.getName(scene).tokens.get(id).actor.system.resources.health.value, /** @type {const} */ ([SCENE, foe.token]))).toBeLessThan(foe.health);

    // the GM marks the foe defeated: its tokens reach the party, and the player takes one
    await gm.evaluate((id) => /** @type {any} */ (game).combats.find((/** @type {any} */ c) => c.combatants.has(id)).combatants.get(id).update({ defeated: true }), foe.combatant);
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "partyPools")[0].value)).toBe(foe.refresh);
    await sheet.locator(".sots-grow-row", { hasText: "Warfare" }).locator("[data-action=takeToken]").click();
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "partyPools")[0].value)).toBe(foe.refresh - 1);

    // the foe's sheet, and the adventure journal on its scene map and first chapter
    await gm.evaluate(async (id) => {
      /** @type {any} */ (foundry).applications.instances.get("sots-extras-dashboard")?.close();
      await /** @type {any} */ (game).actors.get(id).sheet.render({ force: true, position: { left: 10, top: 10, width: 820, height: 900 } });
      /** @type {any} */ (globalThis).ui.notifications.clear?.();
    }, foe.id);
    await gm.locator(".sots-foe").screenshot({ path: `${SHOTS}/foe-sheet.png` });
    const journal = await gm.evaluate(async (id) => {
      const g = /** @type {any} */ (game);
      await g.actors.get(id).sheet.close();
      const j = g.journal.find((/** @type {any} */ x) => x.getFlag("sots-extras", "adventure"));
      const pages = j.pages.contents.sort((/** @type {any} */ a, /** @type {any} */ b) => a.sort - b.sort);
      // the map is the page after the cover; the chapter is the first scene's
      await j.sheet.render({ force: true, pageId: pages[1].id, position: { left: 10, top: 10, width: 1000, height: 900 } });
      /** @type {any} */ (globalThis).ui.notifications.clear?.();
      return { id: j.id, chapter: /** @type {any} */ (game).modules.get("sots-extras").api.scenesOf(j).find((/** @type {any} */ x) => x.n === 1).page };
    }, foe.id);
    const sheetOf = gm.locator(".journal-entry, .journal-sheet").last();
    await gm.waitForTimeout(800);
    await sheetOf.screenshot({ path: `${SHOTS}/scene-map.png` });
    await gm.evaluate(({ id, chapter }) => /** @type {any} */ (game).journal.get(id).sheet.goToPage(chapter), journal);
    await gm.waitForTimeout(800);
    await sheetOf.screenshot({ path: `${SHOTS}/journal.png` });
    await gm.evaluate((id) => /** @type {any} */ (game).journal.get(id).sheet.close(), journal.id);
  } finally {
    await player.evaluate(async () => {
      const F = /** @type {any} */ (foundry);
      for (const app of [...F.applications.instances.values()]) if (app instanceof F.applications.api.DocumentSheetV2 || app.options?.classes?.includes("sots-roll-dialog")) await app.close();
    });
    await gm.evaluate(async ([scene, before, id]) => {
      const g = /** @type {any} */ (game);
      /** @type {any} */ (foundry).applications.instances.get("sots-extras-dashboard")?.close();
      await g.users.get(id).update({ character: before.character });
      if (before.scene) await g.scenes.get(before.scene)?.activate();
      for (const s of g.scenes.filter((/** @type {any} */ x) => x.name === scene)) await s.delete();
      for (const c of g.combats.filter((/** @type {any} */ x) => !before.combats.includes(x.id))) await c.delete();
      // a card deleted while another seat still slides it in breaks core's notification
      await new Promise((r) => {
        setTimeout(r, 600);
      });
      const lf = new Set(g.actors.filter((/** @type {any} */ a) => a.getFlag("sots-extras", "import")?.book === "lf").map((/** @type {any} */ a) => a.name));
      for (const m of g.messages.filter((/** @type {any} */ x) => lf.has(x.speaker?.alias))) await m.delete();
      const set = (/** @type {string} */ k, /** @type {unknown} */ v) => g.settings.set("sots-extras", k, v);
      await set("dashboard", before.dashboard);
      await set("art", before.art);
      await set("themeArt", before.theme);
      await set("rules", before.rules);
      await set("partyPools", before.pools);
    }, /** @type {const} */ ([SCENE, was, playerId]));
    await cleanup(gm);
  }
});
