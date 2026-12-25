/**
 * One header to a window: its picture and its name stand in the title bar,
 * the name typed there and the picture changed there by whoever may edit, and
 * no page says them again. A party's bar is taller, with a scene across it.
 * Made-up names; all it made is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { asParty } from "./made.mjs";

/** @typedef {import("@playwright/test").Page} Page */
/** @typedef {import("@playwright/test").Locator} Locator */

const NAME = "sots-extras title bar";
const SHOTS = "aia-tmp/shots/title-bar";
const SCENE = "icons/svg/temple.svg";

const clear = (/** @type {Page} */ gm) => gm.evaluate(async (name) => {
  const g = /** @type {any} */ (game);
  for (const docs of [g.actors, g.items, g.journal]) {
    for (const made of docs.filter((/** @type {any} */ x) => x.name.startsWith(name))) {
      await made.sheet?.close({ animate: false });
      await made.delete();
    }
  }
}, NAME);

test.beforeEach(async ({ gm }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  await gm.setViewportSize({ width: 1366, height: 768 });
  await clear(gm);
});
test.afterEach(({ gm }) => clear(gm));

/** Makes something with a window and opens it. */
const open = (/** @type {Page} */ gm, /** @type {"Actor"|"Item"|"JournalEntry"} */ kind, /** @type {any} */ data) => gm.evaluate(async ([type, name, made]) => {
  const doc = await /** @type {any} */ (foundry).documents[type].create({ name, ...made });
  await doc.sheet.render({ force: true });
  return { uuid: String(doc.uuid), window: String(doc.sheet.id) };
}, /** @type {const} */ ([kind, NAME, data]));

const nameOf = (/** @type {Page} */ gm, /** @type {string} */ uuid) => gm.evaluate((u) => /** @type {any} */ (globalThis).fromUuidSync(u)?.name, uuid);
const bar = (/** @type {Locator} */ app) => app.locator(".window-header");
const field = (/** @type {Locator} */ app) => bar(app).locator("input.sots-bar-name");

/** Where a window's page says its name again. */
const again = (/** @type {Locator} */ app, name = NAME) => app.locator(".window-content").evaluate((el, said) => [...el.querySelectorAll("h1, h2, h3, header, b, input")].filter((x) => x.checkVisibility() && (x instanceof HTMLInputElement ? x.value : x.textContent).trim() === said).map((x) => x.outerHTML.slice(0, 80)), name);

/** Types a new name in the bar, and an empty one, which is not taken. */
async function types(/** @type {Page} */ gm, /** @type {Locator} */ app, /** @type {string} */ uuid) {
  const name = `${NAME} typed`;
  await field(app).fill(name);
  await gm.keyboard.press("Tab");
  await expect.poll(() => nameOf(gm, uuid)).toBe(name);
  await expect(field(app)).toHaveValue(name);
  expect(await again(app, name)).toEqual([]);
}

for (const [what, data] of /** @type {const} */ ([
  ["hero", { type: "pc" }],
  ["foe", { type: "npc" }],
  ["ability", { type: "sots-extras.ability", system: { kind: "attack" } }],
  ["clue", { type: "sots-extras.clue" }],
  ["origin", { type: "sots-extras.origin", system: { kind: "ancestry" } }],
])) {
  test(`the ${what}'s name is typed in its title bar and said nowhere else`, async ({ gm }) => {
    const { uuid, window } = await open(gm, ["hero", "foe"].includes(what) ? "Actor" : "Item", data);
    const app = gm.locator(`[id="${window}"]`);
    if (!await field(app).count()) await app.locator(".window-header [aria-pressed]").first().click();
    await expect(field(app)).toHaveValue(NAME);
    expect(await again(app)).toEqual([]);
    const was = await app.boundingBox();
    await types(gm, app, uuid);
    await app.screenshot({ path: `${SHOTS}/${what}.png` });
    // a press in the field moves and folds nothing
    await field(app).dblclick();
    await expect(app).not.toHaveClass(/minimi[sz]/u);
    expect(await app.boundingBox()).toEqual(was);
  });
}

test("a foe's picture is changed in its title bar while it is edited, and only seen there in play", async ({ gm }) => {
  const { window } = await open(gm, "Actor", { type: "npc", img: "icons/svg/skull.svg" });
  const app = gm.locator(`[id="${window}"]`);
  const pen = app.locator("[data-action=toggleLock]").first();
  if (await app.evaluate((el) => el.classList.contains("is-locked"))) await pen.click();
  await bar(app).locator("button.sots-bar-picture").click();
  const picker = gm.locator("[id^=sots-extras-picker-]");
  await expect(picker.locator(".window-header .sots-bar-who")).toContainText(NAME);
  await picker.locator(".window-header [data-action=close]").click();
  await pen.click();
  await expect(bar(app).locator("b.sots-bar-name")).toHaveText(NAME);
  await expect(bar(app).locator("button.sots-bar-picture")).toHaveCount(0);
  await expect(bar(app).locator(".sots-bar-picture img")).toHaveAttribute("src", "icons/svg/skull.svg");
  await app.screenshot({ path: `${SHOTS}/foe-play.png` });
});

test("a party's bar is taller, takes a scene from its menu and lets it go, with the name on a solid strip", async ({ gm }) => {
  const hero = await open(gm, "Actor", { type: "pc" });
  const leave = await asParty(gm, [hero.uuid.split(".")[1]]);
  try {
    await gm.evaluate(() => {
      const g = /** @type {any} */ (game);
      return g.actors.get(g.settings.get("sots-extras", "party")).sheet.render({ force: true });
    });
    const app = gm.locator(".sots-party");
    const high = async () => Math.round((await bar(app).boundingBox())?.height ?? 0);
    const strip = () => bar(app).locator(".sots-bar").evaluate((el) => getComputedStyle(el).backgroundColor);
    await expect(app).toHaveClass(/has-scene-bar/u);
    const plain = await high();
    expect(plain).toBeGreaterThan(Math.round((await gm.locator(`[id="${hero.window}"] .window-header`).boundingBox())?.height ?? 0));
    await app.screenshot({ path: `${SHOTS}/party-plain.png` });

    const menu = async (/** @type {RegExp} */ row) => {
      await bar(app).locator("[data-action=toggleControls]").click();
      await gm.locator("#context-menu li, .controls-dropdown li, .controls-dropdown button").filter({ hasText: row }).first().click();
    };
    await menu(/scene/iu);
    const picker = gm.locator("[id^=sots-extras-picker-scene-]");
    await expect(picker).toBeVisible();
    await picker.locator(".window-header [data-action=close]").click();
    // what a pick saves
    await gm.evaluate((src) => {
      const g = /** @type {any} */ (game);
      return g.actors.get(g.settings.get("sots-extras", "party")).setFlag("sots-extras", "scene", src);
    }, SCENE);
    await expect.poll(high).toBeGreaterThan(plain);
    expect(await strip(), "the strip is solid").toMatch(/^rgb\(/u);
    expect(await bar(app).evaluate((el) => getComputedStyle(el).backgroundImage)).toContain(SCENE);
    await app.screenshot({ path: `${SHOTS}/party-scene.png` });
    await menu(/(?:take|remove|without|no).*scene/iu);
    await expect.poll(high).toBe(plain);
    await expect(app).not.toHaveClass(/has-scene(?:\s|$)/u);
  } finally {
    await gm.evaluate(async () => {
      const g = /** @type {any} */ (game);
      const party = g.actors.get(g.settings.get("sots-extras", "party"));
      await party?.sheet.close({ animate: false });
      await party?.unsetFlag("sots-extras", "scene");
    });
    await leave();
  }
});

test("a journal says its name once, in its title bar", async ({ gm }) => {
  const { uuid, window } = await open(gm, "JournalEntry", { pages: [{ name: "Example page", type: "text", text: { content: "<p>Example words.</p>" } }] });
  const app = gm.locator(`[id="${window}"]`);
  await expect(app.locator(`.window-header > .title`)).toBeVisible();
  expect(await again(app)).toEqual([]);
  await app.screenshot({ path: `${SHOTS}/journal.png` });
  const name = app.locator(".window-header input.title");
  if (await name.count()) {
    await name.fill(`${NAME} typed`);
    await gm.keyboard.press("Tab");
    await expect.poll(() => nameOf(gm, uuid)).toBe(`${NAME} typed`);
  }
});
