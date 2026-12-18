/**
 * An adventure built by hand, with no import: a journal made an adventure
 * from the Journal sidebar, two Scenes added to it from their settings, a
 * link ticked and a type typed, and a hand-made clue dropped on the scene's
 * clue list, taken out again, and moved by its own sheet. What the spec made is
 * deleted after. The scene screen runs the world's first adventure, so its
 * part runs only where this one is it.
 */
import { expect, test } from "./fixtures.mjs";

const JOURNAL = "sots-extras e2e adventure";
const SCENES = ["sots-extras e2e scene one", "sots-extras e2e scene two"];
const CLUE = "sots-extras e2e clue";

/** @param {import("@playwright/test").Page} gm */
/**
 * Runs a right-click entry of a sidebar directory, as its menu would: the
 * entry the module adds, found by its label, called with the row it was opened on.
 * @param {import("@playwright/test").Page} gm
 * @param {{hook: string, label: string, id: string}} on
 */
const menu = (gm, on) =>
  gm.evaluate(({ hook, label, id }) => {
    /** @type {any[]} */
    const options = [];
    /** @type {any} */ (globalThis).Hooks.call(hook, null, options);
    const entry = options.find((o) => /** @type {any} */ (game).i18n.localize(o.label) === label);
    if (!entry) throw new Error(`no ${label} in ${hook}`);
    const li = document.createElement("li");
    li.dataset.entryId = id;
    const visible = typeof entry.visible === "function" ? entry.visible(li) : entry.visible !== false;
    if (!visible) throw new Error(`${label} is hidden for ${id}`);
    entry.onClick(new PointerEvent("click"), li);
  }, on);

const tidyUp = (gm) =>
  gm.evaluate(async ([journal, scenes, clue]) => {
    const g = /** @type {any} */ (game);
    const F = /** @type {any} */ (foundry);
    for (const app of [...F.applications.instances.values()]) if (app.document?.name?.startsWith?.("sots-extras e2e")) await app.close();
    const book = g.journal.find((/** @type {any} */ x) => x.name === journal)?.id;
    for (const s of g.scenes.filter((/** @type {any} */ x) => scenes.includes(x.name))) await s.delete();
    for (const i of g.items.filter((/** @type {any} */ x) => x.name === clue)) await i.delete();
    for (const f of g.folders.filter((/** @type {any} */ x) => book && x.getFlag("sots-extras", "book") === book)) await f.delete();
    for (const j of g.journal.filter((/** @type {any} */ x) => x.name === journal)) await j.delete();
  }, /** @type {const} */ ([JOURNAL, SCENES, CLUE]));

test("a scene built by hand: number, type, links and its clues", async ({ gm }) => {
  const kept = await gm.evaluate(() => ({ stage: /** @type {any} */ (game).settings.get("sots-extras", "stage"), dashboard: /** @type {any} */ (game).settings.get("sots-extras", "dashboard") }));
  try {
    await tidyUp(gm);
    await gm.evaluate(async ([journal, scenes, clue]) => {
      const F = /** @type {any} */ (foundry);
      await F.documents.JournalEntry.create({ name: journal });
      for (const name of scenes) await F.documents.Scene.create({ name, navigation: false });
      await F.documents.Item.create({ name: clue, type: "sots-extras.clue", system: { text: "Made up by hand.", section: "Nowhere" } });
    }, /** @type {const} */ ([JOURNAL, SCENES, CLUE]));

    // a prompt the world left open (the system's own) is closed, so nothing covers the windows
    await gm.evaluate(async () => {
      const F = /** @type {any} */ (foundry);
      for (const app of [...F.applications.instances.values()]) if (app instanceof F.applications.api.DialogV2) await app.close();
    });
    // the journal becomes an adventure from its right-click menu, with a scene map page
    await menu(gm, { hook: "getJournalEntryContextOptions", label: "Use as an adventure", id: await gm.evaluate((j) => /** @type {any} */ (game).journal.getName(j).id, JOURNAL) });
    await expect.poll(() => gm.evaluate((j) => {
      const e = /** @type {any} */ (game).journal.getName(j);
      return [e.getFlag("sots-extras", "adventure") === e.id, e.pages.some((/** @type {any} */ p) => p.getFlag("sots-extras", "sceneMap"))];
    }, JOURNAL)).toEqual([true, true]);

    // each scene joins it from its settings and takes the next number
    for (const name of SCENES) {
      await gm.evaluate((n) => /** @type {any} */ (game).scenes.getName(n).sheet.render({ force: true }), name);
      await gm.locator("[data-sots-adopt]").selectOption({ label: JOURNAL });
      await expect(gm.locator(".sots-scene-fields .sots-scene-number input")).toBeVisible();
      await gm.evaluate((n) => /** @type {any} */ (game).scenes.getName(n).sheet.close(), name);
    }
    const numbers = await gm.evaluate((names) => names.map((n) => /** @type {any} */ (game).scenes.getName(n).getFlag("sots-extras", "adventure").n), SCENES);
    expect(numbers).toEqual([1, 2]);

    // scene one's settings: tick two as a lead out, type a type, save
    await gm.evaluate((n) => /** @type {any} */ (game).scenes.getName(n).sheet.render({ force: true }), SCENES[0]);
    const fields = gm.locator(".sots-scene-fields");
    await expect(fields.locator(".sots-scene-number input")).toHaveValue("1");
    await fields.locator("multi-checkbox[name$='.outs'] input[value='2']").check();
    await fields.locator("input[name$='.kind']").fill("  Hand   made ");
    await gm.locator("form:has(.sots-scene-fields) button[type='submit']").first().click();
    await expect.poll(() => gm.evaluate((n) => {
      const a = /** @type {any} */ (game).scenes.getName(n).getFlag("sots-extras", "adventure");
      return { outs: a.outs, ins: a.ins, kind: a.kind, leads: a.leads };
    }, SCENES[0])).toEqual({ outs: [2], ins: [], kind: "Hand made", leads: true });

    // the settings show the scene's lists; a clue is dropped on the clue list there
    await gm.evaluate((n) => /** @type {any} */ (game).scenes.getName(n).sheet.render({ force: true }), SCENES[0]);
    const win = gm.locator(".sots-scene-more");
    await expect(win.locator("[data-sots-drop='clues']")).toBeVisible();
    // a clue dropped on the clue list is found in the scene, and on the scene screen's sections
    await gm.evaluate((name) => {
      const item = /** @type {any} */ (game).items.getName(name);
      const zone = /** @type {HTMLElement} */ (document.querySelector(".sots-scene-more [data-sots-drop='clues']"));
      const dt = new DataTransfer();
      dt.setData("text/plain", JSON.stringify({ type: "Item", uuid: item.uuid }));
      zone.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
    }, CLUE);
    await expect(win.locator("[data-sots-drop='clues'] li", { hasText: CLUE })).toBeVisible();
    const state = (/** @type {string} */ clue) => gm.evaluate(([c, scenes]) => {
      const g = /** @type {any} */ (game);
      const item = g.items.getName(c);
      const keys = scenes.map((n) => g.scenes.getName(n).getFlag("sots-extras", "adventure").sections.flatMap((/** @type {any} */ x) => x.clues));
      return { scene: item.system.scene, one: keys[0].includes(item.id), two: keys[1].includes(item.id), folder: item.folder?.getFlag("sots-extras", "scene") ?? null };
    }, /** @type {const} */ ([clue, SCENES]));
    await expect.poll(() => state(CLUE)).toEqual({ scene: 1, one: true, two: false, folder: 1 });

    // its sheet moves it to scene two: the sections and its folder follow
    await gm.evaluate((name) => /** @type {any} */ (game).items.getName(name).update({ "system.scene": 2 }), CLUE);
    await expect.poll(() => state(CLUE)).toEqual({ scene: 2, one: false, two: true, folder: 2 });
    await expect(win.locator("[data-sots-drop='clues'] li", { hasText: CLUE })).toHaveCount(0);

    // back to one, then taken out with its row's button
    await gm.evaluate((name) => /** @type {any} */ (game).items.getName(name).update({ "system.scene": 1 }), CLUE);
    await win.locator("[data-sots-drop='clues'] li", { hasText: CLUE }).locator("[data-sots-remove]").click();
    await expect.poll(() => state(CLUE)).toEqual({ scene: null, one: false, two: false, folder: null });
    await gm.evaluate((n) => /** @type {any} */ (game).scenes.getName(n).sheet.close(), SCENES[0]);

    // the Scenes sidebar's right-click opens scene two on the scene screen to prepare, when the screen runs this adventure:
    // the table's scene, the stage and what was visited stay; Make current moves the table
    const first = await gm.evaluate((j) => /** @type {any} */ (game).journal.find((/** @type {any} */ x) => x.getFlag("sots-extras", "adventure"))?.name === j, JOURNAL);
    if (first) {
      const table = () => gm.evaluate((j) => {
        const g = /** @type {any} */ (game);
        const id = g.journal.getName(j).id;
        return { scene: g.settings.get("sots-extras", "dashboard")[id]?.scene ?? null, stage: g.settings.get("sots-extras", "stage").n ?? null };
      }, JOURNAL);
      await menu(gm, { hook: "getSceneContextOptions", label: "Open on the scene screen", id: await gm.evaluate((n) => /** @type {any} */ (game).scenes.getName(n).id, SCENES[1]) });
      const screen = gm.locator("#sots-extras-dashboard");
      await expect(screen.locator(".sots-scene-head .sots-dashboard-n")).toHaveText("2");
      await expect(screen.locator(".sots-scene-prep")).toBeVisible();
      await expect(screen.locator("section[data-pane='scene'] .sots-scene-number input")).toHaveValue("2");
      await gm.screenshot({ path: "aia-tmp/e2e/scene-screen-prep.png" });
      expect((await table()).scene).toBeNull();
      await screen.locator("[data-action='makeCurrent']").click();
      await expect(screen.locator(".sots-scene-prep")).toHaveCount(0);
      await expect.poll(table).toEqual({ scene: 2, stage: 2 });
      // the type typed in the header is written as it changes
      await screen.locator(".sots-scene-head input").fill(" Typed  here ");
      await screen.locator(".sots-scene-head input").blur();
      await expect.poll(() => gm.evaluate((n) => /** @type {any} */ (game).scenes.getName(n).getFlag("sots-extras", "adventure").kind, SCENES[1])).toBe("Typed here");
      await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-dashboard")?.close());
    }
  } finally {
    await gm.evaluate(async (k) => {
      await /** @type {any} */ (game).settings.set("sots-extras", "stage", k.stage);
      await /** @type {any} */ (game).settings.set("sots-extras", "dashboard", k.dashboard);
    }, kept);
    await tidyUp(gm);
  }
});
