/**
 * The windows with pages, used as someone who never saw the code would: by
 * keyboard, closed by mistake, made narrow, and open in two GMs' hands at
 * once (tests/antagonist/window-pages.json). Made-up values; the world's own
 * are put back after.
 */
import { expect, test, toPageOf } from "./fixtures.mjs";

/** @typedef {import("@playwright/test").Page} Page */

/** Opens the rules values on two made-up numbers. */
async function openRules(/** @type {Page} */ gm) {
  await gm.evaluate(async () => {
    await /** @type {any} */ (game).settings.set("sots-extras", "rules", { critMargin: 9, cleaveRank: 9 });
    const { RulesApp } = await import(new URL("/modules/sots-extras/scripts/rules/rules-app.mjs", location.href).href);
    await new RulesApp().render({ force: true });
  });
  return gm.locator("#sots-extras-rules");
}

const stored = (/** @type {Page} */ gm) => gm.evaluate(() => {
  const { critMargin, cleaveRank } = /** @type {any} */ (game).settings.get("sots-extras", "rules");
  return { critMargin, cleaveRank };
});

test.describe("the rules values", () => {
  /** @type {any} */
  let was;
  test.beforeEach(async ({ gm }) => {
    was = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"));
  });
  test.afterEach(async ({ gm }) => {
    await gm.evaluate(async (kept) => {
      for (const app of [.../** @type {any} */ (foundry).applications.instances.values()]) if (app.id === "sots-extras-rules" || app instanceof foundry.applications.api.DialogV2) await app.close({ animate: false });
      await /** @type {any} */ (game).settings.set("sots-extras", "rules", kept);
    }, was);
  });

  test("closing with changes not saved asks first, by the button and by Escape", { tag: ["@antagonist.window-pages.2"] }, async ({ gm }) => {
    const app = await openRules(gm);
    await toPageOf(app.locator("[name=critMargin]"));
    await app.locator("[name=critMargin]").fill("7");
    const ask = gm.locator("dialog.dialog, .application.dialog").filter({ hasText: "not saved yet" });
    await app.locator(".window-header [data-action=close]").click();
    await ask.locator("[data-action=no]").click();
    await expect(ask).toHaveCount(0);
    await expect(app.locator("[name=critMargin]")).toHaveValue("7");
    await app.locator(".window-title").click();
    await gm.keyboard.press("Escape");
    await ask.locator("[data-action=yes]").click();
    await expect(app).toHaveCount(0);
    expect((await stored(gm)).critMargin).toBe(9);
    // with nothing changed there is nothing to ask
    await openRules(gm);
    await app.locator(".window-header [data-action=close]").click();
    await expect(app).toHaveCount(0);
  });

  test("the keyboard turns the pages, and each says whether it is open", { tag: ["@antagonist.window-pages.19"] }, async ({ gm }) => {
    const app = await openRules(gm);
    const side = app.locator(".sots-tabs.is-side [role=tab]").nth(1);
    await expect(side).toHaveAttribute("aria-selected", "false");
    // with a scene drawn and nothing focused, Tab is Foundry's own key for the tokens: it turns the pages from inside the window
    await app.locator(".window-header [data-action=close]").focus();
    for (let n = 0; n < 40 && !await side.evaluate((el) => el === document.activeElement); n++) await gm.keyboard.press("Tab");
    await expect(side).toBeFocused();
    await gm.keyboard.press("Enter");
    await expect(side).toHaveAttribute("aria-selected", "true");
    const id = await side.getAttribute("data-tab");
    const page = app.locator(`.sots-tabs [data-group="${id}"]`).nth(1);
    await page.focus();
    await gm.keyboard.press(" ");
    await expect(page).toHaveAttribute("aria-selected", "true");
    await expect(app.locator(`section[data-group="${id}"].active`)).toHaveAttribute("data-tab", String(await page.getAttribute("data-tab")));
    // no field of a page that is not open takes the focus
    await gm.keyboard.press("Tab");
    expect(await gm.evaluate(() => document.activeElement?.checkVisibility())).toBe(true);
  });

  test("saving keeps what another GM saved since the window opened", { tag: ["@antagonist.window-pages.20"] }, async ({ gm }) => {
    const app = await openRules(gm);
    await gm.evaluate(async () => {
      const { setRules } = await import(new URL("/modules/sots-extras/scripts/rules/rules.mjs", location.href).href);
      await setRules({ cleaveRank: 5 });
    });
    await toPageOf(app.locator("[name=critMargin]"));
    await app.locator("[name=critMargin]").fill("7");
    await expect(app.locator(".form-footer [role=status]")).toHaveText("1 change not saved.");
    await app.locator(".form-footer button[type=submit]").click();
    await expect(app).toHaveCount(0);
    expect(await stored(gm)).toEqual({ critMargin: 7, cleaveRank: 5 });
  });

  test("saving with a wrong value on a page that is shut opens that page and says so", { tag: ["@antagonist.window-pages.5"] }, async ({ gm }) => {
    const app = await openRules(gm);
    const field = app.locator("[name=critMargin]");
    await toPageOf(field);
    await field.fill("1.5");
    await app.locator(".sots-tabs.is-side [data-tab=off]").click();
    await app.locator(".form-footer button[type=submit]").click();
    await expect(field).toBeVisible();
    await expect(field).toBeFocused();
    await expect(gm.locator("#notifications .warning").first()).toBeVisible();
    expect((await stored(gm)).critMargin).toBe(9);
  });

  test("a blank value says which page it is on, and that it may stay blank", { tag: ["@antagonist.window-pages.6"] }, async ({ gm }) => {
    const app = await openRules(gm);
    await app.locator(".sots-tabs.is-side [data-tab=off]").click();
    const off = app.locator(".sots-rules-off");
    await expect(off).toContainText("can stay blank");
    const line = off.locator("li", { has: gm.locator("label[for=sots-rules-critStep]") });
    await expect(line.locator("small")).toHaveText("Fights, Attacks");
    await line.locator("label").click();
    await expect(app.locator("[name=critStep]")).toBeFocused();
  });
});

test("a name too long for its field is said in full when pointed at", { tag: ["@antagonist.window-pages.17"] }, async ({ gm }) => {
  const name = "sots-extras A made-up hero whose name is far longer than any box on the sheet has room for";
  const id = await gm.evaluate(async (said) => {
    const pc = await /** @type {any} */ (foundry).documents.Actor.create({ name: said, type: "pc" });
    await pc.sheet.render({ force: true });
    return pc.id;
  }, name);
  try {
    const field = gm.locator(".sots-hero .sots-bar-name");
    await field.hover();
    await expect(gm.locator("#tooltip")).toHaveText(name);
  } finally {
    await gm.evaluate((k) => /** @type {any} */ (game).actors.get(k)?.delete(), id);
  }
});

test("the Style window can't be made too narrow for its two columns of shapes", { tag: ["@antagonist.window-pages.18"] }, async ({ gm }) => {
  const app = gm.locator("#sots-extras-style");
  const columns = () => app.locator(".sots-style-two > *").evaluateAll((all) => new Set(all.map((el) => Math.round(el.getBoundingClientRect().x))).size);
  try {
    await gm.evaluate(() => {
      const { type: Window } = /** @type {any} */ (game).settings.menus.get("sots-extras.style");
      return new Window().render({ force: true });
    });
    await app.locator(".sots-tabs [data-tab=shapes]").click();
    await expect.poll(columns).toBe(2);
    const opened = (await app.boundingBox())?.width;
    await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-style").setPosition({ width: 820 }));
    await expect.poll(async () => (await app.boundingBox())?.width).toBe(opened);
    expect(await columns()).toBe(2);
  } finally {
    await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-style")?.close({ animate: false }));
  }
});
