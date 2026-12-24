/**
 * The adventures the online articles tell, each brought in from its own site as
 * scenes, clues, foes and people, apart from the others, and the same after a
 * second import. The scenes, clues and people are the documents the books'
 * adventures use, whose copies by hand have their own walks (hand/by-hand,
 * make-adventure). Nothing of an article stands here, only its key.
 */
import { expect, test } from "./fixtures.mjs";
import { cleanup, takeOut } from "./lf.mjs";
import { clearSite } from "./site.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const SITE = "web-pelgrane";
const PICKED = ["article4", "article7", "article41", "article42"];

/** Reads the picked articles and writes them, from the window as the GM does. */
async function importArticles(/** @type {Page} */ gm, /** @type {(name: string) => string} */ shot) {
  await gm.evaluate(async () => {
    const { ImporterApp } = await import(new URL("/modules/sots-extras/scripts/importer/importer.mjs", location.href).href);
    await new ImporterApp().render({ force: true });
  });
  const app = gm.locator("#sots-extras-importer");
  await app.locator("[data-action=choose][data-site=pelgrane]").click();
  const every = app.locator(".sots-importer-all .sots-importer-check");
  await expect(every).toBeVisible({ timeout: 60_000 });
  // all of them, then none, whatever an earlier import ticked
  if (!(await every.evaluate((el) => el.classList.contains("is-kept")))) await every.click();
  await every.click();
  await expect(app.locator(".sots-importer-item .sots-importer-check.is-kept")).toHaveCount(0);
  for (const key of PICKED) await app.locator(`[data-key=${key}] .sots-importer-check`).click();
  await app.locator("[data-action=read]").click();
  await expect(app.locator(".sots-importer-steps .is-on")).toHaveText("3 Review");
  await expect(app.locator(".sots-importer-item.is-low"), "every scene, clue and person reads in full").toHaveCount(0);
  await app.locator('[data-key="adventure1/clue:clue3"]').locator("[data-action=select]").first().click();
  await app.screenshot({ path: shot("1-review.png") });
  await app.locator("[data-action=import]").click();
  await expect(app.locator(".sots-importer-status")).toHaveText(/^Imported \d+\.$/u, { timeout: 180_000 });
  await app.screenshot({ path: shot("2-done.png") });
  await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-importer")?.close());
}

/** What the import made, counted by adventure. */
const held = (/** @type {Page} */ gm) => gm.evaluate((id) => {
  const g = /** @type {any} */ (game);
  const ours = (/** @type {any} */ d) => d.getFlag("sots-extras", "import")?.book === id;
  const flag = (/** @type {any} */ d) => d?.getFlag("sots-extras", "adventure");
  const actors = g.actors.filter(ours);
  const journals = g.journal.filter((/** @type {any} */ j) => ours(j) && flag(j)).sort((/** @type {any} */ a, /** @type {any} */ b) => String(flag(a)).localeCompare(String(flag(b))));
  const adventures = journals.map((/** @type {any} */ j) => {
    const scenes = g.scenes.filter((/** @type {any} */ s) => flag(s)?.journal === j.id);
    const clues = g.items.filter((/** @type {any} */ i) => i.type === "sots-extras.clue" && i.system.book === flag(j));
    const listed = new Set(scenes.flatMap((/** @type {any} */ s) => Object.values(flag(s).sections ?? {}).flatMap((/** @type {any} */ x) => x.clues)));
    return {
      key: flag(j),
      scenes: scenes.map((/** @type {any} */ s) => flag(s).n).sort((/** @type {number} */ a, /** @type {number} */ b) => a - b),
      clues: clues.length,
      // each clue stands in a beat, says something, and someone finds it
      loose: clues.filter((/** @type {any} */ c) => !listed.has(c.system.key) || !c.system.text || (!c.system.general && ![...c.system.abilities, ...c.system.allegiances, ...(c.system.unlinked ?? [])].length)).map((/** @type {any} */ c) => c.system.key),
      fights: g.combats.filter((/** @type {any} */ c) => ours(c) && flag(g.scenes.get(c.scene?.id))?.journal === j.id).length,
      people: actors.filter((/** @type {any} */ a) => `${id}.${a.getFlag("sots-extras", "npc")?.adventure}` === flag(j)).length,
      credited: j.pages.some((/** @type {any} */ p) => p.text?.content?.includes("https://pelgranepress.com/")),
      hidden: j.ownership.default === 0,
    };
  });
  return { adventures, ids: [...actors, ...g.scenes, ...g.combats, ...journals, ...g.items.filter((/** @type {any} */ i) => i.type === "sots-extras.clue")].map((/** @type {any} */ d) => d.uuid).sort() };
}, SITE);

test("the online articles' adventures come in as scenes, clues, foes and people", async ({ gm }, info) => {
  test.setTimeout(600_000);
  const stage = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "stage"));
  try {
    await importArticles(gm, (name) => info.outputPath(name));
    const first = await held(gm);
    const whole = { loose: [], credited: true, hidden: true };
    expect(first.adventures).toEqual([
      { key: `${SITE}.adventure1`, scenes: [0, 1, 2, 3, 4, 5], clues: 14, fights: 2, people: 2, ...whole },
      { key: `${SITE}.adventure2`, scenes: [0, 1, 2, 3, 4, 5, 6, 7, 8], clues: 28, fights: 1, people: 3, ...whole },
      { key: `${SITE}.adventure3`, scenes: [0, 1, 2, 3, 4, 5], clues: 19, fights: 0, people: 5, ...whole },
      { key: `${SITE}.adventure4`, scenes: [0, 1], clues: 0, fights: 0, people: 5, ...whole },
    ]);

    for (const n of [1, 2, 3, 4]) {
      const scene = await gm.evaluate(async (key) => {
        const g = /** @type {any} */ (game);
        const journal = g.journal.find((/** @type {any} */ j) => j.getFlag("sots-extras", "adventure") === key);
        await g.settings.set("sots-extras", "stage", { ...g.settings.get("sots-extras", "stage"), adventure: journal.id });
        const one = g.scenes.find((/** @type {any} */ s) => s.getFlag("sots-extras", "adventure")?.journal === journal.id && s.getFlag("sots-extras", "adventure").n === 1);
        await one.view();
        return one.id;
      }, `${SITE}.adventure${n}`);
      await gm.waitForFunction((id) => /** @type {any} */ (globalThis).canvas?.ready && !(/** @type {any} */ (globalThis).canvas.loading) && /** @type {any} */ (globalThis).canvas.scene?.id === id, scene, { timeout: 60_000 });
      await expect(gm.locator("#sots-extras-dashboard .sots-screen")).toHaveAttribute("data-n", "1");
      await gm.screenshot({ path: info.outputPath(`adventure-${n}.png`) });
    }

    await importArticles(gm, (name) => info.outputPath(`again-${name}`));
    expect(await held(gm), "a second import makes nothing twice").toEqual(first);

    // the GM takes them out, once Foundry has drawn the scene in view
    await gm.waitForFunction(() => !(/** @type {any} */ (globalThis).canvas.loading));
    await takeOut(gm, SITE, (name) => info.outputPath(name));
    expect(await held(gm)).toEqual({ adventures: [], ids: [] });
  } finally {
    await gm.evaluate(async (was) => {
      /** @type {any} */ (foundry).applications.instances.get("sots-extras-importer")?.close();
      await /** @type {any} */ (game).settings.set("sots-extras", "stage", was);
    }, stage);
    // Foundry deletes no scene cleanly while it still draws one
    await gm.waitForFunction(() => !(/** @type {any} */ (globalThis).canvas.loading));
    await cleanup(gm, SITE);
    await clearSite(gm, SITE);
  }
});
