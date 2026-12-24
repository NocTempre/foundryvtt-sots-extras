/**
 * The guide's pages on rolls and hero sheets walked as written, on one example hero, with
 * the pools and the chat cards read back. The cards it posts are deleted after.
 */
import { cardsIn } from "../fixtures.mjs";
import { expect, test as base, walkGuide } from "./page.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const HERO = "Example hero";
const RATED = { "Athletics": 5, "Charm": 2, "Forgotten Lore": 2 };

const test = base.extend(/** @type {import("@playwright/test").Fixtures<{hero: void}, Record<never, never>, {gm: Page, player: Page}>} */ ({
  hero: [async ({ gm, player }, use) => {
    const before = await gm.evaluate(async ({ name, rated }) => {
      const g = /** @type {any} */ (game);
      const pc = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc" });
      for (const [ability, n] of Object.entries(rated)) {
        for (let i = 0; i < 100 && !pc.items.getName(ability); i++) {
          await new Promise((r) => {
            setTimeout(r, 100);
          });
        }
        await pc.items.getName(ability).update({ "system.rating": n, "system.pool": n });
      }
      const trackOf = (/** @type {string} */ key) => pc.items.find((/** @type {any} */ i) => i.getFlag("sots-extras", "key") === key);
      for (const key of ["health", "morale"]) {
        for (let i = 0; i < 100 && !trackOf(key); i++) {
          await new Promise((r) => {
            setTimeout(r, 100);
          });
        }
        await trackOf(key).update({ "system.rating": 8, "system.pool": 8 });
      }
      return g.messages.map((/** @type {any} */ m) => m.id);
    }, { name: HERO, rated: RATED });
    try {
      await use();
    } finally {
      for (const page of [gm, player]) await cardsIn(page);
      await gm.evaluate(async (/** @type {string[]} */ kept) => {
        const g = /** @type {any} */ (game);
        for (const m of g.messages.filter((/** @type {any} */ x) => !kept.includes(x.id) && x.speaker?.alias === "Example hero")) await m.delete();
      }, before);
    }
  }, { auto: true }],
}));

const pool = (/** @type {Page} */ page, /** @type {string} */ ability) => page.evaluate(([name, a]) => /** @type {any} */ (game).actors.getName(name).items.getName(a).system.pool, /** @type {const} */ ([HERO, ability]));

test("rolls: roll a General ability", async ({ gm }) => {
  await walkGuide(gm, "rolls", "roll-a-general-ability");
  await expect.poll(() => pool(gm, "Athletics")).toBe(RATED.Athletics - 2);
  await expect(gm.locator("#sidebar .chat-message").last().locator(".sots-card-how li").last()).toHaveText("+2 on the die: points of Athletics");
});

test("rolls: change a roll before you make it", async ({ gm }) => {
  await walkGuide(gm, "rolls", "change-a-roll-before-you-make-it");
  await expect.poll(() => pool(gm, "Athletics")).toBe(RATED.Athletics - 1);
});

test("rolls: spend an Investigative point", async ({ gm }) => {
  await walkGuide(gm, "rolls", "spend-an-investigative-point");
  await expect.poll(() => pool(gm, "Charm")).toBe(RATED.Charm - 1);
});

/** The example hero is the player's from here on. */
const lend = async (/** @type {Page} */ gm, /** @type {Page} */ player) => {
  const user = await player.evaluate(() => /** @type {any} */ (game).user.id);
  await gm.evaluate(([name, id]) => /** @type {any} */ (game).actors.getName(name).update({ [`ownership.${id}`]: 3 }), /** @type {const} */ ([HERO, user]));
  await player.waitForFunction((name) => /** @type {any} */ (globalThis).game.actors.getName(name)?.isOwner, HERO);
  // Foundry greets a player who has no character with their own settings
  await player.evaluate(() => /** @type {any} */ (game).user.sheet.close());
};

test("rolls: say what a point does", async ({ gm }) => {
  await walkGuide(gm, "rolls", "say-what-a-point-does");
  await expect.poll(() => pool(gm, "Charm")).toBe(RATED.Charm - 1);
  await expect(gm.locator("#sidebar .chat-message", { hasText: "The gate opens for us" })).toHaveCount(1);
});

test("rolls: ask for something the GM may refuse, and refuse it", async ({ gm, player }) => {
  await lend(gm, player);
  await walkGuide(player, "rolls", "ask-for-something-the-gm-may-refuse");
  await expect.poll(() => pool(gm, "Forgotten Lore")).toBe(RATED["Forgotten Lore"] - 1);
  await walkGuide(gm, "rolls", "accept-or-refuse-it");
  await expect.poll(() => pool(gm, "Forgotten Lore")).toBe(RATED["Forgotten Lore"]);
});

test("rolls: ask the GM for a number, and answer with one", async ({ gm, player }) => {
  await lend(gm, player);
  await walkGuide(player, "rolls", "ask-the-gm-for-a-number");
  await walkGuide(gm, "rolls", "answer-with-a-number");
  await expect(player.locator(".sots-roll-dialog [name=difficulty]")).toHaveValue("6");
  await player.locator(".sots-roll-dialog [data-action=close]").click();
  await expect(player.locator(".sots-roll-dialog")).toHaveCount(0);
});

test("rolls: take a spent point back", async ({ gm }) => {
  await walkGuide(gm, "rolls", "take-a-spent-point-back");
  await expect(gm.locator("#sidebar .chat-message", { hasText: "Charm" })).not.toHaveCount(0);
  await expect.poll(() => pool(gm, "Charm")).toBe(RATED.Charm);
});

/** The example hero's Taunt, Health and what is in effect. */
const hero = (/** @type {Page} */ page) => page.evaluate((name) => {
  const pc = /** @type {any} */ (game).actors.getName(name);
  return {
    taunt: (({ system, flags }) => [system.rating, flags["sots-extras"]?.cap ?? null])(pc.items.getName("Taunt")),
    health: pc.items.find((/** @type {any} */ i) => i.getFlag("sots-extras", "key") === "health")?.system.pool,
    effects: pc.effects.map((/** @type {any} */ e) => e.name),
  };
}, HERO);

test("style guide: see the parts", async ({ gm }) => {
  await walkGuide(gm, "style-guide", "see-the-parts");
  await expect.poll(() => pool(gm, "Athletics")).toBe(RATED.Athletics);
});

test("hero sheets: edit a hero, then the sheet", async ({ gm }) => {
  // the most ranks, as the book's import leaves it
  const rules = await gm.evaluate(async () => {
    const g = /** @type {any} */ (game);
    const was = g.settings.get("sots-extras", "rules");
    await g.settings.set("sots-extras", "rules", { ...was, investigativeCap: 5 });
    return was;
  });
  try {
    await walkGuide(gm, "hero-sheets", "edit-a-hero");
    await expect.poll(() => hero(gm)).toMatchObject({ taunt: [6, null] });
    await expect(gm.locator(".sots-hero")).toHaveClass(/is-playing/u);
    await gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).sheet.close(), HERO);
    await walkGuide(gm, "hero-sheets", "edit-the-sheet");
    await expect.poll(() => hero(gm)).toMatchObject({ taunt: [6, 6] });
  } finally {
    await gm.evaluate((was) => /** @type {any} */ (game).settings.set("sots-extras", "rules", was), rules);
  }
});

test("hero sheets: put an effect on a hero", async ({ gm }) => {
  await walkGuide(gm, "hero-sheets", "put-an-effect-on-a-hero");
  await expect.poll(() => hero(gm)).toMatchObject({ effects: ["Example ward 2"] });
});

test("hero sheets: shrink one and open it again", async ({ gm }) => {
  const { health } = await hero(gm);
  await walkGuide(gm, "hero-sheets", "shrink-a-hero-sheet");
  await expect.poll(() => hero(gm)).toMatchObject({ health: health - 1 });
  await expect(gm.locator(".sots-hero")).toHaveClass(/is-mini/u);
  await walkGuide(gm, "hero-sheets", "open-the-whole-sheet-again");
  await expect(gm.locator(".sots-hero")).not.toHaveClass(/is-mini/u);
});
