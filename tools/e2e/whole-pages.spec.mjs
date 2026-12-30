/**
 * Pages that stand whole, asked by someone who never saw the code
 * (tests/antagonist/whole-pages.json): with more in them than anyone drew,
 * made as small as they go on their shortest page, at the screen's lower edge,
 * and with a word half typed. Made-up names; all it made is deleted.
 */
import fs from "node:fs";
import { expect, test, toPageOf } from "./fixtures.mjs";
import { notWhole } from "./whole.mjs";

/** @typedef {import("@playwright/test").Page} Page */
/** @typedef {import("@playwright/test").Locator} Locator */

const NAME = "sots-extras whole pages";
const SHOTS = "aia-tmp/shots/whole-pages";
const SCREEN = { width: 1366, height: 768 };

test.beforeEach(async ({ gm }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  await gm.setViewportSize(SCREEN);
});

test.afterEach(async ({ gm }) => {
  await gm.evaluate(async (name) => {
    const g = /** @type {any} */ (game);
    for (const docs of [g.actors, g.items]) {
      for (const made of docs.filter((/** @type {any} */ x) => x.name.startsWith(name))) {
        await made.sheet?.close({ animate: false });
        await made.delete();
      }
    }
  }, NAME);
});

/** Makes someone with a sheet and opens it. */
const open = (/** @type {Page} */ gm, /** @type {any} */ data) => gm.evaluate(async ([name, made]) => {
  const { effects = 0, ...own } = made;
  const actor = await /** @type {any} */ (foundry).documents.Actor.create({ name, ...own });
  if (effects) await actor.createEmbeddedDocuments("ActiveEffect", Array.from({ length: effects }, (_, i) => ({ name: `Example of a long lasting trouble ${i + 1}`, img: "icons/svg/aura.svg" })));
  await actor.sheet.render({ force: true });
  return actor.id;
}, /** @type {const} */ ([NAME, data]));

/** Moves or sizes an actor's sheet as its user would drag it. */
const drag = (/** @type {Page} */ gm, /** @type {string} */ id, /** @type {any} */ to) => gm.evaluate(([k, position]) => /** @type {any} */ (game).actors.get(k).sheet.setPosition(position), /** @type {const} */ ([id, to]));

/** Checks that a sheet's page stands whole, with all of its window on the screen. */
async function whole(/** @type {Locator} */ sheet, /** @type {string} */ when) {
  await expect.soft.poll(() => sheet.evaluate(notWhole), { message: `${when}: the page stands whole` }).toEqual([]);
  await expect.soft.poll(async () => {
    const box = await sheet.boundingBox();
    return Boolean(box && box.y >= 0 && box.y + box.height <= SCREEN.height + 1);
  }, { message: `${when}: all of the window is on the screen` }).toBe(true);
}

const TOUGH = {
  type: "npc",
  effects: 4,
  system: { stats: { hitThreshold: 4 }, resources: { health: { min: 0, value: 150, max: 150 }, morale: { min: 0, value: 100, max: 100 } } },
  flags: { "sots-extras": { foe: { pools: [{ id: "p", name: "Example pool", value: 40, max: 40 }] } } },
  items: [
    ...["warfare", "sorcery", "sway"].map((ability) => ({ name: `Example ${ability}`, type: "sots-extras.ability", system: { kind: "attack", ability } })),
    ...Array.from({ length: 16 }, (_, i) => ({ name: `Example power ${i + 1}`, type: "sots-extras.ability", system: { kind: "special", cost: i % 4 } })),
  ],
};

test("a tough foe with sixteen specials stands whole, in play and while it is edited", { tag: ["@antagonist.whole-pages.1", "@antagonist.whole-pages.5"] }, async ({ gm }) => {
  const id = await open(gm, TOUGH);
  const sheet = gm.locator(".sots-foe");
  const pen = sheet.locator("[data-action=toggleLock]").first();
  if (await sheet.evaluate((el) => !el.classList.contains("is-locked"))) await pen.click();
  await expect(sheet).toHaveClass(/is-locked/u);
  await sheet.screenshot({ path: `${SHOTS}/foe-play.png` });
  await whole(sheet, "in play");
  await expect.soft(sheet.locator("[data-action=notes]")).toBeInViewport({ ratio: 1 });
  await drag(gm, id, { width: 1, height: 1 });
  await whole(sheet, "in play, as small as it goes");
  await sheet.screenshot({ path: `${SHOTS}/foe-play-small.png` });
  await drag(gm, id, { width: 760, height: "auto" });
  await pen.click();
  await toPageOf(sheet.locator(".sots-foe-attacks"));
  await whole(sheet, "editing");
  const add = sheet.locator("[data-action=addSpecial]");
  await expect(add).toBeInViewport({ ratio: 1 });
  await add.click();
  const rows = sheet.locator(".sots-special");
  await expect(rows).toHaveCount(17);
  await expect.soft(rows.last(), "the new row is in sight").toBeInViewport();
  await sheet.screenshot({ path: `${SHOTS}/foe-edit.png` });
  await drag(gm, id, { width: 1, height: 1 });
  await whole(sheet, "editing, as small as it goes");
  await expect(add).toBeInViewport({ ratio: 1 });
});

const FULL = {
  type: "pc",
  effects: 10,
  flags: { "sots-extras": { sheet: {
    best: Array.from({ length: 6 }, (_, i) => ({ id: `b${i}`, text: `A made-up best thing in life, long enough for two lines, number ${i + 1}` })),
    buckets: Array.from({ length: 6 }, (_, i) => ({ id: `t${i}`, name: `Example pile ${i + 1}`, value: 1, max: 3 })),
    allegiances: Array.from({ length: 14 }, (_, i) => ({ id: `a${i}`, name: `Example guild ${i + 1}`, side: "for", rating: 1, pool: 1 })),
  } } },
};

test("a sheet made small on its shortest page grows for the others, and stays on the screen", { tag: ["@antagonist.whole-pages.3", "@antagonist.whole-pages.4", "@antagonist.whole-pages.6", "@antagonist.whole-pages.7"] }, async ({ gm }) => {
  const id = await open(gm, FULL);
  const sheet = gm.locator(".sots-hero:not(.sots-foe)");
  const turn = (/** @type {string} */ tab) => sheet.locator(`.sots-tabs [data-tab=${tab}]`).click();
  await turn("lifestyle");
  // the window measures its new page a moment after it turns, and is no smaller than the last one until then
  await expect.poll(async () => {
    await drag(gm, id, { width: 1, height: 1 });
    return (await sheet.boundingBox())?.height ?? 0;
  }).toBeLessThan(560);
  await drag(gm, id, { top: SCREEN.height });
  for (const tab of ["general", "inventory", "hero", "abilities", "journal", "general"]) {
    await turn(tab);
    await whole(sheet, tab);
    await sheet.screenshot({ path: `${SHOTS}/hero-${tab}.png` });
  }
  // the last best thing in life is reached by the keyboard, and comes whole into sight
  await turn("hero");
  const last = sheet.locator(".sots-best [data-entry=b5] :is(button, input, textarea)").first();
  await last.focus();
  await expect(last).toBeInViewport();
});

test("a word half typed is kept as the pen is let go or the page turns", { tag: ["@antagonist.whole-pages.10"] }, async ({ gm }) => {
  const id = await open(gm, { type: "npc" });
  const sheet = gm.locator(".sots-foe");
  const pen = sheet.locator("[data-action=toggleLock]").first();
  const kept = () => gm.evaluate((k) => {
    const { gmNotes, resources } = /** @type {any} */ (game).actors.get(k).system;
    return { notes: gmNotes, health: resources?.health?.max };
  }, id);
  if (await sheet.evaluate((el) => el.classList.contains("is-locked"))) await pen.click();
  const notes = sheet.locator("textarea[name='system.gmNotes']");
  await toPageOf(notes);
  await notes.pressSequentially("Made-up and half said");
  await pen.click();
  await expect.poll(kept).toMatchObject({ notes: "Made-up and half said" });
  // in play the notes are read under the same word, and pressed again they give way
  const read = sheet.locator("[data-action=notes]");
  if (await read.getAttribute("aria-pressed") !== "true") await read.click();
  await expect(notes).toHaveValue("Made-up and half said");
  await read.click();
  await expect(notes).toBeHidden();
  await pen.click();
  const health = sheet.locator("[name='system.resources.health.max']");
  await toPageOf(health);
  await health.pressSequentially("7");
  await sheet.locator(".sots-tabs [data-tab=acts]").click();
  await expect.poll(async () => String((await kept()).health)).toMatch(/7/u);
  await expect(sheet.locator(".sots-tabs [data-tab=acts]")).toHaveClass(/active/u);
});

test("an eye has its word, a grey button its reason, and what can be dragged a solid edge", { tag: ["@antagonist.whole-pages.12", "@antagonist.whole-pages.13", "@antagonist.whole-pages.15"] }, async ({ gm }) => {
  const seen = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "foeSeen"));
  const style = gm.locator("#sots-extras-style");
  try {
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "foeSeen", "none"));
    await open(gm, { type: "npc" });
    const eye = gm.locator(".sots-foe [data-action=seen]");
    await toPageOf(eye);
    const word = eye.locator(".sots-foe-seen-word");
    await expect(word).toBeVisible();
    const before = await word.textContent();
    await eye.click();
    await expect(word).not.toHaveText(String(before));

    await gm.evaluate(async (name) => {
      const item = await /** @type {any} */ (foundry).documents.Item.create({ name: `${name} folk`, type: "sots-extras.origin", system: { kind: "ancestry" } });
      await item.sheet.render({ force: true });
    }, NAME);
    await expect(gm.locator(".sots-design-drag")).toHaveCSS("border-top-style", "solid");

    await gm.evaluate(() => {
      const { type: Window } = /** @type {any} */ (game).settings.menus.get("sots-extras.style");
      return new Window().render({ force: true });
    });
    await expect(style.locator("[data-action=save]")).toBeDisabled();
    await expect(style.locator(".sots-style-count")).toContainText("Nothing to save yet.");
    const code = style.locator(".sots-style-code").first();
    const was = await code.inputValue();
    await code.fill("#123456");
    await expect(style.locator("[data-action=save]")).toBeEnabled();
    await expect(style.locator(".sots-style-count")).toContainText("1 change not saved.");
    await code.fill(was);
    await expect(style.locator("[data-action=save]")).toBeDisabled();
    await expect(style.locator(".sots-style-count")).toContainText("Nothing to save yet.");
  } finally {
    await gm.evaluate(async (value) => {
      await /** @type {any} */ (foundry).applications.instances.get("sots-extras-style")?.close({ animate: false });
      await /** @type {any} */ (game).settings.set("sots-extras", "foeSeen", value);
    }, seen);
  }
});
