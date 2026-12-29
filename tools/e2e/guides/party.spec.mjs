/** The guide's pages on the party and on what a point buys walked as written, with the actors read back. */
import { expect, HERO, ownFactions, playing, test, walkGuide } from "./party.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const PARTY = "Example party";
const FRIEND = "Example friend";

const members = (/** @type {Page} */ page) => page.evaluate((name) => /** @type {any} */ (game).actors.getName(name)?.system.getActors().map((/** @type {any} */ a) => a.name), PARTY);
/** What is in effect on an actor: its name and what it changes. */
const effects = (/** @type {Page} */ page, /** @type {string} */ name) => page.evaluate((n) => /** @type {any} */ (game).actors.getName(n).effects.map((/** @type {any} */ e) => e.name), name);
const charm = (/** @type {Page} */ page) => page.evaluate((n) => /** @type {any} */ (game).actors.getName(n).items.getName("Charm").system.pool, HERO);

test("party: make the party", async ({ gm }) => {
  await walkGuide(gm, "party", "make-the-party");
  await expect.poll(() => members(gm)).toEqual([HERO]);
  // three ranks with one point left, as the example hero has them
  const pips = gm.locator(".sots-party tbody tr", { has: gm.locator('th:text-is("Charm")') }).locator("td .sots-pip");
  await expect(pips).toHaveCount(3);
  await expect(pips.and(gm.locator(".spent"))).toHaveCount(2);
});

test("party: see where the heroes stand", async ({ gm }) => {
  await gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).setFlag("sots-extras", "sheet", { allegiances: [{ id: "a", name: "Example guild", side: "for", rating: 2, pool: 2, unranked: 1 }, { id: "b", name: "Example rivals", side: "against", rating: 1, pool: 1, unranked: 1 }] }), HERO);
  await ownFactions(gm, "Example guild");
  await playing(gm, [HERO]);
  await walkGuide(gm, "party", "see-where-the-heroes-stand");
  await expect.poll(() => gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).getFlag("sots-extras", "sheet").allegiances[0].pool, HERO)).toBe(1);
});

test("party: keep the party's pools", async ({ gm }) => {
  await playing(gm, [HERO]);
  await walkGuide(gm, "party", "keep-the-partys-pools");
  await expect.poll(() => gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).getFlag("sots-extras", "pools").map((/** @type {any} */ p) => [p.name, p.value]), PARTY)).toEqual([["", 2], ["Example lamp oil", 0]]);
});

test("party: add an ability for one adventure, and take ranks of it", async ({ gm, player }) => {
  await playing(gm, [HERO]);
  await walkGuide(gm, "party", "add-an-ability-for-one-adventure");
  await expect.poll(() => gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).getFlag("sots-extras", "temporary").map((/** @type {any} */ e) => [e.name, e.ranks]), PARTY)).toEqual([["Example rafting", 4]]);
  // the sheet drawn again stays where the GM was writing
  await expect(gm.locator(".sots-party [data-temporary]")).toBeInViewport({ ratio: 0.99 });
  await walkGuide(player, "party", "take-ranks-of-it");
  await expect.poll(() => gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).items.getName("Example rafting")?.system.rating, HERO)).toBe(2);
  await expect(gm.locator(".sots-party [data-temporary] th > small")).toHaveText("2 of 4 left");
});

test("party: take a hero out", async ({ gm }) => {
  await playing(gm, [HERO]);
  await walkGuide(gm, "party", "take-a-hero-out");
  await expect.poll(() => members(gm)).toEqual([]);
});

test("buying effects: buy an effect for someone", async ({ gm, player }) => {
  await gm.evaluate((name) => /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc" }), FRIEND);
  await playing(gm, [HERO, FRIEND]);
  await player.waitForFunction((name) => Boolean(/** @type {any} */ (globalThis).game.actors.getName(name)), FRIEND);
  await walkGuide(player, "buying-effects", "buy-an-effect-for-someone");
  await expect.poll(() => effects(gm, FRIEND)).toEqual(["Armor 4"]);
  expect(await effects(gm, HERO)).toEqual([]);
  await expect.poll(() => charm(gm)).toBe(0);
});

test("buying effects: buy one of your own", async ({ gm, player }) => {
  await walkGuide(player, "buying-effects", "buy-one-of-your-own");
  await expect.poll(async () => (await effects(gm, HERO)).length).toBe(1);
  await expect.poll(() => charm(gm)).toBe(0);
});

test("buying effects: change what a point buys", async ({ gm }) => {
  await walkGuide(gm, "buying-effects", "change-what-a-point-buys");
  await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules").tables?.effects?.[0])).toMatchObject({ key: "armor", n: 4 });
  // the board starts at the GM's number
  await gm.evaluate(async (name) => {
    const { spendInvestigative } = await import(new URL("/modules/sots-extras/scripts/sheet/spend-board.mjs", location.href).href);
    void spendInvestigative(/** @type {any} */ (game).actors.getName(name).items.getName("Charm"), { board: true });
  }, HERO);
  const board = gm.locator(".sots-roll-dialog");
  await board.locator("[name=boost][value=armor]").check();
  await expect(board.locator("[name=n]")).toHaveValue("4");
  await board.locator("[data-action=close]").click();
});
