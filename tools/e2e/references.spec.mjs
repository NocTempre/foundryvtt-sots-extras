/**
 * The quick references: on both seats each button of their group in Foundry's
 * scene controls opens a window with a tab for each table, which drags, closes
 * from its header or the button, opens on the tab last read, shows the rules
 * tables as they stand and follows an edit. With the
 * user's own Losing Face (SOTS_PDF_LF) the shots show its imported tables;
 * without it, made-up rows.
 */
import fs from "node:fs";
import { closeReferences, expect, openReference, quiet, test } from "./fixtures.mjs";
import { haveBook } from "./books.mjs";
import { cleanup, pdf } from "./lf.mjs";

const SCENE = "sots-extras references scene";
const SHOTS = "aia-tmp/shots/references";
const IDS = ["difficulty", "healthBands", "moraleBands", "corruption"];
const TESTS = "topic-tests-and-injury";
const SORCERY = "topic-sorcery";
const MINE = "topic-made-up-button";
const MADE_UP = {
  internalBase: 1, internalStep: 1, externalBase: 1, externalStep: 1, externalLoss: 1, corruptionBonus: 1, healthTest: 1, moraleTest: 1,
  tables: {
    difficulty: [{ n: 1, name: "One" }, { n: 2, name: "Two" }],
    healthBands: [{ name: "a" }, { name: "b", edge: 2, penalty: 1 }, { name: "c", edge: 4, penalty: 2 }, { name: "d", edge: 9 }],
    moraleBands: [{ name: "a" }, { name: "b", edge: 2, penalty: 1 }, { name: "c", edge: 4, penalty: 2 }, { name: "d", edge: 9 }],
  },
};

test("the quick references open as panels on both seats and follow the rules tables", { tag: ["@core.20.1", "@core.57.1", "@core.362.1", "@lf.8.1"] }, async ({ gm, player }) => {
  const was = await gm.evaluate(() => Object.fromEntries(["rules", "rulesBooks", "art", "themeArt", "dashboard"].map((k) => [k, /** @type {any} */ (game).settings.get("sots-extras", k)])));
  const scene = await gm.evaluate(() => /** @type {any} */ (game).scenes.active?.id ?? "");
  const set = (/** @type {string} */ key, /** @type {unknown} */ value) => gm.evaluate(([k, v]) => /** @type {any} */ (game).settings.set("sots-extras", k, v), /** @type {const} */ ([key, value]));
  const win = (/** @type {import("@playwright/test").Page} */ page, /** @type {string} */ id) => page.locator(`[id="sots-extras-reference-${id}"]`);
  const panel = (/** @type {import("@playwright/test").Page} */ page, /** @type {string} */ id) => page.locator(`[data-reference="${id}"]`);
  const tool = (/** @type {import("@playwright/test").Page} */ page, /** @type {string} */ id) => page.locator(`#scene-controls-tools [data-tool="${id}"]`);
  const group = async (/** @type {import("@playwright/test").Page} */ page) => {
    const button = page.locator('#scene-controls [data-control="sotsReferences"]');
    if ((await button.getAttribute("aria-pressed")) !== "true") await button.click();
  };
  fs.mkdirSync(SHOTS, { recursive: true });
  try {
    await set("rules", {});
    await set("rulesBooks", {});
    // Foundry's scene controls answer only with a scene on view
    await gm.evaluate(async (name) => {
      const s = await /** @type {any} */ (foundry).documents.Scene.create({ name, width: 1000, height: 800, tokenVision: false });
      await s.activate();
    }, SCENE);
    for (const page of [gm, player]) {
      await expect.poll(() => page.evaluate((name) => {
        const c = /** @type {any} */ (globalThis).canvas;
        return Boolean(c.ready && !c.loading && c.scene?.name === name);
      }, SCENE), { timeout: 30_000 }).toBe(true);
    }
    await group(gm);
    await expect(gm.locator("#scene-controls-tools [data-tool]:visible")).toHaveCount(6);
    // the walk stands apart from the tables
    await expect(gm.locator("#scene-controls-tools .sots-rail-gap [data-tool]")).toHaveAttribute("data-tool", "topic-making-a-hero");
    await tool(gm, TESTS).click();
    // with nothing imported the panel says where its rows come from
    await expect(panel(gm, "difficulty").locator(".sots-reference-body p")).toContainText("LF p.");
    await expect(panel(gm, "difficulty").locator("a.sots-page-link")).toHaveText(/^LF p\. \d+$/u);
    if (pdf) {
      await cleanup(gm);
      await haveBook(gm);
    } else await set("rules", MADE_UP);
    await expect(panel(gm, "difficulty").locator("tbody tr").first()).toBeVisible();

    for (const page of [gm, player]) {
      await group(page);
      await quiet();
      for (const id of [TESTS, SORCERY]) {
        if (!(await win(page, id).isVisible())) await tool(page, id).click();
        await expect(win(page, id)).toBeVisible();
        await expect(tool(page, id)).toHaveAttribute("aria-pressed", "true");
      }
      for (const id of IDS) {
        await openReference(page, id);
        await page.mouse.move(5, 5);
        await panel(page, id).screenshot({ path: `${SHOTS}/${id}.png` });
      }
      // Health and Morale are read on one page
      await openReference(page, "moraleBands");
      await expect(panel(page, "healthBands").locator(".sots-reference-names th")).toHaveCount(4);
      await expect(panel(page, "corruption").locator(".sots-reference-body section")).toHaveCount(3);
      // its title is what drags it
      const head = win(page, TESTS).locator(".window-title");
      await page.evaluate((id) => /** @type {any} */ (foundry).applications.instances.get(id).bringToFront(), `sots-extras-reference-${TESTS}`);
      const from = await head.boundingBox();
      if (!from) throw new Error("no header");
      await page.mouse.move(from.x + 10, from.y + 5);
      await page.mouse.down();
      // the header takes hold of the pointer on the first move over it; Foundry skips a move too soon after the last
      await page.mouse.move(from.x + 14, from.y + 8);
      let nudge = 0;
      await expect.poll(async () => {
        await page.mouse.move(from.x + 60, from.y + 45 + (nudge++ % 2));
        return Math.round(((await head.boundingBox())?.x ?? 0) - from.x);
      }).toBe(50);
      await page.mouse.up();
      // side by side for the shot
      await page.evaluate(([one, two]) => {
        const at = (/** @type {string} */ id) => /** @type {any} */ (foundry).applications.instances.get(`sots-extras-reference-${id}`);
        at(one).setPosition({ left: 130, top: 60 });
        at(two).setPosition({ left: 560, top: 60 });
        /** @type {any} */ (globalThis).ui.notifications?.clear();
      }, /** @type {const} */ ([TESTS, SORCERY]));
      await page.mouse.move(5, 5);
      await page.screenshot({ path: `${SHOTS}/${page === gm ? "gm" : "player"}.png` });
    }

    // a band's own words stand in for what the values say of it, and only there
    await gm.evaluate(async () => {
      const { setTable } = await import(new URL("/modules/sots-extras/scripts/rules/rules.mjs", location.href).href);
      const { getTable } = await import(new URL("/modules/sots-extras/scripts/rules/table-store.mjs", location.href).href);
      await setTable("healthBands", getTable("healthBands").map((/** @type {any} */ r, /** @type {number} */ i) => ({ ...r, does: i === 2 ? "Walks with a limp." : null })));
    });
    for (const page of [gm, player]) await expect(panel(page, "healthBands").locator("tbody td").nth(2).locator("li")).toHaveText(["Walks with a limp."]);
    await expect(panel(gm, "healthBands").locator("tbody td").nth(1).locator("li")).not.toHaveText(["Walks with a limp."]);
    fs.mkdirSync("test-results/phase2-small", { recursive: true });
    await panel(gm, "healthBands").screenshot({ path: "test-results/phase2-small/band-reference.png" });

    // an edit to the table shows in the open panel, on the player's seat too
    await gm.evaluate(async () => {
      const { setTable } = await import(new URL("/modules/sots-extras/scripts/rules/rules.mjs", location.href).href);
      await setTable("difficulty", [{ n: 99, name: "Made up" }]);
    });
    for (const page of [gm, player]) await expect((await openReference(page, "difficulty")).locator("tbody")).toHaveText("99Made up");

    // the GM's right click on its button puts the open page's table out to edit, and away again; a player's does nothing
    const sheet = (/** @type {import("@playwright/test").Page} */ page, /** @type {string} */ id) => page.locator(`#sots-extras-reference-${id} [name^="tables.${id}."]`).first();
    await tool(gm, TESTS).click({ button: "right" });
    await expect(sheet(gm, "difficulty")).toBeVisible();
    await tool(gm, TESTS).click({ button: "right" });
    await expect(sheet(gm, "difficulty")).toHaveCount(0);
    await expect(tool(gm, TESTS)).toHaveAttribute("data-tooltip", /Right-click to edit Difficulty\.$/u);
    await tool(player, TESTS).click({ button: "right" });
    await expect(panel(player, "difficulty")).toBeVisible();
    await expect(sheet(player, "difficulty")).toHaveCount(0);
    expect(await tool(player, TESTS).getAttribute("data-tooltip") ?? "").not.toContain("Right-click");
    // closed and opened again, it is on the page last read, and the right click edits both tables there
    await openReference(gm, "healthBands");
    await win(gm, TESTS).locator("[data-action=close]").click();
    await expect(win(gm, TESTS)).toHaveCount(0);
    await tool(gm, TESTS).click({ button: "right" });
    for (const id of ["healthBands", "moraleBands"]) await expect(sheet(gm, id)).toBeVisible();
    await tool(gm, TESTS).click({ button: "right" });
    for (const id of ["healthBands", "moraleBands"]) await expect(sheet(gm, id)).toHaveCount(0);
    await tool(gm, TESTS).click();
    await expect(panel(gm, "moraleBands")).toBeVisible();
    // the one with no table of its own leads to its values
    await openReference(gm, "corruption");
    await tool(gm, SORCERY).click({ button: "right" });
    await expect(gm.locator("#sots-extras-rules [name=externalLoss]")).toBeVisible();
    await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-rules").close());

    // which button a table stands under is the GM's to change, on every seat at once
    const place = (/** @type {boolean} */ moved) => gm.evaluate(async (/** @type {any} */ to) => {
      const { setTable } = await import(new URL("/modules/sots-extras/scripts/rules/rules.mjs", location.href).href);
      const { getTable } = await import(new URL("/modules/sots-extras/scripts/rules/table-store.mjs", location.href).href);
      await setTable("referenceTopics", [...getTable("referenceTopics").filter((/** @type {any} */ r) => r.shows !== "difficulty"), { topic: to ? "Made-up button" : "Tests and injury", icon: "star", page: "", shows: "difficulty" }]);
    }, moved);
    await place(true);
    for (const page of [gm, player]) await expect(tool(page, MINE)).toHaveClass(/fa-star/u);
    await tool(player, MINE).click();
    await expect(win(player, MINE).locator("[data-reference=difficulty]")).toBeVisible();
    await expect(win(player, TESTS).locator("[data-reference=difficulty]")).toHaveCount(0);
    // a button gone takes its window with it
    await place(false);
    await expect(win(player, MINE)).toHaveCount(0);
    await expect(tool(player, MINE)).toHaveCount(0);

    // closed from its header, its control lets go; a click on a pressed control closes its window
    await win(gm, TESTS).locator("[data-action=close]").click();
    await expect(win(gm, TESTS)).toHaveCount(0);
    await expect(tool(gm, TESTS)).toHaveAttribute("aria-pressed", "false");
    await tool(gm, SORCERY).click();
    await expect(win(gm, SORCERY)).toHaveCount(0);
  } finally {
    for (const page of [gm, player]) {
      await closeReferences(page);
      await page.evaluate(async () => {
        if (/** @type {any} */ (globalThis).canvas.ready) await /** @type {any} */ (globalThis).ui.controls.activate({ control: "tokens" });
      });
    }
    if (pdf) await cleanup(gm);
    await gm.evaluate(async ([name, before]) => {
      const g = /** @type {any} */ (game);
      if (before) await g.scenes.get(before)?.activate();
      for (const s of g.scenes.filter((/** @type {any} */ x) => x.name === name)) await s.delete();
    }, /** @type {const} */ ([SCENE, scene]));
    for (const [k, v] of Object.entries(was)) await set(k, v);
  }
});
