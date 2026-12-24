/**
 * Text half typed when a window redraws stays in the row it was typed in. A
 * made-up special with two rows of the same kind, no book.
 */
import { expect, test } from "./page.mjs";

const NAME = "sots-extras typed special";

test("a number half typed in the second row stays there when the window redraws", async ({ gm }) => {
  try {
    await gm.evaluate(async (name) => {
      const does = [{ stat: "thresholds", n: 1, lasts: "round" }, { stat: "chase", n: 2 }];
      const item = await /** @type {any} */ (foundry).documents.Item.create({ name, type: "sots-extras.ability", system: { kind: "special", does } });
      await item.sheet.render({ force: true });
    }, NAME);
    const field = gm.locator(".application", { has: gm.locator(".sots-does-row") }).locator("[data-does-field=n]");
    await expect(field).toHaveCount(2);
    await field.nth(1).focus();
    await gm.keyboard.press("Control+a");
    await gm.keyboard.type("7");
    // someone else's change redraws the window with the number not yet saved
    await gm.evaluate(async (name) => {
      const item = /** @type {any} */ (game).items.getName(name);
      await item.update({ "system.note": "redrawn" });
      await item.sheet.render();
    }, NAME);
    await expect(gm.locator("[name='system.note']")).toHaveValue("redrawn");
    // the field the redraw took away saves nothing on its way out
    expect(await gm.evaluate((name) => /** @type {any} */ (game).items.getName(name).system.does[1].n, NAME)).toBe(2);
    await expect(field.nth(0)).toHaveValue("1");
    await expect(field.nth(1)).toHaveValue("7");
    await field.nth(1).blur();
    await expect.poll(() => gm.evaluate((name) => /** @type {any} */ (game).items.getName(name).system.does.map((/** @type {any} */ d) => d.n), NAME)).toEqual([1, 7]);
  } finally {
    await gm.evaluate(async (name) => {
      for (const i of /** @type {any} */ (game).items.filter((/** @type {any} */ x) => x.name === name)) await i.delete();
    }, NAME);
  }
});
