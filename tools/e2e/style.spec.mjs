/**
 * The Style window: a change shows in its preview and nowhere else until it is
 * saved, then on every seat; the fonts it starts with give way to a player's
 * own; a change to a shipped style is saved as a table of the GM's own, which
 * can be dropped in the socket; GUMSHOE's own sheets follow; a colour too
 * close to another is warned of; ours comes back whole, and closing lets a
 * change go. The world's own style is put back after. Pictures go to aia-tmp/e2e.
 */
import fs from "node:fs";
import { closeDetached, detached, expect, test } from "./fixtures.mjs";

const HERO = "sots-extras style hero";
const SHOTS = "aia-tmp/e2e";
/** A cut corner, as the browser gives it back. */
const BEVEL = "superellipse(0)";
/** A round one, by either of its names. */
const ROUND = /^(?:round|superellipse\(1\))$/u;
const KEYS = ["rules", "style", "art", "themeArt"];

/** @typedef {import("@playwright/test").Page} Page */

/** Every style's table in the world, by its id. */
const tablesOf = (/** @type {Page} */ page) => page.evaluate(() => /** @type {any} */ (game).tables.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "table") === "style").map((/** @type {any} */ x) => x.id));

/** Deletes the styles a test made. */
const clear = async (/** @type {Page} */ gm, /** @type {string[]} */ had) => {
  const made = (await tablesOf(gm)).filter((/** @type {string} */ id) => !had.includes(id));
  await gm.evaluate((ids) => /** @type {any} */ (foundry).documents.RollTable.deleteDocuments(ids), made);
};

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
  const had = await tablesOf(gm);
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
    await tab("paper");
    expect(await cutOff(".sots-style-pane")).toBeLessThanOrEqual(0);
    await type("ink-code", "#1f3d5c");
    await expect.poll(() => app.locator(".sots-style-preview").evaluate((el) => getComputedStyle(el).getPropertyValue("--sots-extras-c-ink"))).toBe("#1f3d5c");
    expect(await onPage(gm, "c-ink")).toBe("#6c1f17");
    // a mark brought next to another is warned of
    await tab("colours");
    await type("group-thief-code", "#189ab8");
    await expect(app.locator(".sots-style-warns")).toContainText("Sentinel");
    await app.locator("[data-row=group-thief] [data-action=restore]").click();
    await type("group-thief-code", "#0a5a3a");
    // the Adventure board's marks and frames have a tab, which shows whole
    await tab("board");
    await app.locator("[data-shape=cardClue][data-value=oneSquare]").click();
    expect(await cutOff(".sots-style-pane")).toBeLessThanOrEqual(0);
    await gm.screenshot({ path: "aia-tmp/shots/style-board.png" });
    await expect(app.locator("[data-tab=board]")).toHaveClass(/is-dirty/u);
    await app.locator("[data-row=cardClue] [data-action=restore]").click();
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
    // the group's colour is in the style alone, which is named after the one it began as
    const mine = await gm.evaluate(() => {
      const g = /** @type {any} */ (game);
      const doc = g.tables.get(g.settings.get("sots-extras", "style").used);
      return { name: doc.name, says: Object.fromEntries(doc.results.contents.map((/** @type {any} */ r) => [r.name, r.description])), groups: g.settings.get("sots-extras", "rules").tables.abilityGroups };
    });
    expect([mine.name, mine.says["group-thief"], mine.says.ink, mine.says["font-hero"], mine.groups]).toEqual(["Swords of the Serpentine, changed", "#0a5a3a", "#1f3d5c", "foundry", undefined]);
    expect("health" in mine.says).toBe(false);
    // GUMSHOE's own sheet, open all along
    await expect.poll(() => gm.evaluate(() => [...document.querySelectorAll("[data-inv-theme], [data-inv-theme] *")].some((el) => getComputedStyle(el).backgroundColor === "rgb(230, 233, 236)"))).toBe(true);
    await app.locator("[data-action=close]").first().click();
    await expect(app).toHaveCount(0);
    await gm.screenshot({ path: `${SHOTS}/style-after.png` });

    // opened again in the wide spacing, the preview still shows its end
    await open(gm);
    await expect.poll(() => cutOff(".sots-style-preview")).toBeLessThanOrEqual(0);
    // ours put back in the socket comes back whole
    await app.locator("#sots-style-put-").click();
    await expect(app.locator(".sots-style-worn")).toHaveText("Swords of the Serpentine");
    await app.locator("[data-action=save]").click();
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "style"))).toEqual({ used: "" });
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules").tables)).toEqual({ effects: [] });
    await expect.poll(() => onPage(player, "c-paper")).toBe("#ede6da");
    // and a change that is not saved goes with the window
    await tab("paper");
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
    await clear(gm, had);
  }
});

test("a style is an object: the plain one is worn from the socket, a table is dropped in, renamed, opened from Foundry's list and deleted", { tag: ["@antagonist.styles.1", "@antagonist.styles.2", "@antagonist.styles.5", "@antagonist.styles.8", "@antagonist.styles.10", "@antagonist.styles.12", "@antagonist.styles.17", "@antagonist.styles.20"] }, async ({ gm, player }) => {
  await gm.setViewportSize({ width: 1366, height: 768 });
  const was = await gm.evaluate(() => Object.fromEntries(["style", "art"].map((k) => [k, /** @type {any} */ (game).settings.get("sots-extras", k)])));
  const had = await tablesOf(gm);
  const app = gm.locator("#sots-extras-style");
  const worn = app.locator(".sots-style-worn");
  const save = async () => {
    await app.locator("[data-action=save]").click();
    await expect(app.locator("[data-action=save]")).toBeDisabled();
  };
  const used = () => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "style").used);
  try {
    await gm.evaluate(async (name) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "style", {});
      await g.settings.set("sots-extras", "art", { paper: "icons/svg/book.svg" });
      const hero = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc", ownership: { default: 3 } });
      await hero.sheet.render({ force: true, position: { left: 10, top: 10, width: 760, height: 740 } });
    }, HERO);
    await player.evaluate((name) => /** @type {any} */ (game).actors.getName(name).sheet.render({ force: true }), HERO);

    // the plain one shows in the preview, and on the page once saved, with no table made for it
    await open(gm);
    await expect(worn).toHaveText("Swords of the Serpentine");
    const paper = () => player.evaluate(() => document.body.dataset.sotsExtrasArtPaper ?? "");
    await expect.poll(paper).toBe("1");
    // by the keyboard, which stays among the styles
    await app.locator("#sots-style-put-foundry").focus();
    await gm.keyboard.press("Enter");
    await expect(worn).toHaveText("Foundry default");
    await expect(app.locator("#sots-style-put-")).toBeFocused();
    await expect(app.locator(".sots-style-count")).toHaveText("“Foundry default” is not in use yet: save to give it to everyone.");
    expect(await onPage(gm, "c-paper")).toBe("#ede6da");
    await expect(app.locator(".is-changed")).toHaveCount(0);
    await gm.screenshot({ path: `${SHOTS}/style-socket.png` });
    await save();
    for (const page of [gm, player]) await expect.poll(() => onPage(page, "c-paper")).toBe("#0b0a13");
    expect(await tablesOf(gm)).toEqual(had);
    // the book's paper is not under the plain look, and is not lost
    await expect.poll(paper).toBe("");
    await app.locator("[data-tab=pictures]").click();
    await expect(app.locator("[data-picture=paper] img")).toHaveCount(1);
    await expect(app.locator("[data-pane=pictures]")).toContainText("These belong to the world");
    await app.locator("[data-tab=paper]").click();
    // only a token keeps its colour, lighter where the dark asks for it; the accents are Foundry's yellow
    for (const [token, color] of [["health", "#da594f"], ["wealth", "#c4ad2f"]]) {
      expect(await onPage(player, `pip-${token}`)).toBe(color);
      expect(await onPage(player, `c-${token}`)).toBe("#efe6d8");
    }
    expect([await onPage(player, "c-link"), await onPage(player, "c-turn")]).toEqual(["#ee9b3a", "#ee9b3a"]);
    // and the letters are Foundry's in size, weight and case
    const letters = (/** @type {string} */ of) => player.locator(`.sots-hero:not(.sots-foe) ${of}`).first().evaluate((el) => {
      const { fontFamily, fontSize, fontWeight, fontVariantCaps, textTransform, letterSpacing } = getComputedStyle(el);
      return [fontFamily.startsWith("Signika"), fontSize, fontWeight, fontVariantCaps, textTransform, letterSpacing];
    });
    expect(await letters(".sots-tabs a")).toEqual([true, "14px", "400", "normal", "none", "normal"]);
    expect(await letters(".window-header :is(.sots-bar-name, .title, .window-title)")).toEqual([true, "13px", "400", "normal", "none", "normal"]);
    await player.locator(".sots-hero:not(.sots-foe)").screenshot({ path: `${SHOTS}/style-plain-hero.png` });

    // changed, it is a table of the GM's own; the shipped one is as it was
    await app.locator("#sots-style-ink-code").fill("#5d142b");
    await app.locator("#sots-style-ink-code").press("Tab");
    await expect(app.locator(".sots-style-count")).toContainText("Saving makes a style of your own");
    await save();
    await app.locator("#sots-style-name").fill("Winter court");
    await save();
    const id = String(await used());
    // a name another style has gets a number
    await app.locator("#sots-style-name").fill("Foundry default");
    await save();
    await expect(app.locator("#sots-style-name")).toHaveValue("Foundry default 2");
    await app.locator("#sots-style-name").fill("   ");
    await expect(app.locator("[data-action=save]")).toBeDisabled();
    await app.locator("#sots-style-name").fill("Winter court");
    await save();
    expect(await gm.evaluate((x) => /** @type {any} */ (game).tables.get(x).name, id)).toBe("Winter court");
    // every seat wears it, and no player finds it in the list
    await expect.poll(() => onPage(player, "c-ink")).toBe("#5d142b");
    expect(await player.evaluate((x) => /** @type {any} */ (game).tables.get(x)?.visible ?? "gone", id)).toBe(false);
    await app.locator("#sots-style-put-foundry").click();
    await expect(app.locator("#sots-style-ink-code")).toHaveValue("#efe6d8");

    // dropped from Foundry's own list; a table that is no style is turned away
    const drop = (/** @type {string} */ uuid) => worn.evaluate((el, x) => {
      const dataTransfer = new DataTransfer();
      dataTransfer.setData("text/plain", JSON.stringify({ type: "RollTable", uuid: x }));
      el.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer }));
    }, uuid);
    const other = await gm.evaluate(async () => (await /** @type {any} */ (foundry).documents.RollTable.create({ name: "sots-extras style other" })).uuid);
    await drop(other);
    await expect(gm.locator("#notifications")).toContainText("Only one of this world's styles goes in here");
    await expect(worn).toHaveText("Foundry default");
    await drop(`RollTable.${id}`);
    await expect(app.locator("#sots-style-name")).toHaveValue("Winter court");
    await app.locator("[data-action=close]").first().click();
    await expect(app).toHaveCount(0);

    // a copy made in Foundry opens in the Style window, in its socket
    const copy = await gm.evaluate(async (x) => {
      const doc = await /** @type {any} */ (game).tables.get(x).clone({ name: "Summer court" }, { save: true });
      await doc.sheet.render({ force: true });
      return doc.id;
    }, id);
    await expect(app.locator("#sots-style-name")).toHaveValue("Summer court");
    await app.locator("[data-tab=paper]").click();
    await expect(app.locator("#sots-style-ink-code")).toHaveValue("#5d142b");
    expect(await used()).toBe(id);
    await save();
    expect(await used()).toBe(copy);
    // what another GM changes comes in beside what is changed here
    const ground = app.locator("#sots-style-paper-code");
    await ground.fill("#b01a1f");
    await ground.press("Tab");
    await gm.evaluate(async (x) => {
      const doc = /** @type {any} */ (game).tables.get(x);
      await doc.results.find((/** @type {any} */ r) => r.name === "ink").update({ description: "#44191a" });
    }, copy);
    await expect(app.locator("#sots-style-ink-code")).toHaveValue("#44191a");
    await expect(ground).toHaveValue("#b01a1f");
    await expect(app.locator(".sots-style-count")).toHaveText("1 change not saved. Saving changes “Summer court” itself.");
    // deleted meanwhile, the change made here waits for a style of its own
    await gm.evaluate(async (x) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "style", { used: x[1] });
      await g.tables.get(x[0]).delete();
    }, /** @type {const} */ ([copy, id]));
    await expect(worn).toHaveText("Foundry default");
    await expect(ground).toHaveValue("#b01a1f");
    await expect(app.locator(".sots-style-count")).toContainText("Saving makes a style of your own, “Foundry default, changed”.");
    await app.locator("[data-action=close]").first().click();
    await gm.locator(".sots-roll-dialog button[data-action=yes]").click();
    await expect(app).toHaveCount(0);
    await open(gm);
    await expect(app.locator("#sots-style-name")).toHaveValue("Winter court");
    // the one in use deleted: everyone has ours again, and the window says why
    await gm.evaluate((x) => /** @type {any} */ (game).tables.get(x).delete(), id);
    await expect(app.locator(".sots-style-socket")).toContainText("The style that was in use is gone");
    await expect.poll(() => onPage(player, "c-paper")).toBe("#ede6da");
  } finally {
    await gm.evaluate(async ([name, value]) => {
      const g = /** @type {any} */ (game);
      await /** @type {any} */ (foundry).applications.instances.get("sots-extras-style")?.close();
      for (const a of g.actors.filter((/** @type {any} */ x) => x.name === name)) await a.delete();
      for (const x of g.tables.filter((/** @type {any} */ doc) => doc.name === "sots-extras style other")) await x.delete();
      for (const [k, v] of Object.entries(value)) await g.settings.set("sots-extras", k, v);
    }, /** @type {const} */ ([HERO, was]));
    await clear(gm, had);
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

test("a style changed in a detached browser window is asked about when that is closed", async ({ gm }) => {
  const ink = await onPage(gm, "c-ink");
  await open(gm);
  const app = gm.locator("#sots-extras-style");
  await app.locator("[data-tab=paper]").click();
  const code = app.locator("#sots-style-ink-code");
  await code.fill("#1f3d5c");
  await code.press("Tab");
  await expect(app.locator("[data-action=save]")).toBeEnabled();
  await closeDetached(await detached(gm, (id) => /** @type {any} */ (foundry.applications.instances.get(id)).detachWindow(), "sots-extras-style"));
  // the preview has a dialog's look too, and is none
  const asked = gm.locator("dialog.sots-roll-dialog");
  await asked.locator("button[data-action=no]").click();
  await expect(asked).toHaveCount(0);
  await expect(code, "it comes back into the game with the change").toHaveValue("#1f3d5c");
  await app.locator(".window-header [data-action=close]").click();
  await asked.locator("button[data-action=yes]").click();
  await expect(app).toHaveCount(0);
  expect(await onPage(gm, "c-ink"), "nothing was saved").toBe(ink);
});
