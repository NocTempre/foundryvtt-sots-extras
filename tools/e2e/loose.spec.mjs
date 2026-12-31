/**
 * What is no object of the game has no frame: a question, a quick reference
 * and a tool have a header on the page and an x that shows while they are
 * pointed at, and move by any space that takes no press. Pictures of each
 * beside an object go to aia-tmp/shots/loose.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { call, setting } from "./integration/page.mjs";

/** @typedef {import("@playwright/test").Locator} Locator */
/** @typedef {import("@playwright/test").Page} Page */

const SHOTS = "aia-tmp/shots/loose";
const NAME = "sots-extras loose window";
const ROWS = [{ n: 3, name: "Mild" }, { n: 4, name: "Fair" }, { n: 6, name: "Rough" }];

const put = (/** @type {Page} */ gm, /** @type {unknown} */ rules) => gm.evaluate((v) => /** @type {any} */ (game).settings.set("sots-extras", "rules", v), rules);
const at = async (/** @type {Locator} */ win) => {
  const box = await win.boundingBox();
  if (!box) throw new Error("the window has gone");
  return box;
};
const drag = async (/** @type {Page} */ gm, /** @type {{x: number, y: number}} */ from) => {
  await gm.mouse.move(from.x, from.y);
  await gm.mouse.down();
  await gm.mouse.move(from.x + 40, from.y + 24, { steps: 4 });
  await gm.mouse.up();
};

/** How a question, a reference and a tool are opened, a space in each that takes no press, and what in it does. */
const KINDS = {
  reference: { win: "#sots-extras-reference-difficulty", free: ".window-title", takes: "button[data-action=askTest]", open: (/** @type {Page} */ gm) => call(gm, "rules/references.mjs", "openTable", "difficulty") },
  question: { win: ".sots-roll-dialog", free: ".window-title", takes: "[name=difficulty]", open: async (/** @type {Page} */ gm) => {
    await gm.evaluate(async (name) => {
      const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href);
      void rollTest(/** @type {any} */ (game).actors.getName(name).items.getName("Athletics"), { board: true });
    }, NAME);
  } },
  tool: { win: "#sots-extras-rules", free: ".window-title", takes: "input[type=text], input[type=number]", open: async (/** @type {Page} */ gm) => {
    await gm.evaluate(async () => {
      const { RulesApp } = await import(new URL("/modules/sots-extras/scripts/rules/rules-app.mjs", location.href).href);
      await new RulesApp().render({ force: true });
    });
  } },
};

test("a question, a reference and a tool have no frame, an x on hover, and move by any free space", async ({ gm, steps }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const rules = await setting(gm, "rules");
  try {
    await put(gm, { tables: { difficulty: ROWS } });
    await gm.evaluate(async (name) => {
      const made = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc" });
      for (let i = 0; i < 100 && made.items.size < 35; i++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
      await made.items.getName("Athletics").update({ "system.rating": 5, "system.pool": 5 });
    }, NAME);
    for (const [kind, { win: selector, free, takes, open }] of Object.entries(KINDS)) {
      steps.step(kind, async () => {
        await open(gm);
        const win = gm.locator(selector);
        await expect(win).toBeVisible();
        await win.evaluate((el) => Promise.allSettled(el.getAnimations({ subtree: true }).map((a) => a.finished)));
        const close = win.locator(".window-header [data-action=close]");
        await gm.mouse.move(1, 1);
        await expect(close).toHaveCSS("opacity", "0");
        await win.screenshot({ path: `${SHOTS}/${kind}.png` });
        const before = await at(close);
        const title = await at(win.locator(free).first());
        await gm.mouse.move(title.x + 4, title.y + title.height / 2);
        await expect(close).toHaveCSS("opacity", "1");
        expect(await at(close), "the x keeps its place").toEqual(before);
        await win.screenshot({ path: `${SHOTS}/${kind}-hover.png` });
        await expect(win.locator(".window-header button:visible")).toHaveCount(1);
        await expect(win.locator(":scope > .window-resize-handle")).toBeHidden();

        // by its header, and by the bare edge of its page
        const start = await at(win);
        await drag(gm, { x: title.x + 4, y: title.y + title.height / 2 });
        await expect.poll(async () => Math.round((await at(win)).x - start.x)).toBe(40);
        await drag(gm, { x: start.x + 43, y: start.y + 24 + start.height / 2 });
        await expect.poll(async () => Math.round((await at(win)).x - start.x)).toBe(80);
        // not by what takes a press
        const pressed = await at(win.locator(takes).filter({ visible: true }).first());
        await drag(gm, { x: pressed.x + pressed.width / 2, y: pressed.y + pressed.height / 2 });
        expect(Math.round((await at(win)).x - start.x)).toBe(80);
        // the words are still there to copy
        if (kind === "reference") {
          await win.locator(".sots-reference-body th", { hasText: "Name" }).dblclick();
          expect(await gm.evaluate(() => document.getSelection()?.toString().trim())).toBe("Name");
        }
        // a double click does not fold it
        await win.locator(free).first().dblclick({ position: { x: 4, y: 8 } });
        await expect(win).not.toHaveClass(/minimiz/u);

        // the keyboard brings the x out too: into the window and back, for what stands before it on the page is not its own
        await gm.mouse.move(1, 1);
        await close.focus();
        await gm.keyboard.press("Tab");
        await gm.keyboard.press("Shift+Tab");
        await expect(close).toBeFocused();
        await expect(close).toHaveCSS("opacity", "1");
        await gm.keyboard.press("Enter");
        await expect(win).toHaveCount(0);
      });
    }
    steps.step("an object beside them, for the eye", async () => {
      await gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).sheet.render({ force: true }), NAME);
      const hero = gm.locator(".sots-hero");
      await expect(hero.locator(":scope > .window-resize-handle")).toBeVisible();
      await expect(hero.locator(".window-header button:visible")).not.toHaveCount(1);
      await hero.screenshot({ path: `${SHOTS}/object.png` });
    });
    await steps.play();
  } finally {
    await gm.evaluate(async (name) => {
      for (const app of [.../** @type {any} */ (foundry).applications.instances.values()]) if (app.hasFrame) await app.close({ animate: false });
      for (const a of /** @type {any} */ (game).actors.filter((/** @type {any} */ x) => x.name === name)) await a.delete();
    }, NAME);
    await put(gm, rules);
  }
});
