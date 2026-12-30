/** The guide's page on sorcery and Corruption walked as written, with the hero's points and the chat read back. */
import { HERO, expect, test, walkGuide } from "./party.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const corruption = (/** @type {Page} */ page) => page.evaluate((name) => /** @type {any} */ (game).actors.getName(name).items.getName("Corruption").system.pool, HERO);
const card = (/** @type {Page} */ page, /** @type {string} */ text) => page.locator("#sidebar .chat-message", { hasText: text });

test("sorcery: cast a spell of your own", async ({ gm, player }) => {
  await walkGuide(player, "sorcery", "cast-a-spell-of-your-own");
  await expect.poll(() => corruption(gm)).toBe(1);
  await expect(card(gm, "The lock rusts through.")).toHaveCount(1);
});

test("sorcery: say where the Corruption goes", async ({ gm, player }) => {
  await walkGuide(player, "sorcery", "say-where-the-corruption-goes");
  await expect.poll(() => corruption(gm)).toBe(2);
  await expect(gm.locator("#sidebar [data-sots-ally-test]")).toHaveCount(1);
});

test("sorcery: lay a curse", async ({ gm, player }) => {
  await walkGuide(player, "sorcery", "lay-a-curse");
  await expect.poll(() => corruption(gm)).toBe(0);
  await expect(card(gm, "No door opens to them.").locator("[data-sots-curse]")).toHaveCount(1);
  // the curse's own card says what it is, and the card of its points does not say it again
  const paid = card(gm, "points of Corruption").last();
  await expect(paid).toBeVisible();
  await expect(paid.locator(".sots-told")).toHaveCount(0);
});

test("sorcery: draw a glyph", async ({ gm, player }) => {
  await walkGuide(player, "sorcery", "draw-a-glyph");
  await expect.poll(() => corruption(gm)).toBe(1);
  await expect.poll(() => gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).items.getName("Example glyph")?.system.fields.power, HERO)).toBe(2);
});
