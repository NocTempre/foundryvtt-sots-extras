/**
 * What a guide's spec works with: a world that shows nothing of a book. Each
 * test starts with no rules values, no imported art and a plain scene on view;
 * what the walk made is deleted and the world's own is put back after.
 */
import { expect, test as base } from "../fixtures.mjs";
import { EMPTY, differing, mend } from "./keep.mjs";

export { expect } from "../fixtures.mjs";
export { walkGuide } from "../guide.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const MADE = ["items", "actors", "journal", "scenes", "folders"];
const SCENE = "Example scene";

/** Closes every window and opens the sidebar on the chat, so that opening any other tab never folds it. */
export const tidy = (/** @type {Page} */ page) => page.evaluate(async () => {
  for (const app of [.../** @type {any} */ (foundry).applications.instances.values()]) if (app.hasFrame) await app.close({ animate: false });
  const { sidebar } = /** @type {any} */ (globalThis).ui;
  sidebar.changeTab("chat", "primary");
  sidebar.expand();
});

/** The world as it stands, and each copy a walk's scene holds, oldest first. */
const look = (/** @type {Page} */ page) => page.evaluate(([keys, kinds, name]) => {
  const g = /** @type {any} */ (game);
  const now = {
    settings: Object.fromEntries(keys.map((k) => [k, g.settings.get("sots-extras", k)])),
    docs: Object.fromEntries(kinds.map((k) => [k, g[k].map((/** @type {any} */ d) => ({ id: d.id, name: d.name, folder: d.folder?.name ?? "" }))])),
    characters: Object.fromEntries(g.users.map((/** @type {any} */ u) => [u.id, u.character?.id ?? ""])),
    scene: g.scenes.active?.id ?? "",
  };
  const copies = g.scenes.filter((/** @type {any} */ s) => s.name === name && s.getFlag("sots-extras", "guideWas"))
    .toSorted((/** @type {any} */ a, /** @type {any} */ b) => a._stats.createdTime - b._stats.createdTime)
    .map((/** @type {any} */ s) => ({ id: s.id, was: JSON.parse(s.getFlag("sots-extras", "guideWas")) }));
  return { now, copies };
}, /** @type {const} */ ([Object.keys(EMPTY), MADE, SCENE]));

/** Writes settings; the scene that holds the copy goes last, so a stop here loses nothing. */
const put = (/** @type {Page} */ page, /** @type {Record<string, unknown>} */ values) => page.evaluate(async (all) => {
  for (const [k, v] of Object.entries(all)) await /** @type {any} */ (game).settings.set("sots-extras", k, v);
}, values);

/** Deletes what a walk made and puts the world back from the copy its scene holds; a stopped run leaves that scene for the next one. */
async function restore(/** @type {Page} */ page) {
  const { now, copies } = await look(page);
  const plan = mend(now, copies);
  if (!plan) return;
  await page.evaluate(async ({ remove, characters, scene }) => {
    const g = /** @type {any} */ (game);
    for (const [id, hero] of Object.entries(characters)) await g.users.get(id)?.update({ character: hero || null });
    const drop = async (/** @type {string} */ kind) => {
      for (const id of remove[kind] ?? []) await g[kind].get(id)?.delete();
    };
    // the heroes before the scene changes: that ends an effect of theirs, and Foundry writes it to a hero already gone
    await drop("actors");
    // then the world's own scene: none is deleted while the table is on it
    await g.scenes.get(scene)?.activate();
    for (const kind of Object.keys(remove)) await drop(kind);
  }, plan);
  // after the documents: the screen writes the table's progress as an adventure's clues go
  await expect.poll(async () => {
    const left = differing((await look(page)).now.settings, plan.settings);
    await put(page, left);
    return Object.keys(left);
  }).toEqual([]);
  await page.evaluate(async (mine) => {
    for (const id of mine) await /** @type {any} */ (game).scenes.get(id)?.delete();
  }, plan.copies);
}

export const test = base.extend(/** @type {import("@playwright/test").Fixtures<{blank: void}, Record<never, never>, {gm: Page, player: Page}>} */ ({
  blank: [async ({ gm }, use) => {
    await tidy(gm);
    await restore(gm);
    try {
      const { now } = await look(gm);
      const scene = await gm.evaluate(async ([name, guideWas]) => (await /** @type {any} */ (foundry).documents.Scene.create({ name, width: 1000, height: 800, tokenVision: false, flags: { "sots-extras": { guideWas } } })).id, /** @type {const} */ ([SCENE, JSON.stringify(now)]));
      // nothing is emptied until the server holds the copy
      await put(gm, differing(now.settings, EMPTY));
      await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).activate(), scene);
      await gm.waitForFunction((id) => {
        const c = /** @type {any} */ (globalThis).canvas;
        return c.ready && !c.loading && c.scene?.id === id;
      }, scene);
      await use();
    } finally {
      await tidy(gm);
      await restore(gm);
    }
  }, { auto: true }],
}));
