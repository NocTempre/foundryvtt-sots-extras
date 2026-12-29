/**
 * What the antagonist found in the four rules put right (tests/antagonist/raw-rules.json):
 * one use of a ward for two hits at once, the points typed before weaving, no
 * ranges to go by outside a fight, two wards over one hero, and the rise for
 * the adventure cleared by a slip. Made-up values; all it made is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const SHOTS = "aia-tmp/shots/raw-rules";
const RULES = { wardDivisor: 2, tables: { wards: [1, 2, 3].map((uses) => ({ uses, band: 1, most: uses === 1 ? 1 : null })), ranges: ["Nose", "Room"].map((name) => ({ name, distance: null })) } };

/**
 * Two heroes in a scene with no fight on, and what a test needs to ask of them.
 * @param {Page} gm
 * @param {Page} player
 * @param {string} name
 */
async function quiet(gm, player, name) {
  fs.mkdirSync(SHOTS, { recursive: true });
  const ids = await stageFight(gm, player, name, [
    { key: "one", name: "Bram", type: "pc", own: true, abilities: { "Forgotten Lore": 3 } },
    { key: "two", name: "Isolde", type: "pc", own: true },
  ]);
  await gm.evaluate(async ([rules, combat]) => {
    const g = /** @type {any} */ (game);
    await g.settings.set("sots-extras", "rules", rules);
    await g.combats.get(combat).delete();
  }, /** @type {const} */ ([RULES, ids.combat]));
  await expect.poll(() => player.evaluate(() => /** @type {any} */ (game).combat?.started ?? false)).toBe(false);
  const { one, two } = ids.actors;
  /** wards by id, each with its uses, over both heroes */
  const ward = (/** @type {Record<string, [string, number]>} */ wards) => gm.evaluate(([id, all, who]) => /** @type {any} */ (game).actors.get(id).setFlag("sots-extras", "wards", Object.fromEntries(Object.entries(all).map(([k, [by, left]]) => [k, { by, left, who }]))), /** @type {const} */ ([one, wards, [`Actor.${one}`, `Actor.${two}`]]));
  const left = (/** @type {string} */ id) => gm.evaluate(([a, w]) => /** @type {any} */ (game).actors.get(a).getFlag("sots-extras", "wards")?.[w]?.left, [one, id]);
  const hurt = (/** @type {string} */ id) => gm.evaluate(async (a) => {
    const { postHarm } = await import(new URL("/modules/sots-extras/scripts/rules/harm.mjs", location.href).href);
    await postHarm({ name: "A made-up fall", formula: "6", on: /** @type {any} */ (game).actors.get(a), track: "health" });
  }, id);
  return { ids, one, two, ward, left, hurt };
}

test("one use of a ward halves one hit, however many draw on it at once", { tag: ["@antagonist.raw-rules.1", "@core.76.2"] }, async ({ gm, player }) => {
  const { ids, one, two, ward, left, hurt } = await quiet(gm, player, "sots-extras ward race");
  try {
    await ward({ w1: ["Bram", 1] });
    await hurt(one);
    await hurt(two);
    const buttons = gm.locator("#sidebar .chat-message [data-ward=w1]");
    await expect(buttons).toHaveCount(2);
    await gm.evaluate(() => {
      for (const b of /** @type {NodeListOf<HTMLElement>} */ (document.querySelectorAll("#sidebar .chat-message [data-ward=w1]"))) b.click();
    });
    await expect(gm.locator("#sidebar .chat-message .sots-card-done", { hasText: "3 applied to Health (ward)" })).toHaveCount(1);
    await expect.poll(() => left("w1")).toBe(0);
    await expect(buttons).toHaveCount(0);
    const lost = await gm.evaluate((all) => all.map((id) => {
      const { max, value } = /** @type {any} */ (game).actors.get(id).system.resources.health;
      return max - value;
    }), [one, two]);
    expect([...lost].sort((a, b) => a - b)).toEqual([0, 3]);
  } finally {
    await strikeFight(gm, player, ids);
  }
});

test("the ward window opens on the points typed, and says when no range is known", { tag: ["@antagonist.raw-rules.15", "@antagonist.raw-rules.16", "@core.76.2"] }, async ({ gm, player }) => {
  const { ids, one, two } = await quiet(gm, player, "sots-extras ward points");
  try {
    void player.evaluate(async (id) => {
      const { spendInvestigative } = await import(new URL("/modules/sots-extras/scripts/sheet/spend-board.mjs", location.href).href);
      void spendInvestigative(/** @type {any} */ (game).actors.get(id).items.getName("Forgotten Lore"), { board: true });
    }, one);
    const board = player.locator(".sots-roll-dialog").first();
    await board.locator("[name=spend]").fill("3");
    await board.locator("button[data-action=ward]").click();
    const weave = player.locator(".sots-ward-dialog");
    await expect(weave.locator("[name=points]")).toHaveValue("3");
    await expect(weave).toContainText("No ranges are set here");
    await player.screenshot({ path: `${SHOTS}/weave.png` });
    // one point covers one, whoever that is, and nobody ticked is no ward
    await weave.locator("[name=points]").selectOption("1");
    await expect(weave.locator("[name=who]:checked")).toHaveCount(1);
    await weave.locator(`[name=who][value="Actor.${two}"]`).check();
    await expect(weave.locator("[name=who]:checked")).toHaveCount(1);
    await expect(weave.locator(`[name=who][value="Actor.${two}"]`)).toBeChecked();
    await weave.locator(`[name=who][value="Actor.${two}"]`).uncheck();
    await weave.locator("button[data-action=ok]").click();
    await expect(weave).toHaveCount(0);
    expect(await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Forgotten Lore").system.pool, one)).toBe(3);
  } finally {
    await strikeFight(gm, player, ids);
  }
});

test("under two wards, the card says whose is drawn on", { tag: ["@antagonist.raw-rules.17", "@core.76.2"] }, async ({ gm, player }) => {
  const { ids, two, ward, left, hurt } = await quiet(gm, player, "sots-extras two wards");
  try {
    await ward({ w1: ["Bram", 1], w2: ["Isolde", 3] });
    await hurt(two);
    const card = player.locator("#sidebar .chat-message").last();
    await expect(card.locator("[data-ward]")).toHaveText(["With Bram's ward: 3 to Health", "With Isolde's ward: 3 to Health"]);
    await card.screenshot({ path: `${SHOTS}/two.png` });
    await card.locator("[data-ward=w2]").click();
    await expect(card.locator(".sots-card-done")).toHaveText("3 applied to Health (ward)");
    expect([await left("w1"), await left("w2")]).toEqual([1, 2]);
  } finally {
    await strikeFight(gm, player, ids);
  }
});

test("the rise for the adventure, cleared by a slip, comes back by the GM's Undo", { tag: ["@antagonist.raw-rules.20", "@core.79.4"] }, async ({ gm, player }) => {
  const { ids, one } = await quiet(gm, player, "sots-extras cleared rise");
  const lasting = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "lasting")?.health ?? 0, one);
  try {
    await gm.evaluate(async (id) => {
      const actor = /** @type {any} */ (game).actors.get(id);
      await actor.setFlag("sots-extras", "lasting", { health: 1 });
      await actor.sheet.render({ force: true });
    }, one);
    await gm.locator(".sots-tracks [data-action=clearLasting]").click();
    await expect.poll(lasting).toBe(0);
    const line = gm.locator("#sidebar .chat-message").last();
    await expect(line).toContainText("no longer has the +1 from Health");
    await line.getByRole("button", { name: "Undo" }).click();
    await expect.poll(lasting).toBe(1);
  } finally {
    await strikeFight(gm, player, ids);
  }
});
