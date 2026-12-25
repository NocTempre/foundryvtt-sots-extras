/**
 * The scene screen at Foundry 14's smallest screen (1366 by 768; below it
 * Foundry itself logs an error), for the GM and
 * a player over an imported Losing Face (the user's own PDF, named by
 * SOTS_PDF_LF; skipped without it). It is the scene, over the whole canvas
 * under Foundry's own frame, with no bar and no way to close it; what
 * the GM finds and presents reaches the player; the player's seat never shows
 * a clue, a GM note or a hidden token. Shots of both seats go to
 * aia-tmp/shots/session. What it made is deleted after.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { unreadable } from "./layout.mjs";
import { begin, cleanup, drawer, importBook, moveTo, pdf, rail } from "./lf.mjs";
import { giveFirst } from "./fight-stage.mjs";
import { savedFight } from "./play.mjs";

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
    // the adventure opens on its title scene, which leads to Scene 1
    await begin(gm, player);
    // whatever drawer an earlier look left open, this one is on the clues
    await drawer(gm, "clues");
    // what Scene 1 reveals stands with the scene's notes
    await expect(dash.locator(".sots-screen-revelation")).not.toBeEmpty();

    // the screen is the whole window, and its content keeps clear of the scene controls, sidebar and hotbar
    expect(await dash.boundingBox()).toEqual({ x: 0, y: 0, width: 1366, height: 768 });
    await expect(gm.locator(".sots-screen-bar")).toHaveCount(0);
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

    // the GM picks the player's hero in the cast, reveals a clue the rail offers them, and presents a picture
    const face = dash.locator(`button[data-action="look"][data-hero="${hero.id}"]`).first();
    await face.click();
    await expect(face).toHaveAttribute("aria-pressed", "true");
    const id = await dash.locator(".sots-dashboard-section li[data-clue]:not(.is-dim):not(.is-gated):has([data-state=clue]:enabled)").first().getAttribute("data-clue");
    const offered = dash.locator(`.sots-dashboard-section li[data-clue="${id}"]`);
    await offered.locator("[data-action=clueRead]").click();
    const text = (await offered.locator(".sots-dashboard-text").textContent())?.trim() ?? "";
    await offered.locator("[data-action=clueRead]").click();
    await offered.locator("[data-state=clue]").click();
    await expect(offered).toHaveClass(/is-clue/u);
    // back to every clue: the one revealed carries the hero's name
    await face.click();
    const clue = dash.locator(`.sots-dashboard-section li[data-clue="${id}"]`);
    await dash.locator(`[data-action=beatTo][data-section="${await clue.evaluate((e) => e.closest("[data-section]")?.getAttribute("data-section"))}"]`).click();
    await expect(clue.locator(".sots-clue-sub")).toContainText(hero.name);
    await drawer(gm, "handouts");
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
      // the adventure the table runs, and its own progress, whatever else the world holds
      const journal = g.journal.get(g.settings.get("sots-extras", "stage").adventure);
      const progress = g.settings.get("sots-extras", "dashboard")[journal.getFlag("sots-extras", "import")?.id ?? journal.id] ?? { found: {} };
      const first = /** @type {any} */ (game).modules.get("sots-extras").api.scenesOf(journal).find((/** @type {any} */ x) => x.n === 1);
      const clues = first.sections.flatMap((/** @type {any} */ x) => x.clues);
      return [first.revelation, ...clues.filter((/** @type {any} */ c) => !(c.id in progress.found)).map((/** @type {any} */ c) => c.text), ...clues.filter((/** @type {any} */ c) => c.gm).map((/** @type {any} */ c) => c.gm)].filter((x) => x && x.length > 12);
    });
    expect(secrets.length).toBeGreaterThan(0);

    // the player's screen: the scene, the lead found, the picture; nothing of the GM's
    await open(player);
    const mine = player.locator("#sots-extras-dashboard");
    await expect(mine.locator(".sots-screen-leads")).toContainText(text.slice(0, 20));
    if (await present.count()) await expect(mine.locator(".sots-screen-presented img")).toBeVisible();
    await expect(mine.locator(".sots-screen-speaker")).toContainText(line.slice(0, 20));
    await expect(mine.locator(".sots-dashboard-clue")).toHaveCount(0);
    // the scene's name is the navigation's to show; the screen holds no title or number of its own
    await expect(mine.locator(".sots-screen-title, .sots-screen[data-n]")).toHaveCount(0);
    const seen = (await mine.textContent()) ?? "";
    expect(secrets.filter((/** @type {string} */ x) => seen.includes(x)), "a player sees nothing unfound or GM-only").toEqual([]);
    // a hidden token is not in the player's strip
    const hidden = await gm.evaluate(() => /** @type {any} */ (canvas).scene?.tokens.filter((/** @type {any} */ t) => t.hidden).map((/** @type {any} */ t) => t.name) ?? []);
    for (const name of hidden) await expect(mine.locator(".sots-screen-name", { hasText: name })).toHaveCount(0);

    // only the screen in the shots: other windows a seat has open are closed
    for (const page of [gm, player]) await page.evaluate(() => Promise.all([.../** @type {any} */ (foundry).applications.instances.values()].filter((app) => app.id !== "sots-extras-dashboard" && app.rendered && app.options.window?.frame !== false && app.window?.header).map((app) => app.close())));
    fs.mkdirSync(SHOTS, { recursive: true });
    await gm.evaluate(() => /** @type {any} */ (globalThis).ui.notifications?.clear());
    await player.evaluate(() => /** @type {any} */ (globalThis).ui.notifications?.clear());
    // at this smallest screen everything on the stage and in the drawer can be read, on both seats
    const rest = [".sots-screen-presented", ".sots-screen-speaker", ".sots-screen-beat", ".sots-screen-foot", ".sots-screen-drawer section"];
    expect(await unreadable(gm, rest), "what the GM cannot read at rest").toEqual([]);
    expect(await unreadable(player, rest), "what the player cannot read at rest").toEqual([]);
    await drawer(gm, "clues");
    await gm.screenshot({ path: `${SHOTS}/screen-gm.png` });
    await player.screenshot({ path: `${SHOTS}/screen-player.png` });
    // a scene with a background picture of its own has it behind the stage on both seats, and gives it up again
    const paint = (/** @type {string|null} */ src) => gm.evaluate((v) => /** @type {any} */ (canvas).level.update({ "background.src": v }), src);
    const backdrop = (/** @type {import("@playwright/test").Page} */ p) => p.locator("#sots-extras-dashboard").evaluate((el) => getComputedStyle(el).backgroundImage);
    await paint("ui/backgrounds/setup.webp");
    for (const p of [gm, player]) {
      await expect.poll(() => backdrop(p), { timeout: 15_000 }).toContain("setup.webp");
      await p.waitForFunction(() => /** @type {any} */ (canvas).ready);
      await p.evaluate(() => /** @type {any} */ (globalThis).ui.notifications?.clear());
      expect(await unreadable(p, [".sots-screen-speaker", ".sots-screen-presented"]), "what the stage covers over a painting").toEqual([]);
    }
    await gm.screenshot({ path: `${SHOTS}/painted-gm.png` });
    await player.screenshot({ path: `${SHOTS}/painted-player.png` });
    await paint(null);
    for (const p of [gm, player]) await expect.poll(() => backdrop(p), { timeout: 15_000 }).not.toContain("setup.webp");

    // the GM's Map switch is the table's: both middles draw the scenes by their links, inside the screen
    await rail(gm, "map");
    const all = await gm.evaluate(() => /** @type {any} */ (game).scenes.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "adventure")?.book === "lf").length);
    await expect(dash.locator(".sots-screen-graph [data-sots-scene]")).toHaveCount(all);
    await expect(dash.locator(".sots-screen-graph .is-current")).toHaveCount(1);
    await expect(dash.locator(".sots-screen-beats button.is-current")).toHaveCount(1);
    // a player's map holds only the scenes the table has been to
    await expect(mine.locator(".sots-screen-graph .is-current")).toHaveCount(1);
    expect(await mine.locator(".sots-screen-graph [data-sots-scene]").count()).toBeLessThan(all);
    await gm.screenshot({ path: `${SHOTS}/screen-map-gm.png` });
    await player.screenshot({ path: `${SHOTS}/screen-map-player.png` });
    // the map is a picture: a click on a box moves nothing. The table moves in Foundry's navigation, and the player's map gains the scene
    await dash.locator('.sots-screen-graph [data-sots-scene="2"]').click();
    await expect(dash.locator(".sots-screen-graph [role=button]")).toHaveCount(0);
    await expect(dash.locator(".sots-screen")).toHaveAttribute("data-n", "1");
    await moveTo(gm, 2);
    await expect(dash.locator(".sots-screen")).toHaveAttribute("data-n", "2");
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
    await expect(config.locator("li.sots-scene-spot")).toHaveCount(1);
    await expect(config.locator(".sots-scene-picture-boxes span")).toHaveCount(1);
    await gm.screenshot({ path: `${SHOTS}/picture-settings.png` });
    await config.locator("button[type=submit]").last().click();
    await expect(config).toHaveCount(0);
    // the Map draws the picture: the GM sees the spot, the player sees the picture and no spot until it is found
    await expect(dash.locator(".sots-screen-picture button.sots-screen-spot")).toHaveCount(1);
    await expect(mine.locator(".sots-screen-picture img")).toBeVisible();
    await expect(mine.locator(".sots-screen-spot")).toHaveCount(0);
    await dash.locator(".sots-screen-picture button.sots-screen-spot").click();
    // with no hero picked, the table found it
    await expect(mine.locator(".sots-screen-spot.is-found")).toHaveCount(1);
    await expect(dash.locator(".sots-screen-spot.is-found")).toHaveCount(1);
    for (const page of [gm, player]) await page.evaluate(() => /** @type {any} */ (globalThis).ui.notifications?.clear());
    await gm.screenshot({ path: `${SHOTS}/picture-gm.png` });
    await player.screenshot({ path: `${SHOTS}/picture-player.png` });
    // Scenes brings the scene graph back on this seat alone
    await dash.locator('[data-action=mapKind][data-kind="graph"]').click();
    await expect(dash.locator(".sots-screen-graph")).toBeVisible();
    await expect(mine.locator(".sots-screen-picture")).toHaveCount(1);
    await rail(gm, "stage");
    await expect(mine.locator(".sots-screen-graph, .sots-screen-picture")).toHaveCount(0);

    // a fight on Scene 2: its foe and the heroes, who has acted, and the GM gives the first turn
    await expect(dash.locator(".sots-screen")).toHaveAttribute("data-n", "2");
    // the import saved it, and Foundry's own tracker begins it: the screen has no such button
    await drawer(gm, "handouts");
    await dash.locator("[data-action=show]").first().click();
    await expect(mine.locator(".sots-screen-presented")).toBeVisible();
    await drawer(gm, "cast");
    await expect(dash.locator("[data-action=ready], [data-action=startFight], [data-action=endFight]")).toHaveCount(0);
    await gm.mouse.move(700, 4);
    await gm.screenshot({ path: `${SHOTS}/screen-gm-cast.png` });
    await savedFight(gm);
    await gm.evaluate(() => {
      const bar = /** @type {any} */ (globalThis).ui.sidebar;
      bar.changeTab("combat", "primary");
      bar.expand();
    });
    await gm.locator("#sidebar #combat").getByRole("button", { name: "Start Combat" }).click();
    await gm.evaluate(() => /** @type {any} */ (globalThis).ui.sidebar.collapse());
    // the fight takes the stage: the handout, the cast and the drawer step aside on both seats, and Handouts is marked
    for (const page of [gm, player]) {
      await expect(page.locator("#sots-extras-carousel.is-large")).toBeVisible();
      await expect(page.locator(".sots-screen-presented, .sots-screen-strip")).toHaveCount(0);
      await expect(page.locator("#sots-extras-dashboard .sots-screen-drawer")).toBeHidden();
      await expect(page.locator("#scene-controls .sots-rail-waiting")).toHaveCount(1);
    }
    // the carousel is the only home of who is in the fight
    const row = gm.locator("#sots-extras-carousel");
    // each stands there with a face, on a card of their own or on the range maps where the ranges have names
    // the heroes join a moment after the fight starts, and it is brought together once it says so
    await expect.poll(() => gm.evaluate(() => {
      const c = /** @type {any} */ (game).combat;
      return Boolean(c?.getFlag("sots-extras", "begun") && c.combatants.some((/** @type {any} */ x) => x.actor?.type === "pc"));
    })).toBe(true);
    const [foe, fighters] = await gm.evaluate(() => {
      const c = /** @type {any} */ (game).combat;
      return [c.combatants.find((/** @type {any} */ x) => x.actor?.type !== "pc").id, c.combatants.map((/** @type {any} */ x) => x.id)];
    });
    expect(fighters.length).toBeGreaterThanOrEqual(2);
    const portrait = (/** @type {string} */ id) => `[data-combatant-id="${id}"]:not(.is-card) .sots-carousel-face`;
    for (const id of fighters) await expect(row.locator(portrait(id)).first()).toBeVisible();
    await expect(row.locator(".sots-carousel-round")).toContainText("Round");
    await expect(dash.locator(".sots-fight-panel, .sots-fight-foes")).toHaveCount(0);
    // before anyone is up there is no card; the GM opens the foe's with a click on its portrait
    await expect(row.locator(".is-card")).toHaveCount(0);
    await row.locator(portrait(foe)).first().click();
    const card = row.locator(".is-card");
    await expect(card).toHaveClass(/is-foe/u);
    // its Thresholds, Armor and Grit stand in the sheet's own box
    await expect(card.locator(".sots-statbox output")).toHaveText(await gm.evaluate(() => {
      const { stats } = /** @type {any} */ (game).combat.combatants.find((/** @type {any} */ c) => c.actor?.type !== "pc").actor.system;
      return [stats.hitThreshold, stats.armor, stats.moraleThreshold, stats.grit].map((n) => String(n ?? 0));
    }));
    await card.screenshot({ path: "aia-tmp/shots/card-foe.png" });
    // the GM acts for the foe from its card: an attack rolls as its sheet rolls it, and a pip sets its Health
    const posted = () => gm.locator("#sidebar .chat-message").count();
    const was = await posted();
    await card.locator("[data-action=attack]").first().click({ button: "right" });
    const roll = gm.locator(".sots-roll-dialog");
    if (await roll.isVisible().catch(() => false)) await roll.locator("button[data-action=ok]").click();
    await expect.poll(posted).toBeGreaterThan(was);
    const foeHealth = () => gm.evaluate(() => /** @type {any} */ (game).combat.combatants.find((/** @type {any} */ c) => c.actor?.type !== "pc").actor.system.resources.health.value);
    await card.locator("[data-what=health] [data-action=track][data-n='2']").click();
    await expect.poll(foeHealth).toBe(2);
    // the turn passes in one place, its chat card; the GM gives the first one, to the player's hero
    const heroName = String(await player.evaluate(() => /** @type {any} */ (game).user.character?.name));
    const give1 = (/** @type {string} */ name) => gm.evaluate(async (who) => {
      const { giveTurn } = await import(new URL("/modules/sots-extras/scripts/rules/initiative.mjs", location.href).href);
      const c = /** @type {any} */ (game).combat;
      await giveTurn(c, c.turns.find((/** @type {any} */ x) => (who ? x.name === who : x.actor?.type !== "pc")).id);
    }, name);
    await gm.evaluate(() => {
      const bar = /** @type {any} */ (globalThis).ui.sidebar;
      bar.changeTab("chat", "primary");
      bar.expand();
    });
    await giveFirst(gm, heroName);
    await gm.evaluate(() => /** @type {any} */ (globalThis).ui.sidebar.collapse());
    await expect(row.locator(".is-now")).toHaveCount(1);
    // on their turn the player's card is their own: they aim at a foe in the row and attack; a foe's numbers stay the GM's
    const ours = player.locator("#sots-extras-carousel");
    const mycard = ours.locator(".is-card.is-now");
    await expect(mycard).toContainText(heroName);
    await expect(mycard.locator("[data-action=act]").first()).toBeVisible();
    await expect(ours.locator(".is-foe .sots-marks-box, .is-foe .sots-carousel-track")).toHaveCount(0);
    await ours.locator(portrait(foe)).first().click();
    await expect(ours.locator(`[data-combatant-id="${foe}"].is-targeted`).first()).toBeVisible();
    await expect(mycard.locator(".sots-carousel-aim")).toContainText("Health Threshold");
    await expect(player.locator("#chat .chat-message .sots-pass-card [data-sots-pass]:enabled").first()).toBeAttached();
    // at this smallest screen every part of the fight can be read on both seats, and the fight is inside Foundry's frame
    const fight = ["#sots-extras-carousel .sots-carousel-turn", "#sots-extras-carousel .sots-range-map", "#sots-extras-carousel .sots-carousel-round", ".sots-screen-beat"];
    const inside = (/** @type {import("@playwright/test").Page} */ page) => page.evaluate(() => {
      const r = (/** @type {string} */ q) => /** @type {DOMRect} */ (document.querySelector(q)?.getBoundingClientRect());
      const body = r("#sots-extras-carousel .sots-carousel-fight");
      return body.left >= r("#scene-controls").right && body.right <= r("#sidebar").left && body.bottom <= r("#hotbar").top;
    });
    for (const [page, who] of /** @type {const} */ ([[gm, "GM"], [player, "player"]])) {
      await page.evaluate(() => /** @type {any} */ (globalThis).ui.notifications?.clear());
      await page.mouse.move(700, 600);
      expect(await unreadable(page, fight), `what the ${who} cannot read in a fight`).toEqual([]);
      expect(await inside(page), `the ${who}'s fight is inside the frame`).toBe(true);
    }
    await player.screenshot({ path: `${SHOTS}/fight-player.png` });
    await give1("");
    await expect(row.locator(".is-card.is-now.is-foe")).toHaveCount(1);
    await gm.evaluate(() => /** @type {any} */ (globalThis).ui.notifications?.clear());
    expect(await unreadable(gm, fight), "what the GM cannot read on a foe's turn").toEqual([]);
    await gm.screenshot({ path: `${SHOTS}/fight-gm.png` });
    await drawer(gm, "clues");
    // the fight moves over once the drawer is open
    await expect.poll(() => unreadable(gm, [...fight, ".sots-screen-drawer section"]), "what the GM cannot read with the clues open").toEqual([]);
    await gm.screenshot({ path: `${SHOTS}/fight-gm-clues.png` });
    await drawer(player, "handouts");
    await rail(player, "handouts");
    // Canvas steps the stage aside for a battle map, the fight a small row over it; Stage brings it back
    await rail(gm, "canvas");
    await expect(dash).toHaveClass(/is-tucked/u);
    await expect(dash.locator(".sots-screen-stage")).toBeHidden();
    await expect(row).not.toHaveClass(/is-large/u);
    await gm.screenshot({ path: `${SHOTS}/fight-board.png` });
    await rail(gm, "stage");
    await expect(dash).not.toHaveClass(/is-tucked/u);
    await expect(row).toHaveClass(/is-large/u);
    // a wide window gives the same layout room
    for (const page of [gm, player]) await page.setViewportSize({ width: 1920, height: 1080 });
    await gm.waitForTimeout(400);
    expect(await unreadable(gm, fight), "what the GM cannot read at 1920").toEqual([]);
    const bottom = async (/** @type {string} */ q) => {
      const b = await gm.locator(q).boundingBox();
      return b ? { top: b.y, end: b.y + b.height } : { top: 0, end: 0 };
    };
    expect((await bottom("#sots-extras-dashboard .sots-screen-drawer")).end, "the drawer ends above the player list").toBeLessThanOrEqual((await bottom("#players")).top);
    await gm.screenshot({ path: `${SHOTS}/fight-gm-wide.png` });
    // the fight over, the stage is as it was
    await gm.evaluate(() => /** @type {any} */ (game).combat.delete());
    for (const page of [gm, player]) await expect(page.locator(".sots-screen-presented")).toBeVisible();
    await expect(row).toBeHidden();
    await gm.screenshot({ path: `${SHOTS}/screen-gm-wide.png` });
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
