/**
 * A change redraws only the parts of a window that show it: every other part
 * is the same element in the page before and after, on the hero sheet, the
 * foe sheet and the scene screen.
 */
import { expect, stagePen, test, toPageOf } from "./fixtures.mjs";

const NAME = "sots-extras parts check";

/** @typedef {import("@playwright/test").Page} Page */

/**
 * Marks every part of a window as seen.
 * @param {Page} page
 * @param {string} id
 */
const mark = (page, id) => page.evaluate((i) => {
  for (const el of document.getElementById(i)?.querySelectorAll("[data-application-part]") ?? []) /** @type {any} */ (el).sotsSeen = true;
}, id);

/**
 * The parts drawn since they were marked.
 * @param {Page} page
 * @param {string} id
 */
const redrawn = (page, id) =>
  page.evaluate((i) => [...(document.getElementById(i)?.querySelectorAll("[data-application-part]") ?? [])].filter((el) => !(/** @type {any} */ (el).sotsSeen)).map((el) => String(el.getAttribute("data-application-part"))), id);

/**
 * Opens an actor's sheet.
 * @param {Page} page
 * @param {string} uuid
 * @returns {Promise<string>} the window's id
 */
const open = (page, uuid) => page.evaluate(async (u) => {
  const { sheet } = /** @type {any} */ (await foundry.utils.fromUuid(/** @type {any} */ (u)));
  await sheet.render({ force: true });
  return sheet.element.id;
}, uuid);

test("a change redraws only the parts that show it", async ({ gm }) => {
  const made = await gm.evaluate(async (name) => {
    const Actor = /** @type {any} */ (foundry.documents.Actor);
    // a hero who has advanced has no tally of its first ranks, which a world with the book's numbers would redraw with every rank
    const hero = await Actor.create({ name: `${name} hero`, type: "pc", flags: { "sots-extras": { sheet: { advanceEarned: 1 } } } });
    const foe = await Actor.create({ name: `${name} foe`, type: "npc", system: { resources: { health: { min: -10, max: 8, value: 8 } } } });
    return { hero: hero.uuid, foe: foe.uuid };
  }, NAME);
  try {
    await expect.poll(() => gm.evaluate(async (u) => /** @type {any} */ (await foundry.utils.fromUuid(/** @type {any} */ (u))).items.size, made.hero)).toBeGreaterThan(20);
    const hero = await open(gm, made.hero);
    const sheet = gm.locator(`[id="${hero}"]`);
    const parts = await gm.evaluate(async ([id, uuid]) => ({
      drawn: [...(document.getElementById(id)?.querySelectorAll("[data-application-part]") ?? [])].map((el) => String(el.getAttribute("data-application-part"))),
      listed: Object.keys(/** @type {any} */ (await foundry.utils.fromUuid(/** @type {any} */ (uuid))).sheet.constructor.PARTS),
    }), /** @type {const} */ ([hero, made.hero]));
    expect(parts.drawn, "each part the hero sheet lists is on it").toEqual(expect.arrayContaining(parts.listed));
    expect(parts.drawn, "no part is on it twice").toEqual([...new Set(parts.drawn)]);

    // a rating typed on a General ability: that box alone
    const rating = sheet.locator("[data-application-part=general] [data-field=rating]").first();
    await toPageOf(rating);
    await mark(gm, hero);
    await rating.fill("3");
    await rating.blur();
    await expect.poll(() => redrawn(gm, hero)).toEqual(["general"]);

    // text half typed in one part stays, with its field, while another part is redrawn
    const words = sheet.locator("[name='flags.sots-extras.sheet.adjectives']");
    await mark(gm, hero);
    await toPageOf(words);
    await words.pressSequentially("half a thou");
    await gm.evaluate(async (u) => /** @type {any} */ (await foundry.utils.fromUuid(/** @type {any} */ (u))).setFlag("sots-extras", "sheet.wealth", 4), made.hero);
    await expect(sheet.locator("[name='flags.sots-extras.sheet.wealth']")).toHaveValue("4");
    expect(await redrawn(gm, hero)).toEqual(["lifestyle"]);
    await expect(words).toBeFocused();
    await words.pressSequentially("ght");
    await words.blur();
    await expect.poll(() => gm.evaluate(async (u) => /** @type {any} */ (await foundry.utils.fromUuid(/** @type {any} */ (u))).getFlag("sots-extras", "sheet.adjectives"), made.hero)).toBe("half a thought");

    // turning a page redraws nothing, and the open page stays open through a change
    await expect.poll(() => words.inputValue()).toBe("half a thought");
    await mark(gm, hero);
    await sheet.locator(".sots-tabs [data-tab=inventory]").click();
    await sheet.locator("[data-action=addGear]").click();
    await expect(sheet.locator("[data-gear]")).toHaveCount(1);
    expect(await redrawn(gm, hero)).toEqual(["gear"]);
    await expect(sheet.locator("[data-application-part=gear]")).toBeVisible();
    await expect(sheet.locator("[data-application-part=general]")).toBeHidden();

    // a text the sheet does not keep goes back to what is saved
    const foe = await open(gm, made.foe);
    const other = gm.locator(`[id="${foe}"]`);
    await mark(gm, foe);
    await other.locator("[name='system.resources.health.value']").fill("5");
    await other.locator("[name='system.resources.health.value']").press("Tab");
    await expect.poll(() => gm.evaluate(async (u) => /** @type {any} */ (await foundry.utils.fromUuid(/** @type {any} */ (u))).system.resources.health.value, made.foe)).toBe(5);
    await expect.poll(() => redrawn(gm, foe)).toEqual(["top"]);
    await other.locator("[name='system.notes']").evaluate((el) => {
      /** @type {HTMLTextAreaElement} */ (el).value = "never saved";
    });
    await gm.evaluate(async (u) => /** @type {any} */ (await foundry.utils.fromUuid(/** @type {any} */ (u))).sheet.render(), made.foe);
    await expect(other.locator("[name='system.notes']")).toHaveValue("");
    expect(await redrawn(gm, foe)).toEqual(["top", "notes"]);
  } finally {
    await gm.evaluate(async (uuids) => {
      for (const u of uuids) await /** @type {any} */ (await foundry.utils.fromUuid(/** @type {any} */ (u))).delete();
    }, Object.values(made));
  }
});

test("the scene screen redraws a drawer alone, or what an edit shows in", async ({ gm, player }) => {
  const id = "sots-extras-dashboard";
  const made = await gm.evaluate(async (name) => {
    const g = /** @type {any} */ (game);
    const was = { scene: g.scenes.active?.id ?? null, stage: g.settings.get("sots-extras", "stage"), dashboard: g.settings.get("sots-extras", "dashboard") };
    const book = await /** @type {any} */ (foundry.documents.JournalEntry).create({ name, flags: { "sots-extras": { adventure: true } } });
    const scene = await /** @type {any} */ (foundry.documents.Scene).create({ name: `${name} scene`, tokenVision: false, flags: { "sots-extras": { adventure: { journal: book.id, book: book.id, n: 1, title: `${name} scene`, kind: "", ins: [], outs: [], clues: [], lines: [], sections: { a: { title: "First", note: "", clues: [], sort: 0 } } } } } });
    await scene.activate();
    return { was, scene: scene.uuid, book: book.uuid };
  }, NAME);
  try {
    const dash = gm.locator(`#${id}`);
    // both seats are done drawing the new scene, so leaving it at the end interrupts nothing
    for (const page of [gm, player]) await page.waitForFunction((u) => /** @type {any} */ (globalThis).canvas.ready && /** @type {any} */ (globalThis).canvas.scene?.uuid === u, made.scene);
    await expect(dash.locator(".sots-screen")).toHaveAttribute("data-n", "1", { timeout: 15_000 });
    await expect(dash.locator("[data-application-part=view]")).toBeVisible();
    const pane = (/** @type {string} */ p) => gm.evaluate((x) => /** @type {any} */ (foundry.applications.instances.get("sots-extras-dashboard")).togglePane(x), p);
    if (!(await dash.locator("[data-pane=notes]").isVisible())) await pane("notes");
    await expect(dash.locator("[data-pane=notes]")).toBeVisible();
    await stagePen(gm);
    // another drawer opened is only a drawer shown: nothing is redrawn
    await mark(gm, id);
    await pane("clues");
    await expect(dash.locator("[data-pane=clues]")).toBeVisible();
    await expect(dash.locator("[data-pane=notes]")).toBeHidden();
    expect(await redrawn(gm, id)).toEqual([]);
    await pane("notes");
    // a beat's title typed on its card: the card and the beats' buttons, never a drawer
    const title = dash.locator("[data-beat-field=title]");
    await title.fill("First, renamed");
    await title.blur();
    await expect(dash.locator(".sots-screen-beats")).toContainText("First, renamed");
    const drawn = await redrawn(gm, id);
    for (const part of ["lead", "view"]) expect(drawn).toContain(part);
    for (const still of ["main", "notes", "speaker", "strip", "clues", "handouts"]) expect(drawn).not.toContain(still);
    // a drawer opened in one fight is that fight's: the next one opens clear, and the scene's own comes back after
    const fight = () => gm.evaluate(async () => {
      const c = await /** @type {any} */ (globalThis).CONFIG.Combat.documentClass.create({ active: true });
      await c.startCombat();
      return c.id;
    });
    // whoever Begin brings is in, and the system is done writing to them: it writes to a fight deleted before, too
    const over = async (/** @type {string} */ c) => {
      await expect.poll(() => gm.evaluate((x) => {
        const f = /** @type {any} */ (game).combats.get(x);
        return f.getFlag("sots-extras", "begun") && f.combatants.every((/** @type {any} */ y) => y.system.passingTurnsRemaining > 0);
      }, c)).toBe(true);
      await gm.evaluate((x) => /** @type {any} */ (game).combats.get(x).delete(), c);
    };
    const first = await fight();
    await expect(dash.locator("[data-pane=notes]")).toBeHidden();
    await pane("cast");
    await expect(dash.locator("[data-pane=cast]")).toBeVisible();
    await over(first);
    await expect(dash.locator("[data-pane=notes]")).toBeVisible();
    const second = await fight();
    await expect(dash.locator("[data-pane]:visible")).toHaveCount(0);
    await over(second);
  } finally {
    await gm.evaluate(async (m) => {
      const g = /** @type {any} */ (game);
      for (const c of g.combats.filter((/** @type {any} */ x) => x.started && !x.combatants.size)) await c.delete();
      if (m.was.scene) await g.scenes.get(m.was.scene)?.activate();
      else await g.scenes.active?.update({ active: false });
      await g.settings.set("sots-extras", "stage", m.was.stage);
      await g.settings.set("sots-extras", "dashboard", m.was.dashboard);
    }, made);
    for (const page of [gm, player]) {
      await page.waitForFunction(([u, was]) => {
        const c = /** @type {any} */ (globalThis).canvas;
        return was ? c.ready && c.scene?.uuid !== u : !c.ready && !c.scene;
      }, [made.scene, made.was.scene]);
    }
    await gm.evaluate(async (us) => {
      for (const u of us) await /** @type {any} */ (await foundry.utils.fromUuid(/** @type {any} */ (u)))?.delete();
    }, [made.scene, made.book]);
  }
});
