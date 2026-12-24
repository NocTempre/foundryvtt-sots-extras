/** Undo is for the GM alone: the line a player sees has none, and the GM presses it on their own chat. */
import { expect } from "./fixtures.mjs";

/**
 * @param {import("@playwright/test").Page} gm
 * @param {import("@playwright/test").Locator} line the player's chat line, or a part of it
 * @param {string} [name] what the button says
 */
export async function undoLine(gm, line, name = "Undo") {
  const id = await line.evaluate((el) => el.closest("[data-message-id]")?.getAttribute("data-message-id"));
  await expect(line.getByRole("button", { name })).toHaveCount(0);
  await gm.evaluate(() => {
    const bar = /** @type {any} */ (globalThis).ui.sidebar;
    bar.expand();
    bar.changeTab("chat", "primary");
  });
  await gm.locator(`#sidebar .chat-message[data-message-id="${id}"]`).getByRole("button", { name }).click();
}
