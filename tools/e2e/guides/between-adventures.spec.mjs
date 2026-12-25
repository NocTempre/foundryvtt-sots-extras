/** The guide's page on rest and the time between adventures walked as written, with the hero read back. */
import { toTab } from "../fixtures.mjs";
import { expect, hero, test, walkGuide } from "./party.mjs";

test("between adventures: let the party rest", { tag: ["@core.79.17"] }, async ({ gm }) => {
  const before = await hero(gm);
  await walkGuide(gm, "between-adventures", "let-the-party-rest");
  await expect.poll(() => hero(gm)).toEqual({ ...before, health: 7, morale: 8 });
});

test("between adventures: end an adventure", { tag: ["@core.80.2", "@core.99.7"] }, async ({ gm }) => {
  const before = await hero(gm);
  await walkGuide(gm, "between-adventures", "end-an-adventure");
  await expect.poll(() => hero(gm)).toEqual({ ...before, health: 8, morale: 8, athletics: 6, earned: 5, wealth: before.wealth + 4 });
  // the Grudge the adventure left (core p. 99) stands on the sheet, with no rank
  const owed = () => gm.evaluate(() => /** @type {any} */ (game).actors.getName("Example hero").getFlag("sots-extras", "sheet").allegiances.filter((/** @type {any} */ a) => a.name === "Example guild").map((/** @type {any} */ a) => [a.side, a.rating, a.unranked]));
  await expect.poll(owed).toEqual([["against", 0, 2]]);
});

test("between adventures: spend Advancement points", async ({ gm, player }) => {
  await gm.evaluate(() => /** @type {any} */ (game).actors.getName("Example hero").update({ "flags.sots-extras.sheet.advanceEarned": 5 }));
  await walkGuide(player, "between-adventures", "spend-advancement-points");
  await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).actors.getName("Example hero").items.getName("Athletics").system.rating)).toBe(7);
});

test("between adventures: move points between abilities", { tag: ["@core.99.14", "@core.99.15", "@antagonist.between.2"] }, async ({ gm, player }) => {
  const now = () => gm.evaluate(() => {
    const a = /** @type {any} */ (game).actors.getName("Example hero");
    const of = (/** @type {string} */ n) => {
      const s = a.items.getName(n).system;
      return [s.rating, s.pool];
    };
    return { athletics: of("Athletics"), stealth: of("Stealth"), spent: (a.getFlag("sots-extras", "sheet").advances ?? []).map((/** @type {any} */ x) => [x.text, x.cost]) };
  });
  await gm.evaluate(() => /** @type {any} */ (game).actors.getName("Example hero").update({ "flags.sots-extras.sheet.advanceEarned": 5 }));
  await walkGuide(player, "between-adventures", "move-points-between-abilities");
  await expect.poll(now).toEqual({ athletics: [4, 2], stealth: [2, 2], spent: [["Athletics 6 → 4, Stealth 0 → 2", 0]] });
  // the GM takes it back from the player's line
  await gm.locator('#sidebar-tabs [data-tab="chat"]').click();
  await expect(player.locator("#sidebar .chat-message").getByRole("button", { name: "Undo" })).toHaveCount(0);
  await gm.locator("#sidebar .chat-message").last().getByRole("button", { name: "Undo" }).click();
  await expect.poll(now).toEqual({ athletics: [6, 2], stealth: [0, 0], spent: [] });
  // after a second adventure it costs what the rules say
  await gm.evaluate(() => /** @type {any} */ (game).actors.getName("Example hero").update({ "flags.sots-extras.sheet": { advanceEarned: 6, finished: 2 } }));
  await player.evaluate(() => /** @type {any} */ (game).actors.getName("Example hero").sheet.render({ force: true }));
  await toTab(player.locator(".sots-hero"), "hero");
  await player.locator(".sots-hero .sots-advance summary").click();
  await player.locator(".sots-hero [data-action=spendAdvance]").click();
  const board = player.locator(".sots-roll-dialog");
  await board.locator(".sots-moves > summary").click();
  for (const [name, label] of [["moveFrom", "Athletics 6"], ["moveTo", "Stealth 0"]]) await board.locator(`[name=${name}]`).selectOption({ label });
  await expect(board.locator("[name=moveCost]")).toHaveValue("1");
  // what the GM asks for a row comes on top
  await board.locator(".sots-move-tax [data-stack='1']").click();
  await expect(board.locator("[name=moveCost]")).toHaveValue("2");
  // the free move goes by the adventures finished, which can be typed over
  await expect(board.locator("[name=finished]")).toHaveValue("2");
  await board.locator(".sots-points", { hasText: "Adventures finished" }).locator("[data-stack='-1']").click();
  await expect(board.locator("[name=moveCost]")).toHaveValue("1");
  await expect(board.locator(".sots-moves > summary")).toContainText("0 for all of it");
  await board.locator("[data-action=close]").click();
});

test("between adventures: begin the next adventure", async ({ gm }) => {
  const before = await hero(gm);
  await walkGuide(gm, "between-adventures", "begin-the-next-adventure");
  await expect.poll(() => hero(gm)).toEqual({ ...before, charm: 3 });
});

test("between adventures: choose how a hero lives", async ({ gm, player }) => {
  const before = await hero(gm);
  await walkGuide(player, "between-adventures", "choose-how-a-hero-lives");
  await expect.poll(() => hero(gm)).toEqual({ ...before, wealth: before.wealth - 4 });
});
