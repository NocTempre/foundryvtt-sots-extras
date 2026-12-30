/**
 * What the antagonist found in Import all: a site that is slow or has lost an
 * article, a value typed again after the book's was taken, a second GM, a page
 * reloaded halfway, and long names. A site's answers are made up here; no book is read.
 */
import { expect, test } from "./page.mjs";
import { openImporter, shutImporter } from "../lf.mjs";
import { clearSite } from "../site.mjs";

/** @typedef {import("@playwright/test").Page} Page */

/** The site with one article. */
const SITE = "web-critical-hits";
const POSTS = "https://critical-hits.com/wp-json/**";
const NAME = "sots-extras kept foe";
/** Longer than any site that still answers takes. */
const PATIENCE = 90_000;

const report = (/** @type {Page} */ gm) => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "importReport"));
const putReport = (/** @type {Page} */ gm, /** @type {unknown} */ was) => gm.evaluate((v) => /** @type {any} */ (game).settings.set("sots-extras", "importReport", v), was);

/**
 * Makes the site keep silent until the returned function lets it answer that it has nothing.
 * @param {Page} gm
 */
async function silent(gm) {
  /** @type {import("@playwright/test").Route[]} */
  const waiting = [];
  await gm.route(POSTS, (route) => {
    waiting.push(route);
  });
  return async () => {
    // the module may have given up on it by now
    for (const route of waiting) await route.fulfill({ json: [], headers: { "access-control-allow-origin": "*" } }).catch(() => null);
    await gm.unroute(POSTS);
    await expect.poll(() => gm.evaluate(async () => (await import(new URL("/modules/sots-extras/scripts/importer/import-run.mjs", location.href).href)).running() === null)).toBe(true);
  };
}

/** A foe whose tagline the GM changed, imported again, with the book's word on offer in the report. */
const keptFoe = (/** @type {Page} */ gm) => gm.evaluate(async (name) => {
  const at = (/** @type {string} */ file) => import(new URL(`/modules/sots-extras/scripts/importer/${file}`, location.href).href);
  const { fieldsOf, Keeper } = await at("keep.mjs");
  const { noteReport } = await at("report.mjs");
  const doc = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "npc" });
  const key = "flags.sots-extras.foe.tagline";
  const bring = async (/** @type {string} */ tagline, fresh = false) => {
    const keeper = new Keeper();
    await keeper.keep([{ doc, fresh, fields: fieldsOf({ [key]: tagline }) }]);
    return keeper.kept;
  };
  await bring("one", true);
  await doc.update({ [key]: "by hand" });
  const kept = await bring("two");
  await noteReport([{ id: "check", label: "Check", state: "done", n: 1, why: "" }], ["check"], { kept: kept.map((/** @type {any} */ k) => ({ ...k, source: "check" })), left: [] });
}, NAME);

const tagline = (/** @type {Page} */ gm) => gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).getFlag("sots-extras", "foe").tagline, NAME);
const type = (/** @type {Page} */ gm, /** @type {string} */ words) => gm.evaluate(([name, value]) => /** @type {any} */ (game).actors.getName(name).update({ "flags.sots-extras.foe.tagline": value }), [NAME, words]);
const dropFoe = (/** @type {Page} */ gm) => gm.evaluate(async (name) => {
  for (const a of /** @type {any} */ (game).actors.filter((/** @type {any} */ x) => x.name === name)) await a.delete();
}, NAME);

test("what the GM types after taking the book's word is not lost to Put mine back", { tag: ["@antagonist.import-all.2"] }, async ({ gm }) => {
  const was = await report(gm);
  try {
    await keptFoe(gm);
    const app = await openImporter(gm);
    await app.locator("[data-action=tab][data-tab=report]").click();
    await app.locator("[data-action=swapAll]").click();
    await expect.poll(() => tagline(gm)).toBe("two");
    await type(gm, "typed since");
    // the row may be gone, say so, or ask first: any of them, as long as the words stay
    const back = app.locator("[data-action=swapAll][data-to=mine]:enabled");
    if (await back.count()) await back.click();
    await expect(app.locator("[data-action=swapAll]:disabled")).toHaveCount(0);
    expect(await tagline(gm)).toBe("typed since");
  } finally {
    await shutImporter(gm);
    await dropFoe(gm);
    await putReport(gm, was);
  }
});

test("an article the site no longer has is named in the report", { tag: ["@antagonist.import-all.12"] }, async ({ gm }) => {
  const was = await report(gm);
  await gm.route(POSTS, (route) => route.fulfill({ json: [], headers: { "access-control-allow-origin": "*" } }));
  try {
    const app = await openImporter(gm);
    await app.locator("[data-action=tab][data-tab=articles]").click();
    await app.locator(`[data-action=importOne][data-source=${SITE}]`).click();
    await expect(app.locator(`.sots-importer-source[data-source=${SITE}]`)).toHaveAttribute("data-state", /^(?:done|failed)$/u);
    await expect(app.locator(".sots-importer-out, .sots-importer-source[data-state=failed]")).toHaveCount(1);
  } finally {
    await gm.unroute(POSTS);
    await shutImporter(gm);
    await clearSite(gm, SITE);
    await putReport(gm, was);
  }
});

test("the headline counts a source that failed", { tag: ["@antagonist.import-all.15"] }, async ({ gm }) => {
  const was = await report(gm);
  // an answer that is not what a site gives, and no error of the browser's own
  await gm.route(POSTS, (route) => route.fulfill({ body: "closed for repairs", headers: { "access-control-allow-origin": "*" } }));
  try {
    const app = await openImporter(gm);
    await app.locator("[data-action=tab][data-tab=articles]").click();
    await app.locator(`[data-action=importOne][data-source=${SITE}]`).click();
    await expect(app.locator(`.sots-importer-source[data-source=${SITE}]`)).toHaveAttribute("data-state", "failed");
    await expect(app.locator(".sots-importer-progress [role=status]")).toHaveText(/^Import finished: .*, 1 failed$/u);
  } finally {
    await gm.unroute(POSTS);
    await shutImporter(gm);
    await clearSite(gm, SITE);
    await putReport(gm, was);
  }
});

test("a site that never answers is given up, so the import ends", { tag: ["@antagonist.import-all.12"] }, async ({ gm }) => {
  const was = await report(gm);
  const answer = await silent(gm);
  try {
    const app = await openImporter(gm);
    await app.locator("[data-action=tab][data-tab=articles]").click();
    await app.locator(`[data-action=importOne][data-source=${SITE}]`).click();
    await expect(app.locator(`.sots-importer-source[data-source=${SITE}]`)).toHaveAttribute("data-state", "failed", { timeout: PATIENCE });
    await expect(app.locator(`[data-action=goOn][data-source=${SITE}]`)).toBeVisible();
  } finally {
    await answer();
    await shutImporter(gm);
    await clearSite(gm, SITE);
    await putReport(gm, was);
  }
});

test("while one GM imports, another cannot start a second import", { tag: ["@antagonist.import-all.18"] }, async ({ gm }) => {
  const was = await report(gm);
  const answer = await silent(gm);
  // the same GM on a second page stands in for a second one
  const other = await gm.context().newPage();
  try {
    await other.goto(gm.url());
    await other.waitForFunction(() => /** @type {any} */ (globalThis).game?.ready);
    const app = await openImporter(gm);
    await app.locator("[data-action=tab][data-tab=articles]").click();
    await app.locator(`[data-action=importOne][data-source=${SITE}]`).click();
    await expect(app.locator("[data-action=pause]")).toBeVisible();
    const second = await openImporter(other);
    // it may open on the report of the import that runs
    await second.locator("[data-action=tab][data-tab=books]").click();
    await expect(second.locator("[data-action=importAll]")).toBeDisabled();
  } finally {
    await other.close();
    await answer();
    await shutImporter(gm);
    await clearSite(gm, SITE);
    await putReport(gm, was);
  }
});

test("a page reloaded halfway can go on at once", { tag: ["@antagonist.import-all.6"] }, async ({ gm }) => {
  const was = await report(gm);
  await gm.route(POSTS, () => {
    // never answered: the reload breaks it off
  });
  try {
    const app = await openImporter(gm);
    await app.locator("[data-action=tab][data-tab=articles]").click();
    await app.locator(`[data-action=importOne][data-source=${SITE}]`).click();
    await expect(app.locator(`.sots-importer-source[data-source=${SITE}]`)).toHaveAttribute("data-state", "now");
    await gm.reload();
    await gm.waitForFunction(() => /** @type {any} */ (globalThis).game?.ready);
    const again = await openImporter(gm);
    await again.locator("[data-action=tab][data-tab=report]").click();
    await expect(again.locator(".sots-importer-progress [role=status]")).toHaveText("Stopped. What came in stays.");
    await expect(again.locator(`.sots-importer-source[data-source=${SITE}]`)).toContainText("Stopped partway");
    await expect(again.locator(".sots-importer-progress [data-action=goOn]")).toBeEnabled();
  } finally {
    await gm.unroute(POSTS);
    await shutImporter(gm);
    await clearSite(gm, SITE);
    await putReport(gm, was);
  }
});

test("a book whose PDF is gone stays in the report as one that needs it", { tag: ["@antagonist.import-all.6"] }, async ({ gm }) => {
  const was = await report(gm);
  // a source the shelf cannot read, as a book is once its PDF is gone
  await putReport(gm, { at: Date.now(), sources: [{ id: "check", label: "Check", state: "wait", n: 0, why: "" }], kept: [], left: [] });
  try {
    const app = await openImporter(gm);
    await app.locator("[data-action=tab][data-tab=report]").click();
    await app.locator(".sots-importer-progress [data-action=goOn]").click();
    await expect(app.locator(".sots-importer-source[data-source=check]")).toHaveAttribute("data-state", "skipped");
    await expect(app.locator(".sots-importer-source[data-source=check]")).toContainText("Skipped, it needs your PDF");
  } finally {
    await shutImporter(gm);
    await putReport(gm, was);
  }
});

test("a book cut short keeps its place while its PDF is not at hand", { tag: ["@antagonist.pause-heroes.11"] }, async ({ gm }) => {
  const was = await report(gm);
  await putReport(gm, { at: Date.now(), sources: [{ id: "check", label: "Check", state: "wait", n: 3, why: "", done: ["one", "two"] }], kept: [], left: [] });
  try {
    const app = await openImporter(gm);
    await app.locator("[data-action=tab][data-tab=report]").click();
    await app.locator(".sots-importer-progress [data-action=goOn]").click();
    await expect(app.locator(".sots-importer-source[data-source=check]")).toContainText("Stopped, 3 brought in. To go on, add its PDF on the Books page.");
    await expect(app.locator(".sots-importer-progress [data-action=goOn]")).toBeEnabled();
    expect((await report(gm)).sources).toMatchObject([{ id: "check", state: "wait", n: 3, done: ["one", "two"] }]);
  } finally {
    await shutImporter(gm);
    await putReport(gm, was);
  }
});

test("a locked compendium is named, and the import keeps its place", { tag: ["@antagonist.pause-heroes.9"] }, async ({ gm }) => {
  const was = await report(gm);
  await putReport(gm, { at: Date.now(), sources: [{ id: SITE, label: "Check", state: "wait", n: 1, why: "", done: ["one"] }], kept: [], left: [] });
  const label = "sots-extras locked heroes";
  const drop = () => gm.evaluate(async (name) => {
    for (const p of /** @type {any} */ (game).packs.filter((/** @type {any} */ x) => x.title === name)) {
      await p.configure({ locked: false });
      await p.deleteCompendium();
    }
  }, label);
  try {
    await gm.evaluate(async ([name, title]) => {
      const pack = await /** @type {any} */ (foundry).documents.collections.CompendiumCollection.createCompendium({ type: "Actor", label: title, name });
      await pack.configure({ locked: true });
    }, [`sots-${SITE}-heroes`, label]);
    const app = await openImporter(gm);
    await app.locator("[data-action=tab][data-tab=report]").click();
    await app.locator(".sots-importer-progress [data-action=goOn]").click();
    const row = app.locator(`.sots-importer-source[data-source=${SITE}]`);
    await expect(row).toHaveAttribute("data-state", "failed");
    await expect(row).toContainText(`The compendium “${label}” is locked.`);
    await expect(row.locator("[data-action=goOn]")).toBeVisible();
    expect((await report(gm)).sources).toMatchObject([{ id: SITE, done: ["one"] }]);
  } finally {
    await shutImporter(gm);
    await drop();
    await putReport(gm, was);
  }
});

test("an entry that came in with something missing opens itself, not another in Inspect", { tag: ["@antagonist.import-all.1"] }, async ({ gm }) => {
  const was = await report(gm);
  const row = { source: "check", uuid: "", why: "Not found: Text" };
  await putReport(gm, { at: Date.now(), sources: [{ id: "check", label: "Check", state: "done", n: 1, why: "" }], kept: [], left: [{ ...row, id: "one", key: "", name: "No entry" }, { ...row, id: "two", key: "entry", name: "An entry" }] });
  try {
    const app = await openImporter(gm);
    await app.locator("[data-action=tab][data-tab=report]").click();
    await expect(app.locator(".sots-importer-out")).toHaveCount(2);
    await expect(app.locator(".sots-importer-out").first().locator("[data-action=inspect]")).toHaveCount(0);
    await expect(app.locator(".sots-importer-out").last().locator("[data-action=inspect]")).toBeVisible();
  } finally {
    await shutImporter(gm);
    await putReport(gm, was);
  }
});

test("a long name stays in its own column of the kept list", { tag: ["@antagonist.import-all.19"] }, async ({ gm }) => {
  const was = await report(gm);
  const foe = await gm.evaluate(async (name) => (await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "npc" })).uuid, "An Example With a Name of Some Ninety Letters That Goes On and On Until It Has No Room Left");
  await putReport(gm, { at: Date.now(), sources: [{ id: "check", label: "Check", state: "done", n: 1, why: "" }], left: [], kept: [{ id: "one", source: "check", uuid: foe, name: "An Example With a Name of Some Ninety Letters That Goes On and On Until It Has No Room Left", label: "Tagline", yours: "mine", book: "printed", way: {} }] });
  try {
    const app = await openImporter(gm);
    await app.locator("[data-action=tab][data-tab=report]").click();
    const [what, yours] = await app.locator("[data-kept=one] > span").evaluateAll((cells) => cells.map((c) => {
      const range = document.createRange();
      range.selectNodeContents(c);
      return { left: range.getBoundingClientRect().left, right: range.getBoundingClientRect().right };
    }));
    expect(what.right).toBeLessThanOrEqual(yours.left);
  } finally {
    await shutImporter(gm);
    await gm.evaluate(async (uuid) => (await /** @type {any} */ (foundry).utils.fromUuid(uuid))?.delete(), foe);
    await putReport(gm, was);
  }
});
