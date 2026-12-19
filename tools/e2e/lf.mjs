/**
 * Losing Face for the specs: the register, the user's own PDF (named by
 * SOTS_PDF_LF), an import through the importer window, and a cleanup that
 * deletes what an import made.
 */
import fs from "node:fs";
import { expect } from "./fixtures.mjs";

export const register = /** @type {{entries: Record<string, {kind: string, page: number}>}} */ (JSON.parse(fs.readFileSync("register/lf.json", "utf8")));

export const pdf = process.env.SOTS_PDF_LF;

/** @param {import("@playwright/test").Page} gm */
export const cleanup = (gm) =>
  gm.evaluate(async () => {
    const g = /** @type {any} */ (game);
    // tokens the dashboard placed for the book's foes go with them
    const lf = new Set(g.actors.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "import")?.book === "lf").map((/** @type {any} */ x) => x.id));
    for (const scene of g.scenes) {
      const ids = scene.tokens.filter((/** @type {any} */ t) => lf.has(t.actorId)).map((/** @type {any} */ t) => t.id);
      if (ids.length) await scene.deleteEmbeddedDocuments("Token", ids);
    }
    for (const a of g.actors.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "import")?.book === "lf")) await a.delete();
    // the adventure's Scenes and Clue items
    for (const s of g.scenes.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "adventure")?.book === "lf")) await s.delete();
    for (const i of g.items.filter((/** @type {any} */ x) => x.type === "sots-extras.clue" && x.system.book === "lf")) await i.delete();
    // the book's foe special definitions
    for (const i of g.items.filter((/** @type {any} */ x) => x.type === "sots-extras.ability" && x.folder?.getFlag("sots-extras", "book") === "lf")) await i.delete();
    for (const f of g.folders.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "book") === "lf")) await f.delete();
    await g.packs.get("world.sots-lf-allegiances")?.deleteCompendium();
    for (const j of g.journal.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "import")?.book === "lf")) await j.delete();
    for (const f of g.folders.filter((/** @type {any} */ x) => x.type === "JournalEntry" && x.getFlag("sots-extras", "book") === "lf")) await f.delete();
    // the table's Leads journals and the stage go with the adventure
    for (const j of g.journal.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "leads"))) await j.delete();
    await g.settings.set("sots-extras", "stage", {});
    const books = { ...g.settings.get("sots-extras", "rulesBooks") };
    delete books.lf;
    await g.settings.set("sots-extras", "rulesBooks", books);
    await g.settings.set("sots-extras", "library", g.settings.get("sots-extras", "library").filter((/** @type {any} */ e) => e.book !== "lf"));
  });

/** @param {import("@playwright/test").Page} gm */
export async function importBook(gm) {
  await gm.evaluate(async () => {
    const { ImporterApp } = await import(new URL("/modules/sots-extras/scripts/importer/importer.mjs", location.href).href);
    await new ImporterApp().render({ force: true });
  });
  const app = gm.locator("#sots-extras-importer");
  // the shelf, then the book's steps: choose the PDF, check the edition, review, write
  await app.locator("[data-action=begin][data-book=lf]").click();
  await app.locator("input[type=file]").setInputFiles(String(pdf));
  await expect(app.locator(".sots-importer-status")).toHaveText("This is Losing Face.");
  await app.locator("[data-action=review]").click();
  await expect(app.locator(".sots-importer-item").first()).toBeVisible({ timeout: 120_000 });
  // the specs keep everything, low matches too
  for (const low of await app.locator(".sots-importer-item.is-low .sots-importer-check:not(.is-kept)").all()) await low.click();
  await expect(app.locator(".sots-importer-item.is-low .sots-importer-check:not(.is-kept)")).toHaveCount(0);
  await app.locator("[data-action=import]").click();
  await expect(app.locator(".sots-importer-status")).toHaveText(/^Imported \d+\.$/, { timeout: 120_000 });
  await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-importer")?.close());
}


/**
 * Opens the running adventure's scene `n` from Foundry's own scene navigation,
 * as a GM does to prepare it on the scene screen.
 * @param {import("@playwright/test").Page} gm
 * @param {number} n
 */
export async function navTo(gm, n) {
  const id = await gm.evaluate((k) => /** @type {any} */ (game).scenes.find((/** @type {any} */ s) => s.navigation && Number(s.getFlag("sots-extras", "adventure")?.n) === k)?.id ?? "", n);
  const item = gm.locator(`#scene-navigation .scene[data-scene-id="${id}"]`);
  // the navigation shows the other scenes once expanded, as a click on its toggle does
  if (!(await item.isVisible())) await gm.locator("#scene-navigation [data-action=toggleExpand]").click();
  await item.click();
}

/**
 * From the title scene, which an adventure opens on, along its lead to the
 * book's first scene; done once every seat given has drawn it.
 * @param {import("@playwright/test").Page} gm
 * @param {...import("@playwright/test").Page} others
 */
export async function begin(gm, ...others) {
  const screen = gm.locator("#sots-extras-dashboard .sots-screen");
  await expect(screen).toHaveAttribute("data-n", "0");
  await drawer(gm, "clues");
  await gm.locator('#sots-extras-dashboard [data-action=go][data-scene="1"]').click();
  await expect(screen).toHaveAttribute("data-n", "1");
  for (const page of [gm, ...others]) await page.waitForFunction(() => { const c = /** @type {any} */ (globalThis).canvas; return c?.ready && !c.loading && Number(c.scene?.getFlag("sots-extras", "adventure")?.n) === 1; }, null, { timeout: 30_000 });
}

/**
 * Clicks one of the scene screen's tools in Foundry's scene controls, opening its group first.
 * @param {import("@playwright/test").Page} page
 * @param {string} tool
 */
export async function rail(page, tool) {
  const button = page.locator(`#scene-controls-tools [data-tool="${tool}"]`);
  const group = page.locator('#scene-controls [data-control="sotsScreen"]');
  if ((await group.getAttribute("aria-pressed")) !== "true") await group.click();
  await button.click();
  // off the button, so its tooltip covers nothing
  await page.mouse.move(700, 4);
}

/**
 * Opens one of the scene screen's drawers, unless it is open already.
 * @param {import("@playwright/test").Page} page
 * @param {string} pane
 */
export async function drawer(page, pane) {
  const open = page.locator(`#sots-extras-dashboard [data-pane="${pane}"]`);
  if (!(await open.isVisible())) await rail(page, pane);
  await open.waitFor({ state: "visible" });
}
