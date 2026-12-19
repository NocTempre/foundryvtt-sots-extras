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
import { cleanup, drawer, importBook, navTo, pdf } from "./lf.mjs";

/** @typedef {import("@playwright/test").Page} Page */
// each scene on both seats, for review beside the design (local only)
const SHOTS = "aia-tmp/shots/adventure";
const SURE = 8;

/**
 * @param {Page} page
 * @param {string} tab
 */
const sidebar = (page, tab) => page.evaluate((name) => { const bar = /** @type {any} */ (globalThis).ui.sidebar; bar.changeTab(name, "primary"); bar.expand(); }, tab);
/** @param {Page} page */
const collapse = (page) => page.evaluate(() => /** @type {any} */ (globalThis).ui.sidebar.collapse());
/** @param {Page} gm */
const party = (gm) => gm.evaluate(() => Number(/** @type {any} */ (game).settings.get("sots-extras", "partyPools")[0].value));

/**
 * The title scene: its questions, answered by the GM and read by the player, over the heroes' portraits.
 * @param {Page} gm
 * @param {Page} player
 */
async function opening(gm, player) {
  // the GM activates it, as at the start of a session: both seats see the cover behind it
  await gm.evaluate(() => /** @type {any} */ (game).scenes.find((/** @type {any} */ s) => s.getFlag("sots-extras", "adventure")?.book === "lf" && s.getFlag("sots-extras", "adventure")?.n === 0).activate());
  for (const page of [gm, player]) await expect.poll(() => page.evaluate(() => { const c = /** @type {any} */ (globalThis).canvas; return c?.ready && !c.loading ? String(c.level?.background?.src ?? "") : ""; }), { timeout: 30_000 }).toMatch(/lf-art1\.webp/);
  // the table answers the book's questions before the first scene: the GM writes the answer, every seat reads it
  const card = gm.locator("#sots-extras-dashboard .sots-screen-opening");
  await expect(card.locator(".sots-screen-questions li")).toHaveCount(8);
  await card.locator("[data-question='0'] textarea[data-opening=answer]").fill("Late autumn, the canals half frozen");
  await card.locator("[data-question='0'] textarea[data-opening=answer]").blur();
  const seen = player.locator("#sots-extras-dashboard .sots-screen-opening");
  await expect(seen.locator("[data-question='0'] .sots-screen-answer")).toHaveText("Late autumn, the canals half frozen");
  await expect(seen.locator("[data-question='1'] .sots-screen-answer")).toHaveClass(/is-open/);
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

/**
 * Shows every handout and line of the scene, and has each of its people speak.
 * @param {Page} gm
 * @param {Page} player
 */
async function present(gm, player) {
  const dash = gm.locator("#sots-extras-dashboard");
  const shown = player.locator("#sots-extras-dashboard .sots-screen-presented");
  await drawer(gm, "handouts");
  const pane = dash.locator('[data-pane="handouts"]');
  const pages = await pane.locator("[data-action=show]").evaluateAll((all) => all.map((b) => String(b.getAttribute("data-page"))));
  for (const page of pages) {
    await pane.locator(`[data-action=show][data-page="${page}"]`).click();
    await expect(shown.locator("img")).toBeVisible();
    await expect.poll(() => shown.locator("img").evaluate((i) => /** @type {HTMLImageElement} */ (i).naturalWidth)).toBeGreaterThan(0);
    // the journal's page itself, not a copy: a change to it shows on the player's stage, and back again
    const rename = (/** @type {string} */ add) => gm.evaluate(([id, more]) => { const p = /** @type {any} */ (game).journal.find((/** @type {any} */ j) => j.pages.has(id)).pages.get(id); return p.update({ name: more ? `${p.name}${more}` : p.name.slice(0, -1) }); }, /** @type {const} */ ([page, add]));
    await rename("*");
    await expect(shown.locator("h3")).toHaveText(/\*$/);
    await rename("");
    await expect(shown.locator("h3")).not.toHaveText(/\*$/);
  }
  const lines = await pane.locator("[data-action=say]").evaluateAll((all) => all.map((b) => String(b.getAttribute("data-line"))));
  for (const line of lines) {
    await pane.locator(`[data-action=say][data-line="${line}"]`).click();
    await expect(shown.locator("p")).not.toBeEmpty();
  }
  for (const uuid of await dash.locator(".sots-screen-tile[data-actor]").evaluateAll((all) => all.map((e) => String(e.getAttribute("data-actor"))))) {
    const tile = dash.locator(`.sots-screen-tile[data-actor="${uuid}"]`);
    // a line read aloud already put its speaker on the stage; a second click would
    // take them off; the line can reach the tile just after it was looked at, so a click that took them off is put right
    await expect(async () => {
      if (!(await tile.evaluate((e) => e.classList.contains("is-speaking")))) await tile.locator("[data-action=speak]").click();
      await expect(tile).toHaveClass(/is-speaking/, { timeout: 2000 });
    }).toPass({ timeout: 15_000 });
    await expect(player.locator("#sots-extras-dashboard .sots-screen-speaker b")).not.toBeEmpty();
  }
  return pages.length + lines.length;
}

/**
 * Finds every clue of the scene: those the hero has the ability for through
 * the hero, the rest given to them by name.
 * @param {Page} gm
 * @param {string} hero
 */
async function investigate(gm, hero) {
  const dash = gm.locator("#sots-extras-dashboard");
  await drawer(gm, "clues");
  const keys = await dash.locator(".sots-dashboard-section li[data-clue]").evaluateAll((all) => all.map((e) => String(e.getAttribute("data-clue"))));
  const face = dash.locator(`button.sots-screen-face[data-action="look"][data-hero="${hero}"]`);
  if (keys.length) {
    await face.click();
    await expect(dash.locator(".sots-dashboard-looking")).toBeVisible();
    const own = dash.locator(".sots-dashboard-looking li[data-clue] [data-action=found]");
    for (let left = await own.count(); left > 0; left--) {
      await own.first().click();
      await expect(own).toHaveCount(left - 1);
    }
    await face.click();
    await expect(dash.locator(".sots-dashboard-looking")).toHaveCount(0);
  }
  // clues add up: from the last beat the drawer still offers every earlier beat's clue not found yet, and lets a beat go once it has none
  const isFound = (/** @type {string} */ key) => gm.evaluate((k) => Object.values(/** @type {Record<string, any>} */ (/** @type {any} */ (game).settings.get("sots-extras", "dashboard"))).some((x) => k in (x.found ?? {})), key);
  for (const key of keys) {
    if (await isFound(key)) continue;
    await dash.locator(`.sots-dashboard-section li[data-clue="${key}"] [data-action=found]`).click();
    const give = gm.locator(".sots-give");
    await give.locator(`input[name="${hero}"]`).check();
    await give.locator("button[data-action=ok]").click();
    await expect(give).toHaveCount(0);
    await expect.poll(() => isFound(key)).toBe(true);
  }
  await expect(dash.locator(".sots-dashboard-owed")).toHaveCount(0);
  return keys.length;
}

/**
 * Plays the scene's fight, from the Cast drawer to the tracker's End Combat.
 * @param {Page} gm
 * @param {Page} player
 * @param {string} heroName
 * @param {number} n
 */
async function fight(gm, player, heroName, n) {
  const dash = gm.locator("#sots-extras-dashboard");
  await drawer(gm, "cast");
  await dash.locator("[data-action=ready]").click();
  await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).combat?.combatants.size ?? 0)).toBeGreaterThanOrEqual(2);
  const foe = await gm.evaluate(() => {
    const c = /** @type {any} */ (game).combat.combatants.find((/** @type {any} */ x) => x.actor?.type !== "pc");
    return { combatant: c.id, token: c.tokenId, name: c.name, health: c.actor.system.resources.health.value, refresh: Number(c.actor.getFlag("sots-extras", "foe")?.refresh ?? 0) };
  });
  const health = () => gm.evaluate((id) => /** @type {any} */ (game).combat.combatants.get(id).actor.system.resources.health.value, foe.combatant);
  const pool = await party(gm);
  await sidebar(gm, "combat");
  const tracker = gm.locator("#sidebar #combat");
  await tracker.getByRole("button", { name: "Start Combat" }).click();
  for (const page of [gm, player]) await expect(page.locator("#sots-extras-carousel.is-large")).toBeVisible();

  // the GM gives the hero the first turn, and the player aims and attacks from the hero's card
  const pass = async (/** @type {Page} */ page, /** @type {string} */ to) => {
    await sidebar(page, "chat");
    await page.locator("#sidebar #chat .chat-message .sots-pass-card [data-sots-pass]:enabled", { hasText: to }).last().click();
  };
  await pass(gm, heroName);
  await collapse(gm);
  const ours = player.locator("#sots-extras-carousel");
  const card = ours.locator(".is-card.is-now");
  await expect(card).toContainText(heroName);
  // drawn, not only listed: the canvas may still be drawing the token just placed
  await expect.poll(() => player.evaluate((id) => Boolean(/** @type {any} */ (globalThis).canvas?.tokens?.get(id)?.targetArrows), foe.token)).toBe(true);
  // with a quick reference open beside the fight, the row still aims
  await player.locator('#scene-controls [data-control="sotsReferences"]').click();
  await player.locator('#scene-controls-tools [data-tool="healthBands"]').click();
  const reference = player.locator("#sots-extras-reference-healthBands");
  await expect(reference.locator(".sots-reference-names th")).toHaveCount(4);
  await player.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-reference-healthBands").setPosition({ left: 100, top: 560 }));
  await ours.locator(".is-foe .sots-carousel-face").first().click();
  await expect(card.locator(".sots-carousel-aim")).toContainText("Health Threshold");
  await player.screenshot({ path: `${SHOTS}/scene-${n}-fight-player.png` });
  await reference.locator("[data-action=close]").click();
  await gm.screenshot({ path: `${SHOTS}/scene-${n}-fight-gm.png` });
  await card.locator("[data-action=act]", { hasText: "Warfare" }).click();
  const dialog = player.locator(".sots-roll-dialog");
  await dialog.locator("[name=spend]").fill(String(SURE));
  await dialog.locator("button[data-action=ok]").click();
  await expect(dialog).toHaveCount(0);
  await sidebar(player, "chat");
  const attack = player.locator("#sidebar .chat-message").filter({ has: player.locator(".sots-card-target") }).last();
  await expect(attack.locator(".is-hit")).toHaveCount(1);
  await attack.locator("[data-sots-apply=health]").click();
  await expect(attack.locator(".sots-card-done")).toBeVisible();
  await expect.poll(health).toBeLessThan(foe.health);

  // the turn passes to the foe, which attacks from its card, and the last to act opens the next round
  await pass(player, foe.name);
  const theirs = gm.locator("#sots-extras-carousel .is-card.is-now.is-foe");
  await expect(theirs).toHaveCount(1);
  const posted = () => gm.evaluate(() => /** @type {any} */ (game).messages.size);
  const was = await posted();
  await theirs.locator("[data-action=act]").first().click();
  await gm.locator(".sots-roll-dialog button[data-action=ok]").click();
  await expect.poll(posted).toBeGreaterThan(was);
  await pass(gm, heroName);
  await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).combat.round)).toBe(2);

  // the GM marks the foe defeated in the tracker, its tokens reach the party, and the tracker ends the fight
  await sidebar(gm, "combat");
  const entry = tracker.locator(`.combatant[data-combatant-id="${foe.combatant}"]`);
  await entry.hover();
  await entry.locator("[data-action=toggleDefeated]").click();
  await expect.poll(() => party(gm)).toBe(pool + foe.refresh);
  await tracker.locator('button[title="End Combat"]').click();
  await gm.locator("dialog.application button[data-action=yes]").click();
  await expect.poll(() => gm.evaluate(() => Boolean(/** @type {any} */ (game).combat))).toBe(false);
  for (const page of [gm, player]) {
    await collapse(page);
    await expect(page.locator("#sots-extras-carousel")).toBeHidden();
    await expect(page.locator("#sots-extras-dashboard .sots-screen-strip")).toBeVisible();
    // core breaks when the scene goes while a lost status still floats off its token
    await page.waitForFunction(() => !Reflect.ownKeys(/** @type {any} */ (foundry).canvas.animation.CanvasAnimation.animations).length);
  }
  return foe.refresh;
}

test("Losing Face plays from its first scene to its last", async ({ gm, player }) => {
  test.skip(!pdf, "SOTS_PDF_LF names the user's own Losing Face PDF");
  test.setTimeout(900_000);
  await cleanup(gm);
  fs.mkdirSync(SHOTS, { recursive: true });
  const playerId = await player.evaluate(() => String(/** @type {any} */ (game).user.id));
  const was = await gm.evaluate((id) => {
    const g = /** @type {any} */ (game);
    const kept = Object.fromEntries(["dashboard", "stage", "art", "themeArt", "rules", "partyPools"].map((k) => [k, g.settings.get("sots-extras", k)]));
    const ids = (/** @type {any} */ c) => c.map((/** @type {any} */ x) => x.id);
    return { kept, scene: g.scenes.active?.id ?? null, character: g.users.get(id).character?.id ?? null, combats: ids(g.combats), messages: ids(g.messages) };
  }, playerId);
  try {
    expect(was.combats, "no fight left over from another session").toEqual([]);
    // Foundry opens a player with no character on their own settings
    await player.evaluate(() => Promise.all([.../** @type {any} */ (foundry).applications.instances.values()].filter((app) => app.document?.documentName === "User").map((app) => app.close())));
    await gm.evaluate(async () => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "dashboard", {});
      await g.settings.set("sots-extras", "partyPools", [{ id: "party", name: "Tokens", value: 0, max: 0 }]);
    });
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
    const played = { clues: 0, shown: 0, fights: 0, refresh: 0 };
    const dash = gm.locator("#sots-extras-dashboard");

    for (const [i, scene] of scenes.entries()) {
      await test.step(`scene ${scene.n}`, async () => {
        if (i) {
          // a lead out of the scene before, or, where the book links none, the scene opened from the navigation and made the table's
          if (scenes[i - 1]?.outs.includes(scene.n)) {
            await drawer(gm, "clues");
            await dash.locator(`[data-action=go][data-scene="${scene.n}"]`).click();
          } else {
            await navTo(gm, scene.n);
            await dash.locator("[data-action=makeCurrent]").click();
          }
        }
        await expect(dash.locator(".sots-screen")).toHaveAttribute("data-n", String(scene.n));
        await expect(dash.locator("[data-action=makeCurrent]")).toHaveCount(0);
        // both seats' canvas follow the table to its scene
        for (const page of [gm, player]) if (i) await expect.poll(() => page.evaluate(() => { const c = /** @type {any} */ (globalThis).canvas; return c?.ready && !c.loading ? Number(c.scene?.getFlag("sots-extras", "adventure")?.n) : 0; }), { timeout: 30_000 }).toBe(scene.n);
        await expect(player.locator("#sots-extras-dashboard .sots-screen")).toBeVisible();
        if (scene.n === 0) {
          await opening(gm, player);
          return;
        }

        played.shown += await present(gm, player);
        // the screen opens on the first beat with a clue to find; the run goes through them all
        const back = dash.locator("[data-action=beatBack]");
        const at = () => dash.locator("[data-pane=clues]").getAttribute("data-beat");
        while (scene.beats && (await at()) !== "0") {
          const from = Number(await at());
          await back.click();
          await expect.poll(at).toBe(String(from - 1));
        }
        for (let beat = 1; beat < scene.beats; beat++) {
          await dash.locator("[data-action=beatNext]").click();
          await expect.poll(at).toBe(String(beat));
        }
        const found = await investigate(gm, hero.id);
        expect(found, "every clue the book gives the scene is on the screen").toBe(scene.clues);
        played.clues += found;
        await drawer(player, "clues");
        if (found) await expect.poll(() => player.locator("#sots-extras-dashboard .sots-screen-leads li:not(.sots-dashboard-sub)").count()).toBeGreaterThanOrEqual(found);
        for (const [page, who] of /** @type {const} */ ([[gm, "gm"], [player, "player"]])) {
          await page.evaluate(() => /** @type {any} */ (globalThis).ui.notifications?.clear());
          await page.screenshot({ path: `${SHOTS}/scene-${scene.n}-${who}.png` });
        }
        if (scene.foes) {
          played.refresh += await fight(gm, player, hero.name, scene.n);
          played.fights++;
        }
      });
    }

    // the end: every scene visited, every clue the hero's, every foe's tokens the party's
    const end = await gm.evaluate((id) => {
      const g = /** @type {any} */ (game);
      const progress = /** @type {any} */ (Object.values(g.settings.get("sots-extras", "dashboard")).find((/** @type {any} */ x) => x?.visited));
      return { visited: [...progress.visited].sort(), clues: g.actors.get(id).items.filter((/** @type {any} */ x) => x.type === "sots-extras.clue").length };
    }, hero.id);
    expect(end).toEqual({ visited: scenes.map((s) => s.n), clues: played.clues });
    expect(played.fights).toBe(scenes.filter((s) => s.foes).length);
    expect(played.shown).toBeGreaterThan(0);
    expect(await party(gm)).toBe(played.refresh);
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
      await new Promise((r) => setTimeout(r, 600));
      for (const m of g.messages.filter((/** @type {any} */ x) => !before.messages.includes(x.id))) await m.delete();
      for (const [k, v] of Object.entries(before.kept)) await g.settings.set("sots-extras", k, v);
    }, /** @type {const} */ ([was, playerId]));
    await cleanup(gm);
  }
});
