/**
 * An adventure built by hand, with no import: a journal made an adventure
 * from the Journal sidebar, two Scenes added to it from their settings, a
 * link ticked and a type typed, and a hand-made clue dropped on the scene's
 * clue list (and one from a compendium, which the scene copies), taken out again, and moved by its own sheet. What the spec made is
 * deleted after. A second hand-made adventure, made first, proves the scene
 * screen runs whichever adventure a scene is opened from, and switches back by
 * its picker.
 */
import { expect, test } from "./fixtures.mjs";
import { drawer } from "./lf.mjs";

const JOURNAL = "sots-extras e2e adventure";
const SCENES = ["sots-extras e2e scene one", "sots-extras e2e scene two"];
const CLUE = "sots-extras e2e clue";
const KEPT = "sots-extras e2e kept clue";
const OTHER = { journal: "sots-extras e2e other adventure", scene: "sots-extras e2e other scene" };
const THIRD = "sots-extras e2e third adventure";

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
  gm.evaluate(async ([journals, scenes, clues]) => {
    const g = /** @type {any} */ (game);
    const F = /** @type {any} */ (foundry);
    for (const app of [...F.applications.instances.values()]) if (app.document?.name?.startsWith?.("sots-extras e2e")) await app.close();
    const books = g.journal.filter((/** @type {any} */ x) => journals.includes(x.name)).map((/** @type {any} */ x) => x.id);
    for (const s of g.scenes.filter((/** @type {any} */ x) => scenes.includes(x.name) || books.includes(x.getFlag("sots-extras", "adventure")?.journal))) await s.delete();
    for (const i of g.items.filter((/** @type {any} */ x) => clues.includes(x.name))) await i.delete();
    await g.packs.get("world.sots-extras-e2e-clues")?.deleteCompendium();
    for (const f of g.folders.filter((/** @type {any} */ x) => books.includes(x.getFlag("sots-extras", "book")))) await f.delete();
    for (const j of g.journal.filter((/** @type {any} */ x) => journals.includes(x.name))) await j.delete();
  }, /** @type {const} */ ([[JOURNAL, OTHER.journal, THIRD], [...SCENES, OTHER.scene], [CLUE, KEPT]]));

test("a scene built by hand: number, type, links and its clues", async ({ gm }) => {
  const kept = await gm.evaluate(() => ({ stage: /** @type {any} */ (game).settings.get("sots-extras", "stage"), dashboard: /** @type {any} */ (game).settings.get("sots-extras", "dashboard") }));
  try {
    await tidyUp(gm);
    await gm.evaluate(async ([journal, scenes, clue, other]) => {
      const F = /** @type {any} */ (foundry);
      await F.documents.JournalEntry.create({ name: other.journal });
      await F.documents.Scene.create({ name: other.scene, navigation: false, tokenVision: false });
      await F.documents.JournalEntry.create({ name: journal });
      for (const name of scenes) await F.documents.Scene.create({ name, navigation: false, tokenVision: false });
      await F.documents.Item.create({ name: clue, type: "sots-extras.clue", system: { text: "Made up by hand." } });
    }, /** @type {const} */ ([JOURNAL, SCENES, CLUE, OTHER]));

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

    // its wild cards, picked from the journal's header among the abilities the ability groups name
    await gm.evaluate((j) => /** @type {any} */ (game).journal.getName(j).sheet.render({ force: true }), JOURNAL);
    const journalSheet = gm.locator(".journal-entry", { has: gm.locator(".window-title", { hasText: JOURNAL }) }).first();
    await journalSheet.locator("[data-action=toggleControls]").click();
    await gm.locator("#context-menu li, .controls-dropdown li", { hasText: "Wild cards" }).first().click();
    const wild = gm.locator(".sots-wild-dialog");
    await wild.locator("multi-select select").selectOption("warfare");
    await wild.locator("multi-select select").selectOption("sway");
    await wild.locator("button[data-action=ok]").click();
    await expect.poll(() => gm.evaluate((j) => /** @type {any} */ (game).journal.getName(j).getFlag("sots-extras", "wild"), JOURNAL)).toEqual(["warfare", "sway"]);
    await gm.evaluate((j) => /** @type {any} */ (game).journal.getName(j).sheet.close(), JOURNAL);

    // the other adventure, made first so it is the world's first, with its one scene
    await menu(gm, { hook: "getJournalEntryContextOptions", label: "Use as an adventure", id: await gm.evaluate((j) => /** @type {any} */ (game).journal.getName(j).id, OTHER.journal) });
    await expect.poll(() => gm.evaluate((j) => { const e = /** @type {any} */ (game).journal.getName(j); return e.getFlag("sots-extras", "adventure") === e.id; }, OTHER.journal)).toBe(true);
    await gm.evaluate((n) => /** @type {any} */ (game).scenes.getName(n).sheet.render({ force: true }), OTHER.scene);
    await gm.locator("[data-sots-adopt]").selectOption({ label: OTHER.journal });
    await expect(gm.locator(".sots-scene-fields .sots-scene-number input")).toBeVisible();
    await gm.evaluate((n) => /** @type {any} */ (game).scenes.getName(n).sheet.close(), OTHER.scene);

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
    // two lines read aloud typed by hand, the narrator's; the first removed again before saving
    for (const words of ["A first line", "A second line"]) {
      await fields.locator("[data-sots-line=add]").click();
      await fields.locator(".sots-scene-line textarea").last().fill(words);
    }
    await expect(fields.locator(".sots-scene-line select").first()).toHaveValue("");
    await fields.locator(".sots-scene-line").first().locator("[data-sots-line=remove]").click();
    await gm.locator("form:has(.sots-scene-fields) button[type='submit']").first().click();
    await expect.poll(() => gm.evaluate((n) => {
      const a = /** @type {any} */ (game).scenes.getName(n).getFlag("sots-extras", "adventure");
      return { outs: a.outs, ins: a.ins, kind: a.kind, leads: a.leads, lines: a.readaloud.map((/** @type {any} */ l) => [l.text, l.speaker, Boolean(l.key)]) };
    }, SCENES[0])).toEqual({ outs: [2], ins: [], kind: "Hand made", leads: true, lines: [["A second line", "", true]] });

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

    // one dropped from a compendium: the scene takes a copy, and the compendium's stays as it was
    await gm.evaluate(async (name) => {
      const F = /** @type {any} */ (foundry);
      const pack = await F.documents.collections.CompendiumCollection.createCompendium({ type: "Item", label: "sots-extras e2e clues", name: "sots-extras-e2e-clues" });
      const item = await F.documents.Item.create({ name, type: "sots-extras.clue", system: { text: "Made up, and kept." } }, { pack: pack.collection });
      const zone = /** @type {HTMLElement} */ (document.querySelector(".sots-scene-more [data-sots-drop='clues']"));
      const dt = new DataTransfer();
      dt.setData("text/plain", JSON.stringify({ type: "Item", uuid: item.uuid }));
      zone.dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
    }, KEPT);
    await expect(win.locator("[data-sots-drop='clues'] li", { hasText: KEPT })).toBeVisible();
    await expect.poll(() => state(KEPT)).toEqual({ scene: 1, one: true, two: false, folder: 1 });
    expect(await gm.evaluate(async () => (await /** @type {any} */ (game).packs.get("world.sots-extras-e2e-clues").getDocuments()).map((/** @type {any} */ x) => x.system.scene))).toEqual([null]);
    await gm.evaluate((n) => /** @type {any} */ (game).scenes.getName(n).sheet.close(), SCENES[0]);

    // the Scenes sidebar's right-click opens scene two on the scene screen to prepare, though the world's first adventure is
    // the other: the screen now runs this one. The table's scene, the stage and what was visited stay; Make current moves the table
    const ids = await gm.evaluate((names) => names.map((n) => /** @type {any} */ (game).journal.getName(n).id), [JOURNAL, OTHER.journal]);
    expect(await gm.evaluate(() => /** @type {any} */ (game).journal.find((/** @type {any} */ x) => x.getFlag("sots-extras", "adventure") === x.id && x.name.startsWith("sots-extras e2e"))?.name)).toBe(OTHER.journal);
    {
      const table = () => gm.evaluate((j) => {
        const g = /** @type {any} */ (game);
        const id = g.journal.getName(j).id;
        return { scene: g.settings.get("sots-extras", "dashboard")[id]?.scene ?? null, stage: g.settings.get("sots-extras", "stage").n ?? null };
      }, JOURNAL);
      await menu(gm, { hook: "getSceneContextOptions", label: "Open on the scene screen", id: await gm.evaluate((n) => /** @type {any} */ (game).scenes.getName(n).id, SCENES[1]) });
      const screen = gm.locator("#sots-extras-dashboard");
      await expect(screen.locator(".sots-scene-head .sots-dashboard-n")).toHaveText("2");
      await expect(gm.locator("#scene-navigation select[name=adventure]")).toHaveValue(ids[0]);
      await expect(screen.locator(".sots-scene-prep")).toBeVisible();
      await expect(screen.locator(".sots-scene-rail .sots-scene-number input")).toHaveValue("2");
      await gm.screenshot({ path: "aia-tmp/shots/scene-screen-prep.png" });
      expect((await table()).scene).toBeNull();
      await screen.locator("[data-action='makeCurrent']").click();
      await expect(screen.locator(".sots-scene-prep")).toHaveCount(0);
      await expect.poll(table).toEqual({ scene: 2, stage: 2 });
      // the type typed in the cast drawer is written as it changes
      await drawer(gm, "cast");
      await screen.locator(".sots-scene-head input").fill(" Typed  here ");
      await screen.locator(".sots-scene-head input").blur();
      await expect.poll(() => gm.evaluate((n) => /** @type {any} */ (game).scenes.getName(n).getFlag("sots-extras", "adventure").kind, SCENES[1])).toBe("Typed here");
      // a scene with no foes listed still readies a fight, with the heroes; Foundry's tracker begins and ends it
      await screen.locator("[data-action=ready]").click();
      await expect.poll(() => gm.evaluate(() => Boolean(/** @type {any} */ (game).combat))).toBe(true);
      await expect(screen.locator("[data-action=startFight], [data-action=endFight]")).toHaveCount(0);
      await gm.evaluate(() => /** @type {any} */ (game).combat.delete());
      // the picker runs the other adventure, on its own scene, and back to this one where the table left it
      await gm.locator("#scene-navigation select[name=adventure]").selectOption(ids[1]);
      await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "stage").adventure)).toBe(ids[1]);
      await gm.locator("#scene-navigation select[name=adventure]").selectOption(ids[0]);
      await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "stage").adventure)).toBe(ids[0]);
      await expect(screen.locator(".sots-scene-head .sots-dashboard-n")).toHaveText("2");
      // the scene navigation adds a scene to the running adventure, opened to prepare
      await gm.locator("[data-sots-nav=scene]").click();
      await expect(screen.locator(".sots-scene-head .sots-dashboard-n")).toHaveText("3");
      await expect(screen.locator(".sots-scene-prep")).toBeVisible();
      // and begins an adventure by hand: core's dialog names it, and the screen runs it on its title scene, which leads to its first
      await gm.locator("[data-sots-nav=adventure]").click();
      const dialog = gm.locator("dialog.application:has(input[name=name])");
      await dialog.locator("input[name=name]").fill(THIRD);
      await dialog.locator("button[data-action=ok]").click();
      const third = await expect.poll(() => gm.evaluate((n) => /** @type {any} */ (game).journal.getName(n)?.id ?? null, THIRD)).not.toBeNull().then(() => gm.evaluate((n) => /** @type {any} */ (game).journal.getName(n).id, THIRD));
      await expect(gm.locator("#scene-navigation select[name=adventure]")).toHaveValue(third);
      await expect(screen.locator(".sots-scene-head .sots-dashboard-n")).toHaveText("0");
      await expect(screen.locator(".sots-screen-opening-name")).toHaveText(THIRD);
      await drawer(gm, "clues");
      await screen.locator('[data-action=go][data-scene="1"]').click();
      await expect(screen.locator(".sots-scene-head .sots-dashboard-n")).toHaveText("1");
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
