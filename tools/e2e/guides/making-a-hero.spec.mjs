/** The guide's page on making a hero walked as written, with the ranks read back. */
import { HERO, expect, test, walkGuide } from "./party.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const ranks = (/** @type {Page} */ page) => page.evaluate((name) => {
  const pc = /** @type {any} */ (game).actors.getName(name);
  return Object.fromEntries(["Athletics", "Charm", "Health", "Morale"].map((n) => [n, pc.items.getName(n).system.rating]));
}, HERO);

test("making a hero: walk the steps", async ({ gm, player }) => {
  await walkGuide(player, "making-a-hero", "walk-the-steps");
  await expect.poll(() => gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).items.find((/** @type {any} */ i) => i.type === "personalDetail" && i.system.slotIndex === -1)?.name, HERO)).toBe("Example baker");
  await expect(player.locator(".sots-walk tr.is-here")).toHaveAttribute("data-step", "2");
});

test("making a hero: copy a ready-made hero", async ({ gm, player }) => {
  // one as an import leaves it
  const id = await gm.evaluate(async (hero) => {
    const pre = await /** @type {any} */ (foundry).documents.Actor.create({ name: "Example pregen", type: "pc", ownership: { default: 2 }, flags: { "sots-extras": { import: { id: "example.pregen", book: "example" }, sheet: { adjectives: "Brisk" } } } });
    for (let i = 0; i < 100 && pre.items.size < 35; i++) {
      await new Promise((r) => {
        setTimeout(r, 100);
      });
    }
    await pre.updateEmbeddedDocuments("Item", Object.entries({ Athletics: 4, Charm: 2, Health: 8, Morale: 10 }).map(([n, rating]) => ({ "_id": pre.items.getName(n).id, "system.rating": rating, "system.pool": rating })));
    return /** @type {any} */ (game).actors.getName(hero).id;
  }, HERO);
  await walkGuide(player, "making-a-hero", "copy-a-ready-made-hero");
  await expect.poll(() => gm.evaluate((a) => {
    const pc = /** @type {any} */ (game).actors.get(a);
    return [pc.name, ...["Athletics", "Charm", "Health", "Morale", "Corruption"].map((n) => pc.items.getName(n).system.rating)];
  }, id)).toEqual(["Example pregen", 4, 2, 8, 10, 0]);
});

test("making a hero: see what is still open", { tag: ["@core.17.10"] }, async ({ gm, player }) => {
  await walkGuide(player, "making-a-hero", "see-what-is-still-open");
  await expect.poll(() => ranks(gm)).toMatchObject({ Athletics: 12 });
  await expect(player.locator(".sots-walk [data-line=general]")).toHaveClass(/is-over/u);
});
