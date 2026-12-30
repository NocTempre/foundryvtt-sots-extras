/**
 * One header to a window: its picture and its name stand in the title bar,
 * the name typed there and the picture changed there by whoever may edit, and
 * no page says them again. A party's bar is taller, with a scene across it.
 * The last tests are the antagonist's (tests/antagonist/title-bars.json).
 * Made-up names; all it made is deleted.
 */
import fs from "node:fs";
import { each, expect, penOn, test } from "./fixtures.mjs";
import { asParty } from "./made.mjs";

/** @typedef {import("@playwright/test").Page} Page */
/** @typedef {import("@playwright/test").Locator} Locator */

const NAME = "sots-extras title bar";
const SHOTS = "aia-tmp/shots/title-bar";
/** A made-up view of hills over water, drawn here. */
const SCENE = `data:image/svg+xml,${encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="400"><rect width="1200" height="400" fill="#e9c98a"/><circle cx="900" cy="120" r="50" fill="#fff4d0"/><path d="M0 260 200 120 380 240 560 90 800 250 1000 140 1200 230V400H0Z" fill="#5b7f8c"/><path d="M0 300H1200V400H0Z" fill="#2f5563"/></svg>')}`;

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

/** Types a new name in the bar. */
async function types(/** @type {Page} */ gm, /** @type {Locator} */ app, /** @type {string} */ uuid) {
  const name = `${NAME} typed`;
  await field(app).fill(name);
  await gm.keyboard.press("Tab");
  // an origin is saved by its button, as all that is changed in it
  const save = app.locator("button[type=submit]");
  if (await save.count()) await save.click();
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
    expect(await strip(), "the strip is solid").not.toMatch(/\/|rgba|transparent/u);
    expect(await bar(app).evaluate((el) => getComputedStyle(el).backgroundImage)).toContain("data:image/svg+xml");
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
  await expect(app.locator(".window-header > .title")).toBeVisible();
  // Foundry watches the page's headings a moment after it opens, and fails where the window has gone by then
  await gm.waitForTimeout(500);
  expect(await again(app)).toEqual([]);
  await app.screenshot({ path: `${SHOTS}/journal.png` });
  await penOn(app);
  await app.locator(".window-header input.title").fill(`${NAME} typed`);
  await gm.keyboard.press("Tab");
  await expect.poll(() => nameOf(gm, uuid)).toBe(`${NAME} typed`);
  // the new name draws the page again, and Foundry looks at its headings again
  await gm.waitForTimeout(500);
});

test("a name half typed is kept when the window is closed, and an emptied one comes back", { tag: ["@antagonist.title-bars.2", "@antagonist.title-bars.8"] }, async ({ gm }) => {
  for (const [kind, type] of /** @type {const} */ ([["Actor", "npc"], ["Item", "sots-extras.clue"]])) {
    const { uuid, window } = await open(gm, kind, { type });
    const app = gm.locator(`[id="${window}"]`);
    if (!await field(app).count()) await app.locator(".window-header [aria-pressed]").first().click();
    for (const blank of ["", "   "]) {
      await field(app).fill(blank);
      await gm.keyboard.press("Tab");
      await expect(field(app)).toHaveValue(NAME);
    }
    const marks = `${NAME} <b>"salt" & rope</b>`;
    await field(app).fill(marks);
    await gm.keyboard.press("Enter");
    await expect.poll(() => nameOf(gm, uuid)).toBe(marks);
    await expect(app).toBeVisible();
    await expect(field(app)).toHaveValue(marks);
    await field(app).fill(`${NAME} on closing`);
    await app.locator(".window-header [data-action=close]").click();
    await expect(app).toHaveCount(0);
    expect(await nameOf(gm, uuid)).toBe(`${NAME} on closing`);
  }
});

test("a very long name leaves every button of the bar in sight, and some bare bar to move the window by", { tag: ["@antagonist.title-bars.4", "@antagonist.title-bars.5"] }, async ({ gm }) => {
  const long = `${NAME} ${"unbroken".repeat(14)}`;
  for (const [kind, type] of /** @type {const} */ ([["Actor", "npc"], ["Actor", "pc"], ["Item", "sots-extras.clue"]])) {
    const { window } = await open(gm, kind, { type, name: long });
    const app = gm.locator(`[id="${window}"]`);
    for (const turned of [false, true]) {
      const pen = app.locator(".window-header [aria-pressed]").first();
      if (turned && await pen.count()) await pen.click();
      for (const button of await each(bar(app).locator("button.header-control:visible"))) await expect(button).toBeInViewport({ ratio: 1 });
      const room = await bar(app).evaluate((el) => {
        const name = /** @type {Element} */ (el.querySelector(".sots-bar")).getBoundingClientRect();
        const first = Math.min(...[...el.querySelectorAll(".header-control")].map((x) => x.getBoundingClientRect()).filter((x) => x.width).map((x) => x.left));
        return Math.round(first - name.right);
      });
      expect(room).toBeGreaterThanOrEqual(24);
    }
    const was = await app.boundingBox();
    const name = await bar(app).locator(".sots-bar").boundingBox();
    if (!was || !name) throw new Error("the window has gone");
    await gm.mouse.move(name.x + name.width + 12, name.y + name.height / 2);
    await gm.mouse.down();
    await gm.mouse.move(name.x + name.width - 28, name.y + name.height / 2 + 5, { steps: 4 });
    await gm.mouse.up();
    await expect.poll(async () => (await app.boundingBox())?.x).toBeLessThan(was.x - 20);
    await app.locator(".window-header [data-action=close]").click();
  }
});

test("a player who may only look at a foe or a clue reads the name and is offered no change", { tag: ["@antagonist.title-bars.6"] }, async ({ gm, player }) => {
  for (const [kind, type] of /** @type {const} */ ([["Actor", "npc"], ["Item", "sots-extras.clue"]])) {
    const { uuid } = await open(gm, kind, { type, ownership: { default: 2 } });
    await player.waitForFunction((u) => /** @type {any} */ (globalThis).fromUuidSync(u), uuid);
    const window = await player.evaluate(async (u) => {
      const { sheet } = /** @type {any} */ (globalThis).fromUuidSync(u);
      await sheet.render({ force: true });
      return String(sheet.id);
    }, uuid);
    const app = player.locator(`[id="${window}"]`);
    await expect(bar(app).locator("b.sots-bar-name")).toHaveText(NAME);
    await expect(bar(app).locator(".sots-bar :is(input, button)")).toHaveCount(0);
    await app.locator(".window-header [data-action=close]").click();
  }
});

test("a name half typed outlives another's change, and each part of the bar is reached by keyboard", { tag: ["@antagonist.title-bars.7", "@antagonist.title-bars.11"] }, async ({ gm }) => {
  const { uuid, window } = await open(gm, "Actor", { type: "npc" });
  const app = gm.locator(`[id="${window}"]`);
  if (!await field(app).count()) await app.locator("[data-action=toggleLock]").first().click();
  await field(app).fill(`${NAME} half`);
  await gm.evaluate((u) => /** @type {any} */ (globalThis).fromUuidSync(u).update({ "system.stats.armor": 3 }), uuid);
  await expect(field(app)).toBeFocused();
  await gm.keyboard.type(" typed");
  await gm.keyboard.press("Tab");
  await expect.poll(() => nameOf(gm, uuid)).toBe(`${NAME} half typed`);
  await field(app).focus();
  await gm.keyboard.press("Shift+Tab");
  await expect(bar(app).locator("button.sots-bar-picture")).toBeFocused();
  await gm.keyboard.press("Enter");
  const picker = gm.locator("[id^=sots-extras-picker-]");
  await expect(picker).toBeVisible();
  await picker.locator(".window-header [data-action=close]").click();
});

/** Something made a while ago: its window opens to be read. */
const old = (/** @type {Page} */ gm, /** @type {string} */ window) => gm.evaluate(async (id) => {
  const app = /** @type {any} */ (foundry).applications.instances.get(id);
  await app.close({ animate: false });
  app.document._stats.createdTime = 0;
  await app.render({ force: true });
}, window);

test("what was only just made opens with the pen on, and anything else with it off, all of it to be read", async ({ gm }) => {
  for (const [kind, data] of /** @type {const} */ ([
    ["Item", { type: "sots-extras.ability", system: { kind: "special", uses: { most: 2, back: "scene" } } }],
    ["Item", { type: "sots-extras.clue" }],
    ["Item", { type: "sots-extras.origin", system: { kind: "ancestry" } }],
    ["JournalEntry", { pages: [{ name: "Example page", type: "text", text: { content: "<p>Example words.</p>" } }] }],
  ])) {
    const { window } = await open(gm, kind, data);
    const app = gm.locator(`[id="${window}"]`);
    const pen = bar(app).locator("[aria-pressed]");
    await expect(pen).toHaveAttribute("aria-pressed", "true");
    await expect(bar(app).locator("input:enabled")).toHaveCount(1);
    await gm.waitForTimeout(500);
    await old(gm, window);
    await expect(pen).toHaveAttribute("aria-pressed", "false");
    await expect(bar(app).locator("input:enabled")).toHaveCount(0);
    const left = await app.locator(".window-content").evaluate((el) => [...el.querySelectorAll("[name^='system.'], [name^='own.'], [name^='piece.'], [name=note], [name=kind], [data-action=editPage], [data-action=createPage]")].filter((x) => !(/** @type {any} */ (x).disabled) && x.checkVisibility()).map((x) => x.outerHTML.slice(0, 90)));
    expect(left, "nothing on the page can be changed").toEqual([]);
    await gm.waitForTimeout(500);
    await gm.evaluate((id) => /** @type {any} */ (foundry).applications.instances.get(id).close({ animate: false }), window);
  }
});

test("a use is spent with the pen off, and a design changed before the pen went off can still be saved", async ({ gm }) => {
  const special = await open(gm, "Item", { type: "sots-extras.ability", system: { kind: "special", uses: { most: 2, back: "scene" } } });
  const card = gm.locator(`[id="${special.window}"]`);
  await bar(card).locator("[aria-pressed]").click();
  await card.locator("[data-action=uses]").nth(1).click();
  await expect(card.locator(".sots-use-dots .sots-pip:not(.is-used)")).toHaveCount(1);

  const { uuid, window } = await open(gm, "Item", { type: "sots-extras.origin", system: { kind: "ancestry" } });
  const app = gm.locator(`[id="${window}"]`);
  await field(app).fill(`${NAME} typed`);
  await bar(app).locator("[aria-pressed]").click();
  await expect(bar(app).locator("b.sots-bar-name")).toHaveText(`${NAME} typed`);
  await app.locator("button[type=submit]").click();
  await expect.poll(() => nameOf(gm, uuid)).toBe(`${NAME} typed`);
  await expect(app.locator("button[type=submit]")).toHaveCount(0);
});

test("with the pen off a name is only bar, which moves the window; with it on, a framed field", async ({ gm }) => {
  const hero = await open(gm, "Actor", { type: "pc" });
  const foe = await open(gm, "Actor", { type: "npc" });
  const ability = await open(gm, "Item", { type: "sots-extras.ability", system: { kind: "attack" } });
  const clue = await open(gm, "Item", { type: "sots-extras.clue" });
  const origin = await open(gm, "Item", { type: "sots-extras.origin", system: { kind: "ancestry" } });
  const journal = await open(gm, "JournalEntry", { pages: [{ name: "Example page", type: "text", text: { content: "<p>Example words.</p>" } }] });
  const leave = await asParty(gm, [hero.uuid.split(".")[1]]);
  try {
    const party = await gm.evaluate(async () => {
      const g = /** @type {any} */ (game);
      const { sheet } = g.actors.get(g.settings.get("sots-extras", "party"));
      await sheet.render({ force: true });
      return String(sheet.id);
    });
    for (const [what, window] of /** @type {const} */ ([["hero", hero.window], ["foe", foe.window], ["party", party], ["ability", ability.window], ["clue", clue.window], ["origin", origin.window], ["journal", journal.window]])) {
      const app = gm.locator(`[id="${window}"]`);
      await gm.evaluate((id) => /** @type {any} */ (foundry).applications.instances.get(id).bringToFront(), window);
      const pen = bar(app).locator("[aria-pressed]").first();
      const typed = bar(app).locator("input:is(.sots-bar-name, .title):enabled");
      if (await typed.count()) await pen.click();
      const plain = bar(app).locator(":is(b.sots-bar-name, input.title:disabled)");
      await expect(plain).toBeVisible();
      await expect(typed).toHaveCount(0);
      await gm.mouse.move(5, 5);
      await app.screenshot({ path: `${SHOTS}/${what}-pen-off.png` });

      // taken by its name, the window goes along
      const [was, name] = [await app.boundingBox(), await plain.boundingBox()];
      if (!was || !name) throw new Error("the window has gone");
      const from = { x: name.x + name.width / 2, y: name.y + name.height / 2 };
      const by = { x: was.x > 200 ? -60 : 60, y: 15 };
      await gm.mouse.move(from.x, from.y);
      await gm.mouse.down();
      await gm.mouse.move(from.x + by.x, from.y + by.y, { steps: 6 });
      await gm.mouse.up();
      await expect.poll(async () => Math.round(((await app.boundingBox())?.x ?? 0) - was.x), `${what} moves by its name`).toBe(by.x);

      await pen.click();
      const framed = await typed.evaluate((el) => {
        const { borderTopWidth, borderLeftWidth, borderTopColor, color } = getComputedStyle(el);
        return [Number.parseFloat(borderTopWidth) >= 1, Number.parseFloat(borderLeftWidth) >= 1, borderTopColor === color];
      });
      expect(framed, `${what}'s name has a frame while it can be typed`).toEqual([true, true, true]);
      // and dragging in it picks letters, not the window
      const stood = await app.boundingBox();
      const box = await typed.boundingBox();
      if (!box) throw new Error("the field has gone");
      await gm.mouse.move(box.x + 12, box.y + box.height / 2);
      await gm.mouse.down();
      await gm.mouse.move(box.x + 72, box.y + box.height / 2, { steps: 4 });
      await gm.mouse.up();
      expect(await app.boundingBox()).toEqual(stood);
      await gm.mouse.move(5, 5);
      await app.screenshot({ path: `${SHOTS}/${what}-pen-on.png` });
      await pen.click();
    }
  } finally {
    await gm.evaluate(() => {
      const g = /** @type {any} */ (game);
      return g.actors.get(g.settings.get("sots-extras", "party"))?.sheet.close({ animate: false });
    });
    await leave();
  }
});
