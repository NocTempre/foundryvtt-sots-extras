/** The guide's page on injury and healing walked as written, with the hero read back. */
import { HERO, expect, hero, test, walkGuide } from "./party.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const marks = (/** @type {Page} */ page) => page.evaluate((name) => ["unconscious", "bleeding"].filter((s) => /** @type {any} */ (game).actors.getName(name).statuses.has(s)), HERO);
const lastCard = (/** @type {Page} */ page) => page.locator("#sidebar .chat-message").last();

/** The hazard's fall, and the test it calls for, which no bare die makes. */
async function fall(/** @type {Page} */ gm) {
  await walkGuide(gm, "injury", "hurt-someone-with-a-hazard");
  await lastCard(gm).locator("[data-sots-band-test]").click();
  await expect.poll(() => marks(gm)).toEqual(["unconscious", "bleeding"]);
}

test("injury: hurt someone with a hazard", async ({ gm }) => {
  const before = await hero(gm);
  await fall(gm);
  await expect.poll(() => hero(gm)).toEqual({ ...before, health: before.health - 8 });
});

test("injury: stabilize a hero", async ({ gm, player }) => {
  await fall(gm);
  // the player's own hero is another, who can bind wounds
  await gm.evaluate(async (user) => {
    const pc = await /** @type {any} */ (foundry).documents.Actor.create({ name: "Example healer", type: "pc", ownership: { default: 0, [String(user)]: 3 } });
    for (let i = 0; i < 100 && pc.items.size < 35; i++) {
      await new Promise((r) => {
        setTimeout(r, 100);
      });
    }
    // unhurt, or their own wounds raise the Difficulty above what any die makes
    await pc.items.getName("Health").update({ "system.rating": 8, "system.pool": 8 });
    await pc.items.getName("Bind Wounds").update({ "system.rating": 4, "system.pool": 4 });
    await /** @type {any} */ (game).users.get(user).update({ character: pc.id });
  }, await player.evaluate(() => /** @type {any} */ (game).user.id));
  await walkGuide(player, "injury", "stabilize-a-hero");
  await expect.poll(() => marks(gm)).toEqual(["unconscious"]);
});

test("injury: heal with points", async ({ gm, player }) => {
  const before = await hero(gm);
  await walkGuide(player, "injury", "heal-with-points");
  await expect.poll(() => hero(gm)).toEqual({ ...before, health: before.health + 4 });
});

test("a hazard hurts a hero who has no token on the scene, whom its window offers", async ({ gm }) => {
  await gm.evaluate(async (name) => {
    const scene = /** @type {any} */ (game).scenes.active;
    await scene.tokens.getName(name).delete();
  }, HERO);
  await gm.locator('#scene-controls-layers button[aria-label="Stage Manager"]').click();
  await gm.locator('#scene-controls-tools button[aria-label="Hazards"]').click();
  const window = gm.locator(".sots-hazard-dialog");
  await window.locator("label", { hasText: HERO }).locator("input").check();
  await window.locator("button[data-action=ok]").click();
  await gm.locator('#sidebar-tabs [data-tab="chat"]').click();
  await expect(lastCard(gm)).toContainText(HERO);
  await expect(lastCard(gm).locator("[data-sots-apply]")).toBeVisible({ timeout: 2000 });
});

test("injury: say what became of a defeated hero", { tag: ["@core.80.14", "@core.226.4"] }, async ({ gm, player }) => {
  const set = (/** @type {number} */ n) => gm.evaluate(([name, to]) => /** @type {any} */ (game).actors.getName(name).items.getName("Health").update({ "system.pool": to }), /** @type {const} */ ([HERO, n]));
  const now = () => gm.evaluate((name) => {
    const a = /** @type {any} */ (game).actors.getName(name);
    const of = (/** @type {string} */ n) => {
      const s = a.items.getName(n).system;
      return [s.rating, s.pool];
    };
    return { athletics: of("Athletics"), stealth: of("Stealth"), health: of("Health"), dead: a.statuses.has("dead") };
  }, HERO);
  await set(-12);
  await gm.locator('#sidebar-tabs [data-tab="chat"]').click();
  await expect(gm.locator("#sidebar .chat-message").filter({ hasText: "Example defeated" })).toBeVisible();
  const card = lastCard(gm);
  // the player reads the card and has no say on it
  await player.locator('#sidebar-tabs [data-tab="chat"]').click();
  await expect(lastCard(player)).toContainText("Example hero is defeated.");
  await expect(lastCard(player).locator("button")).toHaveCount(0);
  await card.getByRole("button", { name: "Captured" }).click();
  await expect(card).toContainText("Example hero is taken captive.");
  await card.getByRole("button", { name: "Choose again" }).click();
  await walkGuide(gm, "injury", "say-what-became-of-a-defeated-hero");
  // 6 ranks less 4, and 1 of the body's; the pool goes no higher than the ranks that stay
  await expect.poll(now).toEqual({ athletics: [3, 3], stealth: [3, 3], health: [8, 6], dead: false });
  expect(await gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).effects.some((/** @type {any} */ e) => e.name === "A spirit"), HERO)).toBe(true);
  await set(-1);
  await expect(lastCard(gm)).toContainText("The ghost of Example hero is forced out of the body.");
  await expect.poll(now).toEqual({ athletics: [2, 2], stealth: [0, 0], health: [8, -1], dead: false });
  // the next body: what was given up stays given up
  await lastCard(gm).getByRole("button", { name: "Into a body" }).click();
  const window = gm.locator(".sots-ghost-board");
  // the book allows a ghost one new body a scene; the GM is told, and may go on
  await expect(window).toContainText("has taken a body in this scene already");
  await expect(window.locator(".sots-soul-count")).toContainText("0 / 4");
  await window.getByLabel("The body's ranks of Stealth").fill("4");
  await expect(window.locator(".sots-soul-count")).toContainText("4 / 4");
  await gm.screenshot({ path: "aia-tmp/shots/ghost-body.png" });
  await window.locator("[name=health]").fill("5");
  await window.locator("button[data-action=ok]").click();
  await expect.poll(now).toEqual({ athletics: [2, 2], stealth: [4, 4], health: [8, 5], dead: false });
  // the ranks change before the card is there, and the card before it has an Undo too
  await expect(lastCard(gm)).toContainText("The ghost of Example hero is in someone's body.");
  await lastCard(gm).getByRole("button", { name: "Undo" }).click();
  await expect.poll(now).toEqual({ athletics: [2, 2], stealth: [0, 0], health: [8, -1], dead: false });
});

test("a new hero takes a dead one's Advancement points, and none of the Wealth (core p. 80)", { tag: ["@core.80.13"] }, async ({ gm }) => {
  await gm.evaluate(async (name) => {
    const a = /** @type {any} */ (game).actors.getName(name);
    await a.update({ "flags.sots-extras.sheet.advanceEarned": 6 });
    await /** @type {any} */ (foundry).documents.Actor.create({ name: "Example heir", type: "pc", flags: { "sots-extras": { sheet: { advanceEarned: 1, wealth: 2 } } } });
    await a.items.getName("Health").update({ "system.pool": -12 });
  }, HERO);
  await gm.locator('#sidebar-tabs [data-tab="chat"]').click();
  await expect(lastCard(gm)).toContainText("Example hero is defeated.");
  await lastCard(gm).getByRole("button", { name: "Dead" }).click();
  await lastCard(gm).getByRole("button", { name: "A new hero takes over" }).click();
  const window = gm.locator(".sots-roll-dialog");
  await window.locator("[name=heir]").selectOption({ label: "Example heir" });
  await expect(window.locator("[name=points]")).toHaveValue("6");
  await gm.screenshot({ path: "aia-tmp/shots/fate-heir.png" });
  await window.locator("button[data-action=ok]").click();
  await expect.poll(() => gm.evaluate(() => {
    const s = /** @type {any} */ (game).actors.getName("Example heir").getFlag("sots-extras", "sheet");
    return [s.advanceEarned, s.wealth];
  })).toEqual([7, 2]);
});

/** What is in effect on a hero, by the table's keys. */
const effects = (/** @type {Page} */ page) => page.evaluate((name) => /** @type {any} */ (game).actors.getName(name).effects.map((/** @type {any} */ e) => e.getFlag("sots-extras", "effect")).filter(Boolean), HERO);

test("injury: set a hero on fire", async ({ gm }) => {
  await walkGuide(gm, "injury", "set-a-hero-on-fire");
  await expect.poll(() => effects(gm)).toEqual(["harm-burns"]);
});

test("injury: heal with an Investigative point", async ({ gm, player }) => {
  const before = await hero(gm);
  await walkGuide(player, "injury", "heal-with-an-investigative-point");
  await expect.poll(async () => (await hero(gm)).health).toBeGreaterThan(before.health);
});
