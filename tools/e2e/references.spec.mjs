/**
 * The quick reference panels: on both seats their group in Foundry's scene
 * controls opens each as a window, which drags, closes from its header or the
 * control, shows the rules tables as they stand and follows an edit. With the
 * user's own Losing Face (SOTS_PDF_LF) the shots show its imported tables;
 * without it, made-up rows.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { cleanup, importBook, pdf } from "./lf.mjs";

const SCENE = "sots-extras references scene";
const SHOTS = "aia-tmp/shots/references";
const IDS = ["difficulty", "healthBands", "moraleBands", "corruption"];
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
  const panel = (/** @type {import("@playwright/test").Page} */ page, /** @type {string} */ id) => page.locator(`#sots-extras-reference-${id}`);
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
    await tool(gm, "difficulty").click();
    // with nothing imported the panel says where its rows come from
    await expect(panel(gm, "difficulty").locator(".sots-reference-body p")).toContainText("LF p.");
    await expect(panel(gm, "difficulty").locator("a.sots-page-link")).toHaveText(/^LF p\. \d+$/u);
    if (pdf) {
      await cleanup(gm);
      await importBook(gm);
    } else await set("rules", MADE_UP);
    await expect(panel(gm, "difficulty").locator("tbody tr").first()).toBeVisible();

    for (const page of [gm, player]) {
      await group(page);
      for (const id of IDS) {
        if (!(await panel(page, id).isVisible())) await tool(page, id).click();
        await expect(panel(page, id)).toBeVisible();
        await expect(tool(page, id)).toHaveAttribute("aria-pressed", "true");
      }
      await expect(panel(page, "healthBands").locator(".sots-reference-names th")).toHaveCount(4);
      await expect(panel(page, "corruption").locator(".sots-reference-body section")).toHaveCount(3);
      // its title is what drags it
      const head = panel(page, "healthBands").locator(".window-title");
      const from = await head.boundingBox();
      if (!from) throw new Error("no header");
      await page.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-reference-healthBands").bringToFront());
      await page.mouse.move(from.x + 10, from.y + 5);
      await page.mouse.down();
      // the header takes hold of the pointer on the first move over it; Foundry skips a move too soon after the last
      await page.mouse.move(from.x + 14, from.y + 8);
      let nudge = 0;
      await expect.poll(async () => {
        await page.mouse.move(from.x + 60, from.y - 45 - (nudge++ % 2));
        return Math.round(((await head.boundingBox())?.x ?? 0) - from.x);
      }).toBe(50);
      await page.mouse.up();
      // side by side for the shot
      await page.evaluate(() => {
        const at = /** @type {Record<string, [number, number]>} */ ({ difficulty: [130, 90], corruption: [130, 330], healthBands: [550, 90], moraleBands: [550, 400] });
        for (const [id, [left, top]] of Object.entries(at)) {
          /** @type {any} */ (foundry).applications.instances.get(`sots-extras-reference-${id}`).setPosition({ left, top });
        }
        /** @type {any} */ (globalThis).ui.notifications?.clear();
      });
      await page.mouse.move(5, 5);
      await page.screenshot({ path: `${SHOTS}/${page === gm ? "gm" : "player"}.png` });
      for (const id of IDS) await panel(page, id).screenshot({ path: `${SHOTS}/${id}.png` });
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
    for (const page of [gm, player]) await expect(panel(page, "difficulty").locator("tbody")).toHaveText("99Made up");

    // the GM's right click on its button puts the grid out and away again; a player's does nothing
    const grid = (/** @type {import("@playwright/test").Page} */ page) => panel(page, "difficulty").locator("[data-action=addRow]");
    await tool(gm, "difficulty").click({ button: "right" });
    await expect(grid(gm)).toBeVisible();
    await tool(gm, "difficulty").click({ button: "right" });
    await expect(grid(gm)).toHaveCount(0);
    await expect(tool(gm, "difficulty")).toHaveAttribute("data-tooltip", /Right-click to edit it\.$/u);
    await tool(player, "difficulty").click({ button: "right" });
    await expect(panel(player, "difficulty")).toBeVisible();
    await expect(grid(player)).toHaveCount(0);
    expect(await tool(player, "difficulty").getAttribute("data-tooltip") ?? "").not.toContain("Right-click");
    // closed, the right click opens it to be edited at once, and the click to be read
    await panel(gm, "difficulty").locator("[data-action=close]").click();
    await expect(panel(gm, "difficulty")).toHaveCount(0);
    await tool(gm, "difficulty").click({ button: "right" });
    await expect(grid(gm)).toBeVisible();
    await panel(gm, "difficulty").locator("[data-action=close]").click();
    await expect(panel(gm, "difficulty")).toHaveCount(0);
    await tool(gm, "difficulty").click();
    await expect(panel(gm, "difficulty")).toBeVisible();
    await expect(grid(gm)).toHaveCount(0);
    // the one with no table of its own leads to its values
    await tool(gm, "corruption").click({ button: "right" });
    await expect(gm.locator("#sots-extras-rules [name=externalLoss]")).toBeVisible();
    await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-rules").close());

    // closed from its header, its control lets go; a click on a pressed control closes its panel
    await panel(gm, "difficulty").locator("[data-action=close]").click();
    await expect(panel(gm, "difficulty")).toHaveCount(0);
    await expect(tool(gm, "difficulty")).toHaveAttribute("aria-pressed", "false");
    await tool(gm, "corruption").click();
    await expect(panel(gm, "corruption")).toHaveCount(0);
  } finally {
    for (const page of [gm, player]) {
      await page.evaluate(async (ids) => {
        for (const id of ids) await /** @type {any} */ (foundry).applications.instances.get(`sots-extras-reference-${id}`)?.close();
        if (/** @type {any} */ (globalThis).canvas.ready) await /** @type {any} */ (globalThis).ui.controls.activate({ control: "tokens" });
      }, IDS);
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
