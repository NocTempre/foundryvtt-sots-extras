/**
 * What the antagonist found in rolls: a result's Difficulty the GM could still
 * change, points spent that were gone, an ask that kept a failure a best thing
 * in life had mended, an Undo after a later change, a spend answered twice, and
 * a full board on a small screen. Made-up values; all it made is deleted.
 */
import { expect, test } from "./fixtures.mjs";
import { aimAt, stageFight, strikeFight } from "./fight-stage.mjs";
import { asParty } from "./made.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const NAME = "sots-extras antagonist";
const last = (/** @type {Page} */ page) => page.locator("#sidebar .chat-message").last();
const rules = (/** @type {Page} */ gm, /** @type {any} */ values) => gm.evaluate((r) => /** @type {any} */ (game).settings.set("sots-extras", "rules", r), values);
const setPool = (/** @type {Page} */ gm, /** @type {string} */ id, /** @type {string} */ name, /** @type {number} */ n) => gm.evaluate(([a, k, to]) => /** @type {any} */ (game).actors.get(a).items.getName(k).update({ "system.pool": to }).then(() => undefined), /** @type {const} */ ([id, name, n]));
const poolOf = (/** @type {Page} */ page, /** @type {string} */ id, /** @type {string} */ name) => page.evaluate(([a, k]) => /** @type {any} */ (game).actors.get(a).items.getName(k).system.pool, /** @type {const} */ ([id, name]));
const messages = (/** @type {Page} */ page) => page.evaluate(() => /** @type {any} */ (game).messages.size);
/** Opens the board of a hero's ability, as a right click does. */
const open = async (/** @type {Page} */ page, /** @type {string} */ id, /** @type {string} */ name, fn = "rollTest") => {
  await page.evaluate(async ([a, n, f]) => {
    const rolls = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
    void rolls[f](/** @type {any} */ (game).actors.get(a).items.getName(n), { board: true });
  }, /** @type {const} */ ([id, name, fn]));
  await expect(page.locator(".sots-roll-dialog")).toBeVisible();
};

test("a roll takes the points that are there, and its Difficulty stands", { tag: ["@antagonist.rolls.1", "@antagonist.rolls.13", "@antagonist.rolls.15"] }, async ({ gm, player }) => {
  const ids = await stageFight(gm, player, `${NAME} stands`, [{ key: "hero", name: "Mira", type: "pc", own: true, abilities: { Athletics: 5, Charm: 3 } }]);
  const { hero } = ids.actors;
  const dialog = player.locator(".sots-roll-dialog");
  const ok = async () => {
    await dialog.locator("button[data-action=ok]").click();
    await expect(dialog).toHaveCount(0);
  };
  try {
    await rules(gm, { bestBonus: 1 });
    // five points stacked, and three of them gone before the roll
    let before = await messages(gm);
    await open(player, hero, "Athletics");
    await dialog.locator("[name=spend]").fill("5");
    await dialog.locator("[name=difficulty]").fill("30");
    await setPool(gm, hero, "Athletics", 2);
    await expect.poll(() => poolOf(player, hero, "Athletics")).toBe(2);
    await ok();
    await expect.poll(() => messages(gm)).toBe(before + 1);
    await expect.poll(() => poolOf(gm, hero, "Athletics")).toBe(0);
    expect(await gm.evaluate(() => {
      const [roll] = /** @type {any} */ (game).messages.contents.at(-1).rolls;
      return roll.total - roll.dice[0].total;
    })).toBe(2);
    // the finished card says its Difficulty and offers no other
    await expect(last(gm).locator(".investigator-ability-test")).toBeVisible();
    await expect(last(gm).locator(".investigator-ability-test select:enabled")).toHaveCount(0);

    // a spend of points that are gone is not made
    before = await messages(gm);
    await open(player, hero, "Charm", "spendInvestigative");
    await dialog.locator("[name=spend]").fill("3");
    await setPool(gm, hero, "Charm", 1);
    await expect.poll(() => poolOf(player, hero, "Charm")).toBe(1);
    await ok();
    await expect(player.locator("#notifications .notification", { hasText: "fewer points" })).toBeVisible();
    expect([await poolOf(gm, hero, "Charm"), await messages(gm)]).toEqual([1, before]);

    // what the die needs says what is added to it, a best thing in life too
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).setFlag("sots-extras", "sheet", { best: [{ id: "b1", text: "Plum brandy", mark: false }] }), hero);
    await expect.poll(() => player.evaluate((id) => /** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "sheet")?.best?.length, hero)).toBe(1);
    await open(player, hero, "Athletics");
    await dialog.locator("[name=difficulty]").fill("5");
    await expect(dialog.locator(".sots-odds span")).toHaveText("");
    await dialog.locator("[data-sots-best]").click();
    await player.locator("#context-menu .context-item", { hasText: "Plum brandy" }).click();
    await expect(dialog.locator(".sots-odds strong")).toHaveText("Needs 4 or more");
    await expect(dialog.locator(".sots-odds span")).toHaveText("with 1 added to the die");
    await dialog.locator("[data-action=close]").first().click();
  } finally {
    await strikeFight(gm, player, ids);
  }
});

test("an asked test follows a best thing in life, and saving is no answer to it", { tag: ["@antagonist.rolls.5", "@antagonist.rolls.17"] }, async ({ gm, player }) => {
  const ids = await stageFight(gm, player, `${NAME} asked`, [{ key: "hero", name: "Mira", type: "pc", own: true, abilities: { Athletics: 5 } }]);
  const { hero } = ids.actors;
  let leave = () => Promise.resolve();
  try {
    leave = await asParty(gm, [hero]);
    await rules(gm, { bestBonus: 1, tables: { difficulty: [{ n: 2, name: "Breezy" }, { n: 4, name: "Fair" }, { n: 7, name: "Grim" }] } });
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).setFlag("sots-extras", "sheet", { best: [{ id: "b1", text: "Plum brandy", mark: false }, { id: "b2", text: "A quiet stair", mark: false }] }), hero);
    await expect.poll(() => player.evaluate((id) => /** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "sheet")?.best?.length, hero)).toBe(2);
    await gm.evaluate(async () => {
      const { openAskTest } = await import(new URL("/modules/sots-extras/scripts/rules/ask-test.mjs", location.href).href);
      void openAskTest(7);
    });
    await gm.locator(".sots-ask-dialog button[data-action=ok]").click();
    const asked = (/** @type {Page} */ page) => page.locator("#sidebar .chat-message:has(.sots-ask-head)").last();

    // nothing to save, so nothing to press; closed, the test is still asked for
    const dialog = player.locator(".sots-roll-dialog");
    await asked(player).locator("[data-sots-asked]").click({ button: "right" });
    await expect(dialog.locator("button[data-action=save]")).toBeDisabled();
    await dialog.locator("[name=spend]").fill("3");
    await expect(dialog.locator("button[data-action=save]")).toBeDisabled();
    await dialog.locator("[data-action=close]").first().click();
    await expect(dialog).toHaveCount(0);
    expect(await poolOf(gm, hero, "Athletics")).toBe(5);

    // one short, whatever the die says
    await player.evaluate(() => /** @type {any} */ (globalThis).Hooks.once("preCreateChatMessage", (/** @type {any} */ m) => {
      void m.updateSource({ "system.difficulty.base": m.rolls[0].total + 1 });
    }));
    await asked(player).locator("[data-sots-asked]").click();
    for (const page of [gm, player]) await expect(asked(page).locator("li")).toContainText("Failed");
    const total = () => gm.evaluate(() => /** @type {any} */ (game).messages.contents.findLast((/** @type {any} */ m) => m.type === "abilityTest").rolls[0].total);
    const fell = await total();
    // two picked at once: one counts, and the ask hears of it
    await last(player).locator("[data-sots-best]").click();
    const things = player.locator("#context-menu .context-item");
    await expect(things).toHaveCount(2);
    await things.evaluateAll((all) => {
      for (const el of all) /** @type {HTMLElement} */ (el).click();
    });
    for (const page of [gm, player]) await expect(asked(page).locator("li")).toContainText("Passed");
    expect(await total()).toBe(fell + 1);
    expect(await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "sheet").best.filter((/** @type {any} */ b) => b.mark).length, hero)).toBe(1);
  } finally {
    await leave();
    await strikeFight(gm, player, ids);
  }
});

test("an Undo puts back what was there, whatever was changed since, and a spend is answered once", { tag: ["@antagonist.rolls.6", "@antagonist.rolls.16"] }, async ({ gm, player }) => {
  const ids = await stageFight(gm, player, `${NAME} undone`, [
    { key: "hero", name: "Mira", type: "pc", own: true, abilities: { Charm: 3 } },
    { key: "foe", name: "Shade", type: "npc", system: { stats: { hitThreshold: 4 } } },
  ]);
  const { hero } = ids.actors;
  const threshold = () => gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.system.stats.hitThreshold, ids.tokens.foe);
  /** Saves a Threshold as a board does. */
  const save = (/** @type {number} */ n) => gm.evaluate(async ([uuid, to]) => {
    const { save: keep, saveValue } = await import(new URL("/modules/sots-extras/scripts/sheet/board-save.mjs", location.href).href);
    const { actor } = /** @type {any} */ (foundry).utils.fromUuidSync(uuid);
    await keep(actor, saveValue(actor, "system.stats.hitThreshold", to, "Made-up Threshold"));
  }, /** @type {const} */ ([ids.tokens.foe, n]));
  const undo = () => last(gm).locator("button", { hasText: "Undo" });
  try {
    await save(7);
    await expect.poll(threshold).toBe(7);
    await undo().click();
    await expect.poll(threshold).toBe(4);
    // changed by hand since: it is what it was before the save (owner, 2026-12-30)
    await save(7);
    await gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.update({ "system.stats.hitThreshold": 5 }).then(() => undefined), ids.tokens.foe);
    await undo().click();
    await expect(last(gm)).toContainText("Undone.");
    expect(await threshold()).toBe(4);
    await expect(undo()).toHaveCount(0);

    // both answers pressed at once: the first one stands
    for (const [first, says, left] of /** @type {const} */ ([["Accept", "The GM accepts.", 2], ["Refuse: point back", "The GM refuses", 3]])) {
      await setPool(gm, hero, "Charm", 3);
      await gm.evaluate(async (id) => {
        const { change, tell } = await import(new URL("/modules/sots-extras/scripts/rules/undo.mjs", location.href).href);
        const actor = /** @type {any} */ (game).actors.get(id);
        await tell(actor, "<p>A made-up spend</p>", { changes: await change(actor.items.getName("Charm"), { "system.pool": 2 }), told: { asks: true, text: "Someone made up helps out" } });
      }, hero);
      await expect(last(gm).locator("button")).toHaveText(["Accept", "Refuse: point back"]);
      await last(gm).evaluate((el, one) => {
        const both = [...el.querySelectorAll("button")];
        for (const b of both.toSorted((x, y) => Number(y.textContent === one) - Number(x.textContent === one))) b.click();
      }, first);
      await expect(last(player)).toContainText(says);
      // the second answer has had its turn once this one is through
      await setPool(gm, hero, "Athletics", 0);
      await expect(last(player)).toContainText(says);
      await expect.poll(() => poolOf(gm, hero, "Charm")).toBe(left);
    }
  } finally {
    await strikeFight(gm, player, ids);
  }
});

test("a full board fits the smallest screen", { tag: "@antagonist.rolls.20" }, async ({ gm, player }) => {
  const size = player.viewportSize();
  const ids = await stageFight(gm, player, `${NAME} with a long and rather winding made-up name`, [
    { key: "hero", name: "Mira", type: "pc", own: true, abilities: { Warfare: 15, Charm: 3 } },
    { key: "foe", name: "Shade", type: "npc", system: { stats: { hitThreshold: 4 } } },
  ]);
  try {
    await player.setViewportSize({ width: 1366, height: 768 });
    await rules(gm, { attackSpendBonus: 3, spendDice: 1, rangeRaise: 2, coverExposed: 1, coverMost: 3, bestBonus: 1 });
    await expect.poll(() => player.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules").spendDice)).toBe(1);
    await aimAt(player, ids.tokens.foe);
    await open(player, ids.actors.hero, "Warfare");
    const dialog = player.locator(".sots-roll-dialog");
    const more = dialog.locator("[data-shows]");
    while (await more.count()) await more.first().click();
    // each stays on the screen or can be scrolled to, and the way out is always there
    for (const at of ["[data-action=close]", "button[data-action=save]", "button[data-action=ok]"]) {
      const button = dialog.locator(at).first();
      await button.scrollIntoViewIfNeeded();
      await expect.poll(() => button.evaluate((el) => {
        const { left, top, width, height } = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(left + width / 2, top + height / 2));
      }), at).toBe(true);
    }
    await expect(dialog.locator("[data-action=close]").first()).toBeInViewport();
    await dialog.locator("[data-action=close]").first().click();
  } finally {
    if (size) await player.setViewportSize(size);
    await strikeFight(gm, player, ids);
  }
});
