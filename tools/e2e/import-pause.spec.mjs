/**
 * An import paused, gone on with, stopped there, and broken off by a reload
 * while it was paused, against the user's own Losing Face PDF (named by
 * SOTS_PDF_LF; skipped without it): it goes on where it was, and what the GM
 * changes meanwhile is still theirs when the book is taken out.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { haveBook } from "./books.mjs";
import { addPdf, cleanup, finished, lostPictures, openImporter, shutImporter } from "./lf.mjs";

/** @typedef {import("@playwright/test").Page} Page */
const BOOK = { id: "lf", label: "Losing Face", file: process.env.SOTS_PDF_LF };
const SHOTS = "aia-tmp/shots/import-pause";
const LONG = 1_200_000;

/** What the world holds of the book: how much of each kind, and how much of it nobody but the import has touched. */
const held = (/** @type {Page} */ gm) => gm.evaluate(async (book) => {
  const g = /** @type {any} */ (game);
  const { workedOn } = await import(new URL("/modules/sots-extras/scripts/importer/take-out.mjs", location.href).href);
  // the ready-made heroes are counted in their compendium: only those the helper drags in are in the world
  const own = (/** @type {any} */ d) => d.type !== "pc" && (d.getFlag("sots-extras", "import")?.book === book || d.getFlag("sots-extras", "adventure")?.book === book || d.system?.book === book);
  const packs = g.packs.filter((/** @type {any} */ p) => p.collection.startsWith(`world.sots-${book}-`));
  return {
    counts: { ...Object.fromEntries(["actors", "items", "journal", "scenes", "combats", "tables"].map((k) => [k, g[k].filter(own).length])), pages: g.journal.filter(own).reduce((/** @type {number} */ n, /** @type {any} */ j) => n + Number(j.pages.size), 0), ...Object.fromEntries(packs.map((/** @type {any} */ p) => [p.metadata.name, p.index.size])) },
    worked: [...(await workedOn(book))].map(String).sort(),
  };
}, BOOK.id);

/** The book's picture files in the world's folder that the picker's list does not name. */
const unlisted = (/** @type {Page} */ gm) => gm.evaluate(async (book) => {
  const { ART_FOLDER, library } = await import(new URL("/modules/sots-extras/scripts/sheet/art.mjs", location.href).href);
  const { files } = await /** @type {any} */ (foundry).applications.apps.FilePicker.implementation.browse("data", ART_FOLDER());
  const names = new Set(library().map((/** @type {any} */ e) => e.path.split("/").at(-1)));
  return files.map((/** @type {string} */ f) => String(f.split("/").at(-1))).filter((/** @type {string} */ f) => f.startsWith(`${book}-`) && !names.has(f));
}, BOOK.id);

/** Asks for a pause once so many of the book's things are in the world, and waits until it has one. */
async function pauseAt(/** @type {Page} */ gm, /** @type {import("@playwright/test").Locator} */ app) {
  await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).actors.filter((/** @type {any} */ a) => a.getFlag("sots-extras", "import")?.book === id).length, BOOK.id), { timeout: LONG, intervals: [100] }).toBeGreaterThan(1);
  await app.locator("[data-action=pause]").click();
  await expect(app.locator("[data-action=resume]")).toBeEnabled({ timeout: LONG });
  await expect(app.locator(".sots-importer-progress [role=status]")).toHaveText("Paused. What came in stays.");
  await expect(app.locator(`.sots-importer-source[data-source=${BOOK.id}]`)).toContainText(/Paused after \d+ of \d+/u);
}

/** Changes a person the import has brought in, as the GM would; gives its uuid. */
const byHand = (/** @type {Page} */ gm) => gm.evaluate(async (id) => {
  const actor = /** @type {any} */ (game).actors.find((/** @type {any} */ a) => a.type === "npc" && a.getFlag("sots-extras", "import")?.book === id);
  await actor.update({ "system.notes": "<p>Written while it waited.</p>" });
  return String(actor.uuid);
}, BOOK.id);

const notesOf = (/** @type {Page} */ gm, /** @type {string} */ uuid) => gm.evaluate((id) => String(/** @type {any} */ (foundry).utils.fromUuidSync(id).system.notes), uuid);

async function begin(/** @type {Page} */ gm) {
  const app = await openImporter(gm);
  await addPdf(app, BOOK);
  await app.locator(`[data-action=importOne][data-source=${BOOK.id}]`).click();
  return app;
}

test.beforeEach(async ({ gm }) => {
  test.skip(!BOOK.file, "SOTS_PDF_LF names the user's own Losing Face PDF");
  test.setTimeout(LONG);
  fs.mkdirSync(SHOTS, { recursive: true });
  test.skip(await gm.evaluate((id) => /** @type {any} */ (game).journal.some((/** @type {any} */ j) => j.getFlag("sots-extras", "import")?.book === id), BOOK.id), "the world holds Losing Face: this takes it out");
});

test("a paused import goes on where it was, and what the GM changed meanwhile is theirs", { tag: ["@antagonist.pause-reset.20", "@antagonist.pause-heroes.7"] }, async ({ gm }) => {
  try {
    await haveBook(gm, BOOK);
    const whole = await held(gm);
    await cleanup(gm, BOOK.id);

    const app = await begin(gm);
    await pauseAt(gm, app);
    await app.screenshot({ path: `${SHOTS}/paused.png` });
    const changed = await byHand(gm);
    await app.locator("[data-action=resume]").click();
    await finished(app);
    const after = await held(gm);
    expect(after.counts).toEqual(whole.counts);
    expect(await lostPictures(gm, BOOK.id)).toEqual([]);
    expect(await notesOf(gm, changed)).toContain("Written while it waited.");
    expect(after.worked).toEqual([changed]);

    // where the heroes went is said, and one press away
    const row = app.locator(`.sots-importer-source[data-source=${BOOK.id}]`);
    await expect(row).toContainText("The ready-made heroes wait in a compendium.");
    await app.screenshot({ path: `${SHOTS}/finished.png` });
    // its window, not its row in the sidebar; closed, it opens again
    const pack = gm.locator(".application:has(> .window-header)").filter({ hasText: "Ready-made heroes: Losing Face" });
    for (const time of ["first", "again"]) {
      await row.locator("[data-action=heroes]").click();
      await expect(pack.locator("[data-entry-id]").first(), time).toBeVisible();
      if (time === "first") await gm.screenshot({ path: `${SHOTS}/heroes-compendium.png` });
      await pack.locator("[data-action=close]").click();
      await expect(pack).toHaveCount(0);
    }
  } finally {
    await shutImporter(gm);
    await cleanup(gm, BOOK.id);
  }
});

test("a paused import that the page is reloaded on goes on with what was not in yet", async ({ gm }) => {
  try {
    await haveBook(gm, BOOK);
    const whole = await held(gm);
    await cleanup(gm, BOOK.id);

    await pauseAt(gm, await begin(gm));
    const changed = await byHand(gm);
    await gm.reload();
    await gm.waitForFunction(() => /** @type {any} */ (globalThis).game?.ready);
    const app = await openImporter(gm);
    await addPdf(app, BOOK);
    await app.locator("[data-action=tab][data-tab=report]").click();
    await expect(app.locator(`.sots-importer-source[data-source=${BOOK.id}]`)).toContainText(/Stopped, \d+ brought in/u);
    await app.locator(".sots-importer-progress [data-action=goOn]").click();
    await finished(app);
    const after = await held(gm);
    expect(after.counts).toEqual(whole.counts);
    expect(await lostPictures(gm, BOOK.id)).toEqual([]);
    expect(await notesOf(gm, changed)).toContain("Written while it waited.");
    expect(after.worked).toEqual([changed]);
  } finally {
    await shutImporter(gm);
    await cleanup(gm, BOOK.id);
  }
});

test("a paused import can end there, and is offered to go on with", async ({ gm }) => {
  try {
    const app = await begin(gm);
    await pauseAt(gm, app);
    const changed = await byHand(gm);
    await app.locator("[data-action=stop]").click();
    await expect(app.locator(".sots-importer-progress [data-action=goOn]")).toBeEnabled({ timeout: LONG });
    expect((await held(gm)).worked).toEqual([changed]);
    expect(await unlisted(gm), "every picture it put in the world is in the picker's list").toEqual([]);
    await app.locator(".sots-importer-progress [data-action=goOn]").click();
    await finished(app);
    expect(await notesOf(gm, changed)).toContain("Written while it waited.");
  } finally {
    await shutImporter(gm);
    await cleanup(gm, BOOK.id);
  }
});
