/**
 * The scene screen at Foundry 14's smallest screen (1366 by 768; below it
 * Foundry itself logs an error), for the GM and
 * a player over an imported Losing Face (the user's own PDF, named by
 * SOTS_PDF_LF; skipped without it). It is the scene, in the canvas's place
 * under Foundry's own frame, with no way to close it; what
 * the GM finds and presents reaches the player; the player's seat never shows
 * a clue, a GM note or a hidden token. Shots of both seats go to
 * aia-tmp/shots/session. What it made is deleted after.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { unreadable } from "./layout.mjs";
import { cleanup, importBook, pdf } from "./lf.mjs";

const SHOTS = "aia-tmp/shots/session";

/** @param {import("@playwright/test").Page} page */
const open = (page) => page.evaluate(async () => {
  const { openScreen } = await import(new URL("/modules/sots-extras/scripts/dashboard/dashboard.mjs", location.href).href);
  await openScreen();
});

test("the scene screen docks at the smallest screen and gives the player only what the GM put in front of them", async ({ gm, player }) => {
  test.skip(!pdf, "SOTS_PDF_LF names the user's own Losing Face PDF");
  test.setTimeout(300_000);
  const sizes = [gm.viewportSize(), player.viewportSize()];
  const playerId = await player.evaluate(() => /** @type {any} */ (game).user.id);
  const before = await gm.evaluate((id) => {
    const g = /** @type {any} */ (game);
    return { dashboard: g.settings.get("sots-extras", "dashboard"), character: g.users.get(id).character?.id ?? null, combats: g.combats.map((/** @type {any} */ c) => c.id) };
  }, playerId);
  await cleanup(gm);
  try {
    await importBook(gm);
    await gm.setViewportSize({ width: 1366, height: 768 });
    await player.setViewportSize({ width: 1366, height: 768 });
    // the player takes a pregen
    const hero = await gm.evaluate(async (id) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "dashboard", {});
      const pc = g.actors.find((/** @type {any} */ a) => a.type === "pc" && a.getFlag("sots-extras", "import")?.book === "lf");
      await pc.update({ [`ownership.${id}`]: 3 });
      await g.users.get(id).update({ character: pc.id });
      return { id: pc.id, name: pc.name };
    }, playerId);
    await open(gm);
    const dash = gm.locator("#sots-extras-dashboard");
    await expect(dash.locator(".sots-screen-title")).toHaveAttribute("data-n", "1");
    // what Scene 1 reveals is pinned under the stage, for the GM
    await expect(dash.locator(".sots-screen-revelation")).not.toBeEmpty();

    // the play view: Foundry's frame stays over it, and its content keeps clear of the scene controls, sidebar and hotbar
    const box = await dash.locator(".sots-screen").boundingBox();
    const chrome = await gm.evaluate(() => {
      const r = (/** @type {string} */ s) => document.querySelector(s)?.getBoundingClientRect().toJSON();
      return { controls: r("#scene-controls"), side: r("#sidebar"), hot: r("#hotbar") };
    });
    expect(box).toBeTruthy();
    if (box) {
      expect(box.x).toBeGreaterThanOrEqual(chrome.controls.right);
      expect(box.x + box.width).toBeLessThanOrEqual(chrome.side.left);
      expect(box.y + box.height).toBeLessThanOrEqual(chrome.hot.top);
    }
    await expect(gm.locator("#scene-controls")).toBeVisible();
    await expect(gm.locator("#scene-navigation")).toBeVisible();
    await expect(dash.locator(".sots-screen-close")).toHaveCount(0);

    // the GM picks the player's hero in the cast, reveals a clue the rail offers them, and presents a picture
    const face = dash.locator(`button[data-action="look"][data-hero="${hero.id}"]`).first();
    await face.click();
    const offered = dash.locator(".sots-dashboard-looking li[data-clue]").first();
    const id = await offered.getAttribute("data-clue");
    const text = (await offered.locator(".sots-dashboard-text").textContent())?.trim() ?? "";
    await offered.locator("button[data-action=found]").click();
    await expect(dash.locator(`.sots-dashboard-looking li[data-clue="${id}"]`)).toHaveCount(0);
    // back to every clue: the one revealed carries the hero's name
    await face.click();
    const clue = dash.locator(`.sots-dashboard-section li[data-clue="${id}"]`);
    await dash.locator(`[data-action=tab][data-section="${await clue.evaluate((e) => e.closest("[data-section]")?.getAttribute("data-section"))}"]`).click();
    await expect(clue.locator(".sots-dashboard-found")).toContainText(hero.name);
    // with room for both rails every pane is open; narrower, Up next is a tab
    const tab = dash.locator("[data-action=fold][data-pane=next]");
    if (await tab.isVisible()) await tab.click();
    const present = dash.locator("[data-action=show]").first();
    if (await present.count()) {
      await present.click();
      await expect(dash.locator(".sots-screen-presented img")).toBeVisible();
    }
    // the people the book puts in Scene 1 are in the cast, ready to drag onto the map
    await expect(dash.locator(".sots-screen-tile[draggable=true]")).toHaveCount(await dash.locator(".sots-screen-strip .sots-screen-tile[data-actor]").count());
    expect(await dash.locator(".sots-screen-tile[draggable=true]").count()).toBeGreaterThanOrEqual(4);
    // the line the book has read aloud goes up with who says it
    await dash.locator("[data-action=say]").first().click();
    const line = (await dash.locator(".sots-screen-speaker textarea[name=line]").inputValue()).trim();
    expect(line.length).toBeGreaterThan(20);
    // what the player must never see: the clues still unfound and the book's GM notes
    const secrets = await gm.evaluate(() => {
      const g = /** @type {any} */ (game);
      const journal = g.journal.find((/** @type {any} */ j) => j.getFlag("sots-extras", "adventure"));
      const progress = Object.values(g.settings.get("sots-extras", "dashboard"))[0] ?? { found: {} };
      const first = /** @type {any} */ (game).modules.get("sots-extras").api.scenesOf(journal)[0];
      const clues = first.sections.flatMap((/** @type {any} */ x) => x.clues);
      return [first.revelation, ...clues.filter((/** @type {any} */ c) => !(c.id in progress.found)).map((/** @type {any} */ c) => c.text), ...clues.filter((/** @type {any} */ c) => c.gm).map((/** @type {any} */ c) => c.gm)].filter((x) => x && x.length > 12);
    });
    expect(secrets.length).toBeGreaterThan(0);

    // the player's screen: the scene, the lead found, the picture; nothing of the GM's
    await open(player);
    const mine = player.locator("#sots-extras-dashboard");
    await expect(mine.locator(".sots-screen-title")).not.toBeEmpty();
    await expect(mine.locator(".sots-screen-leads")).toContainText(text.slice(0, 20));
    if (await present.count()) await expect(mine.locator(".sots-screen-presented img")).toBeVisible();
    await expect(mine.locator(".sots-screen-speaker")).toContainText(line.slice(0, 20));
    await expect(mine.locator(".sots-dashboard-clue")).toHaveCount(0);
    await expect(mine.locator(".sots-screen-title[data-n]")).toHaveCount(0);
    const seen = (await mine.textContent()) ?? "";
    for (const secret of secrets) expect(seen.includes(secret), "a player sees nothing unfound or GM-only").toBe(false);
    // a hidden token is not in the player's strip
    const hidden = await gm.evaluate(() => /** @type {any} */ (canvas).scene?.tokens.filter((/** @type {any} */ t) => t.hidden).map((/** @type {any} */ t) => t.name) ?? []);
    for (const name of hidden) await expect(mine.locator(".sots-screen-name", { hasText: name })).toHaveCount(0);

    // only the screen in the shots: other windows a seat has open are closed
    for (const page of [gm, player]) await page.evaluate(() => { for (const app of /** @type {any} */ (foundry).applications.instances.values()) if (app.id !== "sots-extras-dashboard" && app.rendered && app.options.window?.frame !== false && app.window?.header) app.close(); });
    fs.mkdirSync(SHOTS, { recursive: true });
    await gm.evaluate(() => /** @type {any} */ (globalThis).ui.notifications?.clear());
    await player.evaluate(() => /** @type {any} */ (globalThis).ui.notifications?.clear());
    await gm.screenshot({ path: `${SHOTS}/screen-gm.png` });
    await player.screenshot({ path: `${SHOTS}/screen-player.png` });

    // the GM's Map switch is the table's: both middles draw the scenes by their links, inside the screen
    await dash.locator("[data-action=mode][data-mode=map]").click();
    const all = await gm.evaluate(() => /** @type {any} */ (game).scenes.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "adventure")?.book === "lf").length);
    await expect(dash.locator(".sots-screen-graph [data-sots-scene]")).toHaveCount(all);
    await expect(dash.locator(".sots-screen-graph .is-current")).toHaveCount(1);
    await expect(dash.locator(".sots-screen-beats li.is-current")).toHaveCount(1);
    // a player's map holds only the scenes the table has been to
    await expect(mine.locator(".sots-screen-graph .is-current")).toHaveCount(1);
    expect(await mine.locator(".sots-screen-graph [data-sots-scene]").count()).toBeLessThan(all);
    await gm.screenshot({ path: `${SHOTS}/screen-map-gm.png` });
    await player.screenshot({ path: `${SHOTS}/screen-map-player.png` });
    // a scene's box opens that scene in the screen, and the player's map gains it
    await dash.locator('.sots-screen-graph [data-sots-scene="2"]').click();
    await expect(dash.locator(".sots-screen-title")).toHaveAttribute("data-n", "2");
    await expect(mine.locator('.sots-screen-graph [data-sots-scene="2"]')).toHaveCount(1);
    // the scene's settings take a picture, and a drag across it boxes a clue spot
    await gm.evaluate(() => /** @type {any} */ (game).scenes.find((/** @type {any} */ x) => x.getFlag("sots-extras", "adventure")?.book === "lf" && x.getFlag("sots-extras", "adventure")?.n === 2)?.sheet.render(true));
    const config = gm.locator(".application:has(.sots-scene-picture)");
    await config.locator('input[name="flags.sots-extras.picture.src"]').fill("icons/svg/mystery-man.svg");
    await config.locator('input[name="flags.sots-extras.picture.src"]').dispatchEvent("change");
    const preview = config.locator(".sots-scene-picture-preview");
    await expect(preview).toBeVisible();
    await preview.scrollIntoViewIfNeeded();
    const pbox = await preview.boundingBox();
    if (!pbox) throw new Error("no preview");
    await gm.mouse.move(pbox.x + pbox.width * 0.2, pbox.y + pbox.height * 0.2);
    await gm.mouse.down();
    await gm.mouse.move(pbox.x + pbox.width * 0.5, pbox.y + pbox.height * 0.6);
    await gm.mouse.up();
    await expect(config.locator(".sots-scene-spot")).toHaveCount(1);
    await expect(config.locator(".sots-scene-picture-boxes span")).toHaveCount(1);
    await gm.screenshot({ path: `${SHOTS}/picture-settings.png` });
    await config.locator("button[type=submit]").last().click();
    await expect(config).toHaveCount(0);
    // the Map draws the picture: the GM sees the spot, the player sees the picture and no spot until it is found
    await expect(dash.locator(".sots-screen-picture button.sots-screen-spot")).toHaveCount(1);
    await expect(mine.locator(".sots-screen-picture img")).toBeVisible();
    await expect(mine.locator(".sots-screen-spot")).toHaveCount(0);
    await dash.locator(".sots-screen-picture button.sots-screen-spot").click();
    // with no hero picked, the GM says who found it
    const give = gm.locator(".sots-give");
    await give.locator("input[type=checkbox]:not(:disabled)").first().check();
    await give.locator("button[data-action=ok]").click();
    await expect(mine.locator(".sots-screen-spot.is-found")).toHaveCount(1);
    await expect(dash.locator(".sots-screen-spot.is-found")).toHaveCount(1);
    for (const page of [gm, player]) await page.evaluate(() => /** @type {any} */ (globalThis).ui.notifications?.clear());
    await gm.screenshot({ path: `${SHOTS}/picture-gm.png` });
    await player.screenshot({ path: `${SHOTS}/picture-player.png` });
    // Scenes brings the scene graph back on this seat alone
    await dash.locator('[data-action=mapKind][data-kind="graph"]').click();
    await expect(dash.locator(".sots-screen-graph")).toBeVisible();
    await expect(mine.locator(".sots-screen-picture")).toHaveCount(1);
    await dash.locator("[data-action=mode][data-mode=stage]").click();
    await expect(mine.locator(".sots-screen-graph")).toHaveCount(0);

    // a fight on Scene 2: its foe and the heroes, who has acted, and the GM gives the first turn
    await expect(dash.locator(".sots-screen-title")).toHaveAttribute("data-n", "2");
    // SotS has no tactical map: the fight lays over the scene, whose stage stays
    await dash.locator("[data-action=startFight]").click();
    await expect(dash.locator(".sots-fight-panel")).toBeVisible();
    await expect(dash.locator(".sots-screen-stage .sots-screen-strip")).toBeVisible();
    await expect(dash.locator("[data-action=mode][data-mode=stage]")).toHaveClass(/is-on/);
    // who is in the fight runs across the top in the carousel, each with Health and Morale for the GM
    const cards = gm.locator("#sots-extras-carousel .sots-carousel-turn");
    await expect.poll(() => cards.count()).toBeGreaterThanOrEqual(2);
    await expect(gm.locator("#sots-extras-carousel .sots-carousel-round")).toContainText("Round");
    await expect(dash.locator(".sots-fight-foes li").first()).toContainText("Threshold");
    // the GM acts for a foe from its row: an attack rolls as its sheet rolls it, and a circle sets its Health
    const foeRow = dash.locator(".sots-fight-foes li").first();
    const posted = () => gm.locator("#sidebar .chat-message").count();
    const was = await posted();
    await foeRow.locator("[data-action=foeAct]").first().click();
    const roll = gm.locator(".sots-roll-dialog");
    if (await roll.isVisible().catch(() => false)) await roll.locator("button[data-action=ok]").click();
    await expect.poll(posted).toBeGreaterThan(was);
    const foeHealth = () => gm.evaluate(() => /** @type {any} */ (game).combat.combatants.find((/** @type {any} */ c) => c.actor?.type !== "pc").actor.system.resources.health.value);
    await dash.locator(".sots-fight-foes").screenshot({ path: `${SHOTS}/fight-rail-foes.png` });
    // (a track too long for circles steps by one instead)
    const health = await foeHealth();
    const circle = foeRow.locator("[data-action=foePip][data-track=health][data-n='2']");
    if (await circle.count()) await circle.click();
    else await foeRow.locator("[data-action=foePip][data-track=health][data-step='-1']").click();
    await expect.poll(foeHealth).toBe((await circle.count()) ? 2 : health - 1);
    await expect(cards.locator(".sots-carousel-dots.is-morale i").first()).toBeVisible();
    // the screen starts under the carousel
    const under = await gm.evaluate(() => [document.querySelector("#sots-extras-carousel .sots-carousel-row")?.getBoundingClientRect().bottom ?? 0, document.querySelector(".sots-screen")?.getBoundingClientRect().top ?? 0]);
    expect(under[1]).toBeGreaterThanOrEqual(under[0]);
    // the turn passes in one place, its chat card: the fight opens with the GM's, who gives the first turn to the player's hero
    const heroName = String(await player.evaluate(() => /** @type {any} */ (game).user.character?.name));
    await expect(dash.locator("[data-action=pass]")).toHaveCount(0);
    const wasOpen = await gm.evaluate(() => { const bar = /** @type {any} */ (globalThis).ui.sidebar; const open = bar.expanded; bar.changeTab("chat", "primary"); bar.expand(); return open; });
    await gm.locator("#sidebar #chat .chat-message .sots-pass-card [data-sots-pass]", { hasText: heroName }).last().click();
    if (!wasOpen) await gm.evaluate(() => /** @type {any} */ (globalThis).ui.sidebar.collapse());
    await expect(gm.locator("#sots-extras-carousel .is-now")).toHaveCount(1);
    // the player follows into the fight, sees who is up and no foe's numbers
    await expect(player.locator("#sots-extras-carousel .sots-carousel-turn").first()).toBeVisible();
    await expect(mine.locator(".sots-fight-foes")).toHaveCount(0);
    await expect(player.locator("#sots-extras-carousel .is-now")).toHaveCount(1);
    // on their turn the player attacks from the left rail, at a target they click, then passes
    const turn = mine.locator(".sots-fight-turn");
    await expect(turn.locator("[data-action=attackWith]").first()).toBeVisible();
    await player.locator("#sots-extras-carousel .is-foe .sots-carousel-face").first().click();
    await expect(turn.locator(".sots-fight-chip.is-target")).toHaveCount(1);
    await expect(turn).toContainText("Health Threshold");
    await expect(turn.locator("[data-action=pass]")).toHaveCount(0);
    await expect(player.locator("#chat .chat-message .sots-pass-card [data-sots-pass]:enabled").first()).toBeAttached();
    for (const page of [gm, player]) await page.evaluate(() => /** @type {any} */ (globalThis).ui.notifications?.clear());
    // at this smallest screen every panel of the fight can be read on both seats: nothing cut short or drawn over
    const panels = [".sots-screen-presented", ".sots-screen-speaker", ".sots-screen-beat", ".sots-fight-panel", ".sots-screen-rail h4"];
    expect(await unreadable(gm, panels), "what the GM cannot read").toEqual([]);
    expect(await unreadable(player, panels), "what the player cannot read").toEqual([]);
    // the screen takes the canvas's width: from the scene controls to the sidebar, its chat pop-ups kept clear
    for (const page of [gm, player]) {
      const gap = await page.evaluate(() => (document.querySelector("#sots-extras-dashboard")?.getBoundingClientRect().left ?? 0) - (document.querySelector("#scene-controls")?.getBoundingClientRect().right ?? 0));
      expect(gap).toBeLessThan(24);
    }
    await gm.screenshot({ path: `${SHOTS}/fight-gm.png` });
    await player.screenshot({ path: `${SHOTS}/fight-player.png` });
    // Canvas steps the screen aside to its header bar for the battle map; the token tools' Scene screen toggle brings it back
    await dash.locator("[data-action=board]").click();
    await expect(dash).toHaveClass(/is-tucked/);
    await expect(dash.locator(".sots-fight-panel")).toBeHidden();
    await gm.screenshot({ path: `${SHOTS}/fight-board.png` });
    await gm.locator('#scene-controls [data-tool="sotsScreen"]').click();
    await expect(dash).not.toHaveClass(/is-tucked/);
    // End fight asks as the tracker's End does; the scene under it stays
    await dash.locator("[data-action=endFight]").click();
    await gm.locator(".application.dialog [data-action=yes]").click();
    await expect(dash.locator(".sots-fight-panel")).toHaveCount(0);
    await expect(dash.locator("[data-action=startFight]")).toBeVisible();
  } finally {
    await gm.evaluate(async ({ was, id }) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "dashboard", was.dashboard);
      await g.users.get(id).update({ character: was.character });
      for (const c of g.combats.filter((/** @type {any} */ x) => !was.combats.includes(x.id))) await c.delete();
    }, { was: before, id: playerId });
    await cleanup(gm);
    if (sizes[0]) await gm.setViewportSize(sizes[0]);
    if (sizes[1]) await player.setViewportSize(sizes[1]);
  }
});
