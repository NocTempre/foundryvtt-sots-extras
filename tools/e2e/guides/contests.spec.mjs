/** The guide's page on chases, races and contests walked as written, with the windows read back on both seats. */
import { FOE, HERO, expect, test, walkGuide } from "./party.mjs";

const contest = (/** @type {import("@playwright/test").Page} */ page) => page.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "contest"));
const line = (/** @type {import("@playwright/test").Page} */ page, /** @type {string} */ name) => page.locator(".sots-pursuit-who", { hasText: name });

test("contests: start a chase, and the one who flees tests first (p. 59)", async ({ gm, player }) => {
  await walkGuide(gm, "contests", "start-a-chase");
  await expect.poll(async () => (await contest(gm)).rows?.map((/** @type {any} */ r) => [r.name, r.side])).toEqual(expect.arrayContaining([[FOE, "a"], [HERO, "b"]]));
  await expect(line(player, HERO)).toBeVisible();
  await expect(gm.locator(".sots-pursuit-unit.is-up")).toContainText(FOE);
  await expect(player.locator(".sots-pursuit [data-action=roll]")).toHaveCount(0);
});

test("contests: a foe turns its own points into its ability before the first test (p. 158)", async ({ gm }) => {
  await gm.evaluate((name) => /** @type {any} */ (globalThis).canvas.scene.tokens.getName(name).actor.setFlag("sots-extras", "foe", { pools: [{ id: "own", name: "Example dread", value: 8, max: 8 }] }), FOE);
  await gm.evaluate(async () => {
    const { openPursuit } = await import(new URL("/modules/sots-extras/scripts/rules/chase-app.mjs", location.href).href);
    await openPursuit("chase");
  });
  await line(gm, FOE).locator("[name=give]").fill("5");
  await line(gm, FOE).locator("[name=give]").press("Tab");
  await gm.locator("#sots-extras-chase [data-action=begin]").click();
  await expect.poll(async () => {
    const c = await contest(gm);
    return [c.rows?.find((/** @type {any} */ r) => r.name === FOE)?.extra, c.round];
  }).toEqual([5, 1]);
  expect(await gm.evaluate((name) => /** @type {any} */ (globalThis).canvas.scene.tokens.getName(name).actor.getFlag("sots-extras", "foe").pools[0].value, FOE)).toBe(3);
});

test("contests: play a round", async ({ gm, player }) => {
  // the foe rolls a 6, so that the chase goes on
  await gm.evaluate(() => {
    const D = /** @type {any} */ (globalThis).CONFIG.Dice;
    D.sotsWas = D.randomUniform;
    D.randomUniform = () => 0.01;
  });
  await walkGuide(gm, "contests", "play-a-round");
  await gm.evaluate(() => {
    const D = /** @type {any} */ (globalThis).CONFIG.Dice;
    D.randomUniform = D.sotsWas;
    delete D.sotsWas;
  });
  await expect.poll(async () => (await contest(gm)).rows.find((/** @type {any} */ x) => x.name === FOE)?.last !== null).toBe(true);
  await expect(player.locator(".sots-pursuit-unit.is-up")).toContainText(HERO);
  await expect(player.locator(".sots-pursuit .sots-odds [data-action=roll]")).toBeVisible();
});

test("contests: end a chase early", async ({ gm, player }) => {
  await walkGuide(gm, "contests", "end-a-chase-early");
  await expect.poll(() => contest(gm)).toEqual({});
  for (const page of [gm, player]) await expect(page.locator("#sots-extras-chase")).toHaveCount(0);
});

test("contests: run a race", async ({ gm, player }) => {
  await walkGuide(gm, "contests", "run-a-race");
  await expect.poll(async () => {
    const c = await contest(gm);
    return [c.kind, c.rounds, c.rows.filter((/** @type {any} */ r) => r.last !== null).length];
  }).toEqual(["race", 2, 1]);
  await expect(player.locator("#sots-extras-race .sots-pursuit-track .is-line")).toHaveCount(2);
});

test("contests: run a contest of two sides", async ({ gm, player }) => {
  await walkGuide(gm, "contests", "run-a-contest-of-two-sides");
  await expect.poll(async () => (await contest(gm)).kind).toBe("contest");
  await expect(player.locator("#sots-extras-contest tbody tr", { hasText: HERO })).toBeVisible();
});
