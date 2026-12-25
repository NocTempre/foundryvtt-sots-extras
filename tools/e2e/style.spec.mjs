/**
 * The Style window: a change shows in its preview and nowhere else until it is
 * saved, then on every seat; the fonts it starts with give way to a player's
 * own; a group's colour and icon land in the ability groups; GUMSHOE's own
 * sheets follow; a colour too close to another is warned of; the original
 * comes back whole, and closing lets a change go. The world's own style is
 * put back after. Pictures go to aia-tmp/e2e.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";

const HERO = "sots-extras style hero";
const SHOTS = "aia-tmp/e2e";
/** A cut corner, as the browser gives it back. */
const BEVEL = "superellipse(0)";
/** A round one, by either of its names. */
const ROUND = /^(?:round|superellipse\(1\))$/u;
const KEYS = ["rules", "style", "art", "themeArt"];

/** @typedef {import("@playwright/test").Page} Page */

/** A property as a page has it. */
const onPage = (/** @type {Page} */ page, /** @type {string} */ name) => page.evaluate((n) => getComputedStyle(document.documentElement).getPropertyValue(`--sots-extras-${n}`), name);

const open = (/** @type {Page} */ page) => page.evaluate(async () => {
  const { type: Style } = /** @type {any} */ (game).settings.menus.get("sots-extras.style");
  await new Style().render({ force: true });
});

test("the GM restyles the module for everyone and puts it back", async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  await gm.setViewportSize({ width: 1366, height: 768 });
  const was = await gm.evaluate((keys) => Object.fromEntries(keys.map((k) => [k, /** @type {any} */ (game).settings.get("sots-extras", k)])), KEYS);
  const fonts = await player.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "fonts"));
  const app = gm.locator("#sots-extras-style");
  const tab = async (/** @type {string} */ id) => {
    await app.locator(`[data-tab=${id}]`).click();
    await expect(app.locator(`[data-pane=${id}]`)).toBeVisible();
  };
  const type = async (/** @type {string} */ key, /** @type {string} */ value) => {
    await app.locator(`#sots-style-${key}`).fill(value);
    await app.locator(`#sots-style-${key}`).press("Tab");
  };
  try {
    await gm.evaluate(async (name) => {
      const g = /** @type {any} */ (game);
      const { Actor } = /** @type {any} */ (foundry).documents;
      for (const k of ["rules", "style", "art"]) await g.settings.set("sots-extras", k, k === "rules" ? { tables: { effects: [] } } : {});
      for (const a of g.actors.filter((/** @type {any} */ x) => x.name.startsWith(name))) await a.delete();
      const system = Object.keys(/** @type {any} */ (globalThis).CONFIG.Actor.sheetClasses.pc).find((k) => k.startsWith("investigator."));
      const pc = await Actor.create({ name, type: "pc", ownership: { default: 3 } });
      const theirs = await Actor.create({ name: `${name} GUMSHOE`, type: "pc", flags: { core: { sheetClass: system } } });
      await pc.sheet.render({ force: true, position: { left: 10, top: 10, width: 760, height: 740 } });
      await theirs.sheet.render({ force: true, position: { left: 700, top: 10, width: 640, height: 740 } });
    }, HERO);
    await player.evaluate(async (name) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "fonts", {});
      await g.actors.getName(name).sheet.render({ force: true });
    }, HERO);
    const theirs = gm.locator("[data-inv-theme]").first();
    await expect(theirs).toBeVisible({ timeout: 20_000 });
    await gm.screenshot({ path: `${SHOTS}/style-before.png` });

    await open(gm);
    await expect(app.locator("[data-pane=colours]")).toBeVisible();
    // the whole window fits Foundry's smallest screen, and nothing on its first tab needs a scroll
    const box = await app.boundingBox();
    expect(box && box.y >= 0 && box.y + box.height <= 768).toBe(true);
    const cutOff = (/** @type {string} */ part) => app.locator(part).evaluate((el) => el.scrollHeight - el.clientHeight);
    for (const part of [".sots-style-pane", ".sots-style-preview"]) expect(await cutOff(part), part).toBeLessThanOrEqual(0);
    // the window's own buttons leave the title bar's icons alone
    expect(await app.locator(".window-header [data-action=close]").evaluate((el) => getComputedStyle(el).fontFamily)).toContain("Font Awesome");
    await gm.screenshot({ path: `${SHOTS}/style-colours.png` });
    await expect(app.locator("[data-action=save]")).toBeDisabled();

    // a colour in the preview, and not on the page
    await type("ink-code", "#1f3d5c");
    await expect.poll(() => app.locator(".sots-style-preview").evaluate((el) => getComputedStyle(el).getPropertyValue("--sots-extras-c-ink"))).toBe("#1f3d5c");
    expect(await onPage(gm, "c-ink")).toBe("#6c1f17");
    // a mark brought next to another is warned of
    await type("group-thief-code", "#189ab8");
    await expect(app.locator(".sots-style-warns")).toContainText("Sentinel");
    await app.locator("[data-row=group-thief] [data-action=restore]").click();
    await type("group-thief-code", "#0a5a3a");
    await tab("paper");
    await type("paper-code", "#e6e9ec");
    await gm.screenshot({ path: `${SHOTS}/style-paper.png` });
    await tab("shapes");
    await app.locator("[data-shape=box][data-value=round]").click();
    await expect(app.locator("[data-shape=box][data-value=round]")).toHaveAttribute("aria-pressed", "true");
    await app.locator("[data-shape=window][data-value=cut]").click();
    await type("bend-n", "12");
    await type("gap-n", "10");
    await app.locator("#sots-style-font-hero").selectOption("foundry");
    await expect(app.locator("[data-row=font-hero] [data-action=restore]")).toBeVisible();
    expect(await cutOff(".sots-style-preview")).toBeLessThanOrEqual(0);
    for (const id of ["colours", "paper", "shapes"]) await expect(app.locator(`[data-tab=${id}]`)).toHaveClass(/is-dirty/u);
    await gm.screenshot({ path: `${SHOTS}/style-shapes.png` });
    expect(await onPage(player, "c-paper")).toBe("#ede6da");

    // saved: both seats wear it, open sheets included
    await app.locator("[data-action=save]").click();
    await expect(app.locator("[data-action=save]")).toBeDisabled();
    for (const page of [gm, player]) {
      await expect.poll(() => onPage(page, "c-ink")).toBe("#1f3d5c");
      await expect.poll(() => onPage(page, "c-paper")).toBe("#e6e9ec");
      await expect.poll(() => onPage(page, "shape-round")).toBe("0.875rem");
      await expect.poll(() => onPage(page, "space-8")).toBe("0.625rem");
    }
    const hero = player.locator(".sots-hero:not(.sots-foe)");
    const face = () => hero.locator(".window-content").evaluate((el) => getComputedStyle(el).fontFamily);
    await expect.poll(face).not.toContain("EB Garamond");
    await expect.poll(() => hero.locator(".sots-box").first().evaluate((el) => getComputedStyle(el).borderTopLeftRadius)).toBe("14px");
    // a window's corners are cut, and its frame with them
    expect(await hero.evaluate((el) => [getComputedStyle(el).borderTopLeftRadius, getComputedStyle(el).getPropertyValue("corner-top-left-shape")])).toEqual(["12px", BEVEL]);
    for (const [shape, size, corner] of [["square", "0px", ROUND], ["round", "12px", ROUND], ["cut", "12px", BEVEL]]) {
      await app.locator(`[data-shape=window][data-value=${shape}]`).click();
      if (await app.locator("[data-action=save]").isEnabled()) await app.locator("[data-action=save]").click();
      await expect.poll(() => hero.evaluate((el) => [getComputedStyle(el).borderBottomRightRadius, getComputedStyle(el).getPropertyValue("corner-bottom-right-shape")])).toEqual([size, corner instanceof RegExp ? expect.stringMatching(corner) : corner]);
      await hero.screenshot({ path: `${SHOTS}/corners-${shape}.png` });
    }
    // the player's own font stands over the GM's start
    await player.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "fonts", { all: "book" }));
    await expect.poll(face).toContain("EB Garamond");
    // the group's colour is in the groups' own table, its icon and abilities kept
    const thief = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules").tables.abilityGroups[2]);
    expect([thief.color, thief.icon, thief.abilities.length > 0]).toEqual(["#0a5a3a", "lock-picking", true]);
    // GUMSHOE's own sheet, open all along
    await expect.poll(() => gm.evaluate(() => [...document.querySelectorAll("[data-inv-theme], [data-inv-theme] *")].some((el) => getComputedStyle(el).backgroundColor === "rgb(230, 233, 236)"))).toBe(true);
    await app.locator("[data-action=close]").first().click();
    await expect(app).toHaveCount(0);
    await gm.screenshot({ path: `${SHOTS}/style-after.png` });

    // opened again in the wide spacing, the preview still shows its end
    await open(gm);
    await expect.poll(() => cutOff(".sots-style-preview")).toBeLessThanOrEqual(0);
    // the original comes back whole
    await app.locator("[data-action=restoreAll]").click();
    await expect(app.locator("[data-action=restoreAll]")).toBeDisabled();
    await app.locator("[data-action=save]").click();
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "style"))).toEqual({});
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules").tables)).toEqual({ effects: [] });
    await expect.poll(() => onPage(player, "c-paper")).toBe("#ede6da");
    // and a change that is not saved goes with the window
    await type("ink-code", "#1f3d5c");
    await expect(app.locator("[data-action=save]")).toBeEnabled();
    // closed at once, without Foundry's animation, as other code may
    await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-style").close({ animate: false }));
    await expect(app).toHaveCount(0);
    expect(await onPage(gm, "c-ink")).toBe("#6c1f17");
  } finally {
    await player.evaluate((v) => /** @type {any} */ (game).settings.set("sots-extras", "fonts", v), fonts);
    await gm.evaluate(async ([name, values]) => {
      const g = /** @type {any} */ (game);
      await /** @type {any} */ (foundry).applications.instances.get("sots-extras-style")?.close();
      for (const a of g.actors.filter((/** @type {any} */ x) => x.name.startsWith(name))) await a.delete();
      for (const [k, v] of Object.entries(values)) await g.settings.set("sots-extras", k, v);
    }, /** @type {const} */ ([HERO, was]));
  }
});

test("the window's icon and picture buttons open where the choice is", async ({ gm }) => {
  await open(gm);
  const app = gm.locator("#sots-extras-style");
  try {
    await app.locator("[data-row=foe] [data-action=icon]").click();
    const icons = gm.locator("#sots-extras-icons");
    const tiles = icons.locator(".sots-icons-tile");
    // every icon is there to scroll to, and no row lies over the next
    await expect(tiles.nth(20)).toBeVisible();
    const boxes = await tiles.evaluateAll((els) => els.slice(0, 20).map((el) => el.getBoundingClientRect()).map(({ left, top, bottom }) => ({ left, top, bottom })));
    const under = boxes.find(({ left, top }) => left === boxes[0]?.left && top > (boxes[0]?.top ?? 0));
    expect(under?.top).toBeGreaterThanOrEqual(boxes[0]?.bottom ?? 0);
    const drawn = await tiles.count();
    await icons.locator(".sots-icons-grid").evaluate((el) => {
      el.scrollTop = el.scrollHeight;
    });
    await expect.poll(() => tiles.count()).toBeGreaterThan(drawn);
    // found by name; one that another meaning has is warned of, here and in the row, and can still be used
    await icons.locator("input[type=search]").fill("check mark");
    await tiles.and(gm.locator("[data-icon=check-mark]")).click();
    await expect(icons.locator(".sots-icons-twin")).not.toBeEmpty();
    await gm.screenshot({ path: `${SHOTS}/style-icons.png` });
    await icons.locator("[data-action=use]").click();
    await expect(icons).toHaveCount(0);
    const warned = app.locator("[data-row=foe] .fa-triangle-exclamation");
    await expect(warned).toHaveCount(1);
    await app.locator("[data-restore=foe]").click();
    await expect(warned).toHaveCount(0);
    // a picture of the GM's own comes from Foundry's file browser
    await app.locator("[data-row=foe] [data-action=icon]").click();
    await icons.locator("[data-action=browse]").click();
    const files = gm.locator(".application.file-picker, .application.filepicker, #file-picker").first();
    await expect(files).toBeVisible();
    await gm.evaluate(async () => {
      for (const x of [.../** @type {any} */ (foundry).applications.instances.values()]) if (x instanceof /** @type {any} */ (foundry).applications.apps.FilePicker) await x.close();
    });
    await icons.locator("[data-action=close]").first().click();
    await app.locator("[data-tab=pictures]").click();
    await app.locator("[data-picture=logo] [data-action=art]").click();
    await expect(gm.locator("#sots-extras-picker-logo")).toBeVisible();
    await gm.locator("#sots-extras-picker-logo [data-action=close]").first().click();
  } finally {
    await app.locator("[data-action=close]").first().click();
  }
});
