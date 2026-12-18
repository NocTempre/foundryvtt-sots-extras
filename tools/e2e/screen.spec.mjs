/**
 * The scene screen at Foundry 14's smallest screen (1366 by 768; below it
 * Foundry itself logs an error), for the GM and
 * a player over an imported Losing Face (the user's own PDF, named by
 * SOTS_PDF_LF; skipped without it). It docks inside Foundry's controls; what
 * the GM finds and presents reaches the player; the player's seat never shows
 * a clue, a GM note or a hidden token. Shots of both seats go to
 * aia-tmp/shots/session. What it made is deleted after.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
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
    return { dashboard: g.settings.get("sots-extras", "dashboard"), character: g.users.get(id).character?.id ?? null };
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
    await expect(dash.locator("select[name=scene]")).toHaveValue("1");

    // docked: inside the window, clear of the tool bar, the sidebar and the hotbar
    const box = await dash.boundingBox();
    const chrome = await gm.evaluate(() => {
      const r = (/** @type {string} */ s) => document.querySelector(s)?.getBoundingClientRect().toJSON();
      return { tools: r("#scene-controls"), side: r("#sidebar"), hot: r("#hotbar") };
    });
    expect(box).toBeTruthy();
    if (box) {
      expect(box.x).toBeGreaterThanOrEqual(chrome.tools.right);
      expect(box.x + box.width).toBeLessThanOrEqual(chrome.side.left);
      expect(box.y + box.height).toBeLessThanOrEqual(chrome.hot.top);
    }

    // the GM finds a clue the player's hero can, and presents a picture
    const id = await dash.locator(".sots-dashboard-clue").filter({ has: gm.locator("select[name=by] option", { hasText: hero.name }) }).first().getAttribute("data-clue");
    const clue = dash.locator(`[data-clue="${id}"]`);
    await dash.locator(`[data-action=tab][data-section="${await clue.evaluate((e) => e.closest("[data-section]")?.getAttribute("data-section"))}"]`).click();
    const text = (await clue.locator(".sots-dashboard-text").textContent())?.trim() ?? "";
    await clue.locator("select[name=by]").selectOption({ label: hero.name });
    await clue.locator("[data-action=found]").click();
    await expect(clue.locator(".sots-dashboard-found")).toContainText(hero.name);
    // with room for both rails every pane is open; narrower, Up next is a tab
    const tab = dash.locator("[data-action=fold][data-pane=next]");
    if (await tab.isVisible()) await tab.click();
    const present = dash.locator("[data-action=show]").first();
    if (await present.count()) {
      await present.click();
      await expect(dash.locator(".sots-screen-presented img")).toBeVisible();
    }
    // what the player must never see: the clues still unfound and the book's GM notes
    const secrets = await gm.evaluate(() => {
      const g = /** @type {any} */ (game);
      const journal = g.journal.find((/** @type {any} */ j) => j.getFlag("sots-extras", "scenes"));
      const progress = Object.values(g.settings.get("sots-extras", "dashboard"))[0] ?? { found: {} };
      const clues = journal.getFlag("sots-extras", "scenes")[0].sections.flatMap((/** @type {any} */ x) => x.clues);
      return [...clues.filter((/** @type {any} */ c) => !(c.id in progress.found)).map((/** @type {any} */ c) => c.text), ...clues.filter((/** @type {any} */ c) => c.gm).map((/** @type {any} */ c) => c.gm)].filter((x) => x && x.length > 12);
    });
    expect(secrets.length).toBeGreaterThan(0);

    // the player's screen: the scene, the lead found, the picture; nothing of the GM's
    await open(player);
    const mine = player.locator("#sots-extras-dashboard");
    await expect(mine.locator(".sots-screen-title")).not.toBeEmpty();
    await expect(mine.locator(".sots-screen-leads")).toContainText(text.slice(0, 20));
    if (await present.count()) await expect(mine.locator(".sots-screen-presented img")).toBeVisible();
    await expect(mine.locator(".sots-dashboard-clue")).toHaveCount(0);
    await expect(mine.locator("select[name=scene]")).toHaveCount(0);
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

    // the GM's Map switch is the table's: the player's middle gives way to the map
    await dash.locator("[data-action=mode][data-mode=map]").click();
    await expect(mine).toHaveClass(/is-map/);
    await dash.locator("[data-action=mode][data-mode=stage]").click();
    await expect(mine).not.toHaveClass(/is-map/);
  } finally {
    await player.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-dashboard")?.close());
    await gm.evaluate(async ({ was, id }) => {
      const g = /** @type {any} */ (game);
      /** @type {any} */ (foundry).applications.instances.get("sots-extras-dashboard")?.close();
      await g.settings.set("sots-extras", "dashboard", was.dashboard);
      await g.users.get(id).update({ character: was.character });
    }, { was: before, id: playerId });
    await cleanup(gm);
    if (sizes[0]) await gm.setViewportSize(sizes[0]);
    if (sizes[1]) await player.setViewportSize(sizes[1]);
  }
});
