/**
 * What is Best in Life? used after the die, wherever a hero is told to have
 * failed: its circle on the sheet mends a failed Morale test and a missed Sway
 * attack, the player has the icon on a test the GM rolled for them, a failure
 * let stand crosses it out, and points added after the die leave its bonus be.
 * Made-up values; all it made is deleted.
 */
import { expect, test } from "./fixtures.mjs";
import { aimAt, giveBest, stageFight, strikeFight } from "./fight-stage.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const RULES = { bestBonus: 1, moraleTest: 4, tables: { moraleBands: [{}, { name: "Shaky", edge: 1, penalty: 1 }, { name: "Frantic", edge: 6, penalty: 2 }, { name: "Gone", edge: 11 }] } };
const last = (/** @type {Page} */ page) => page.locator("#sidebar .chat-message", { has: page.locator(".dice-total") }).last();

test("a best thing in life counts on a failed Morale test and a missed Sway attack", async ({ gm, player }) => {
  const ids = await stageFight(gm, player, "sots-extras best late", [
    { key: "hero", name: "Mira", type: "pc", own: true, abilities: { Sway: 5 } },
    { key: "foe", name: "Brute", type: "npc", system: { stats: { hitThreshold: 4 } } },
  ]);
  const { hero } = ids.actors;
  const marks = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "sheet").best.filter((/** @type {any} */ b) => b.mark).length, hero);
  const setMorale = (/** @type {number} */ n) => gm.evaluate(([id, to]) => /** @type {any} */ (game).actors.get(id).items.find((/** @type {any} */ i) => i.system.resourceId === "morale" && i.system.linkToResource).update({ "system.pool": to }).then(() => undefined), /** @type {const} */ ([hero, n]));
  const out = (/** @type {Page} */ page) => page.locator("#sidebar .chat-message .sots-band-card", { hasText: "out of the scene" });
  /** The next test this seat rolls is one short, whatever the die says. */
  const shortBy1 = (/** @type {Page} */ page) => page.evaluate(() => /** @type {any} */ (globalThis).Hooks.once("preCreateChatMessage", (/** @type {any} */ m) => {
    void m.updateSource({ "system.difficulty.base": m.rolls[0].total + 1 });
  }));
  /** Falls into the first Morale band and fails its test by one. */
  const failMorale = async (/** @type {Page} */ page) => {
    await setMorale(3);
    await setMorale(-2);
    const button = page.locator("#sidebar .chat-message [data-sots-band-test=morale]").last();
    await expect(button).toBeVisible();
    await shortBy1(page);
    await button.click();
    await expect(last(page).locator("[data-sots-stands]")).toHaveCount(1);
  };
  const circle = (/** @type {number} */ n) => player.locator(".sots-hero .sots-best [data-kind=best]").nth(n);
  try {
    await gm.evaluate((r) => /** @type {any} */ (game).settings.set("sots-extras", "rules", r), RULES);
    await giveBest(gm, hero);
    for (const page of [gm, player]) {
      await page.evaluate(() => {
        const ui = /** @type {any} */ (globalThis).ui;
        ui.sidebar.expand?.();
        ui.sidebar.changeTab("chat", "primary");
      });
    }
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render({ force: true }), hero);
    await expect(circle(3)).toHaveCount(1);
    const were = await out(gm).count();

    // the circle on the sheet is used on the test that waits for it
    await failMorale(player);
    await circle(0).dispatchEvent("click");
    await expect(last(player).locator(".sots-best-icon.is-used")).toHaveCount(1);
    await expect(last(player)).toContainText("Success");
    await expect(last(player).locator("[data-sots-stands]")).toHaveCount(0);
    expect([await marks(), await out(gm).count()]).toEqual([1, were]);
    await last(player).screenshot({ path: "aia-tmp/shots/best-late/morale.png" });

    // rolled by the GM, it is still the player's to use
    await failMorale(gm);
    await last(player).locator("[data-sots-best]").click();
    await player.locator("#context-menu .context-item", { hasText: "A quiet stair" }).click();
    await expect(last(gm)).toContainText("Success");
    expect([await marks(), await out(gm).count()]).toEqual([2, were]);

    // let stand, it is over: the icon is crossed out, and a circle is a mark alone
    await failMorale(player);
    await last(player).locator("[data-sots-stands]").click();
    await expect(out(gm)).toHaveCount(were + 1);
    await expect(last(player).locator(".sots-best-icon.is-used")).toHaveAttribute("aria-label", /settled/u);
    await expect(last(player).locator("[data-sots-best]")).toHaveCount(0);
    await circle(2).dispatchEvent("click");
    await expect.poll(marks).toBe(3);
    await expect(last(player)).toContainText(/Failure|Failed/u);

    // a Sway attack that missed by one
    await setMorale(3);
    await aimAt(player, ids.tokens.foe);
    await gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.update({ "system.resources.morale": { max: 20, value: 20 } }), ids.tokens.foe);
    await player.evaluate(() => /** @type {any} */ (globalThis).Hooks.once("createChatMessage", (/** @type {any} */ m) => {
      const short = m.rolls[0].total + 1;
      void m.update({ "system.difficulty.base": short, "flags.sots-extras.card.thresholds": [{ health: short, morale: short }] });
    }));
    await player.evaluate(async (id) => (await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href)).rollTest(/** @type {any} */ (game).actors.get(id).items.getName("Sway")), hero);
    await expect(last(player)).toContainText("misses");
    await circle(3).dispatchEvent("click");
    await expect(last(player).locator(".is-hit")).toHaveCount(1);
    await expect.poll(marks).toBe(4);
    await last(player).screenshot({ path: "aia-tmp/shots/best-late/sway.png" });

    // points added after the die leave the bonus on it
    await giveBest(gm, hero);
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "pointsAfter", true));
    await player.evaluate(async (id) => {
      const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
      void rollTest(/** @type {any} */ (game).actors.get(id).items.getName("Sway"), { difficulty: 30 });
    }, hero);
    const add = player.locator(".sots-add-dialog");
    await expect(add).toBeVisible();
    await last(player).locator("[data-sots-best]").dispatchEvent("click");
    await player.locator("#context-menu .context-item", { hasText: "Fresh ink" }).click();
    await expect(last(player).locator(".sots-best-icon.is-used")).toHaveCount(1);
    await add.locator("[name=n]").fill("2");
    await add.locator("button[data-action=ok]").click();
    await expect.poll(() => gm.evaluate(() => {
      const [roll] = /** @type {any} */ (game).messages.contents.findLast((/** @type {any} */ m) => m.type === "abilityTest").rolls;
      return roll.total - roll.dice[0].total;
    })).toBe(3);
  } finally {
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "pointsAfter", false));
    await strikeFight(gm, player, ids);
  }
});

test("on a bigger miss a best thing in life stays offered while the others can help, and is crossed out once they cannot", { tag: ["@antagonist.best-late.17", "@antagonist.best-late.19"] }, async ({ gm, player }) => {
  const ids = await stageFight(gm, player, "sots-extras late help", [
    { key: "hero", name: "Mira", type: "pc", own: true, abilities: { Sway: 5 } },
    { key: "ally", name: "Karla", type: "pc", own: true, abilities: { Trustworthy: 3 } },
    { key: "foe", name: "Brute", type: "npc", system: { stats: { hitThreshold: 4 } } },
  ]);
  const { hero, ally } = ids.actors;
  const setMorale = (/** @type {number} */ n) => gm.evaluate(([id, to]) => /** @type {any} */ (game).actors.get(id).items.find((/** @type {any} */ i) => i.system.resourceId === "morale" && i.system.linkToResource).update({ "system.pool": to }).then(() => undefined), /** @type {const} */ ([hero, n]));
  const trust = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Trustworthy").system.pool, ally);
  const total = () => gm.evaluate(() => /** @type {any} */ (game).messages.contents.findLast((/** @type {any} */ m) => m.type === "abilityTest").rolls[0].total);
  const out = gm.locator("#sidebar .chat-message .sots-band-card", { hasText: "out of the scene" });
  const card = last(player);
  /** Falls into the first Morale band and fails its test by so much. */
  const failBy = async (/** @type {number} */ n, /** @type {Record<string, unknown>} */ also = {}) => {
    await setMorale(3);
    await setMorale(-2);
    const button = player.locator("#sidebar .chat-message [data-sots-band-test=morale]").last();
    await expect(button).toBeVisible();
    const cards = await player.locator("#sidebar .chat-message .dice-total").count();
    await player.evaluate(([by, more]) => /** @type {any} */ (globalThis).Hooks.once("preCreateChatMessage", (/** @type {any} */ m) => {
      void m.updateSource({ "system.difficulty.base": m.rolls[0].total + by, .../** @type {any} */ (more) });
    }), /** @type {const} */ ([n, also]));
    await button.click();
    await expect(player.locator("#sidebar .chat-message .dice-total")).toHaveCount(cards + 1);
  };
  try {
    await gm.evaluate((r) => /** @type {any} */ (game).settings.set("sots-extras", "rules", r), { ...RULES, generalSpendBonus: 3, attackSpendBonus: 3 });
    await giveBest(gm, hero);
    for (const page of [gm, player]) {
      await page.evaluate(() => {
        const ui = /** @type {any} */ (globalThis).ui;
        ui.sidebar.expand?.();
        ui.sidebar.changeTab("chat", "primary");
      });
    }
    const were = await out.count();

    // four short: the glass stays lit, the card says what is missing, and nothing is decided yet
    await failBy(4);
    await expect(card).toContainText("Short by 4: +1 for a best thing in life, and 3 more from the others.");
    await expect(card.locator("[data-sots-best]")).toHaveCount(1);
    await expect(card.locator("[data-sots-stands]")).toHaveCount(1);
    const fell = await total();
    await player.mouse.move(5, 5);
    await card.screenshot({ path: "aia-tmp/shots/best-late/short.png" });
    // the ally's point goes on it, and one best thing is then enough
    await card.locator("[data-sots-late-help]").click();
    await expect(card).toContainText("sots-extras late help ally helps with Trustworthy: +3");
    await expect(card).toContainText("A best thing in life would mend this.");
    await expect(card.locator("[data-sots-late-help]")).toHaveCount(0);
    expect([await total(), await trust(), await out.count()]).toEqual([fell + 3, 2, were]);
    await card.locator("[data-sots-best]").click();
    await player.locator("#context-menu .context-item", { hasText: "Plum brandy" }).click();
    await expect(card).toContainText("Success");
    await expect(card.locator("[data-sots-stands], [data-sots-short]")).toHaveCount(0);
    expect([await total(), await out.count()]).toEqual([fell + 4, were]);
    await player.mouse.move(5, 5);
    await card.screenshot({ path: "aia-tmp/shots/best-late/mended.png" });

    // the best thing first: it still waits for the others
    await failBy(4);
    // a point spent since the card was drawn: nothing is added, and the player is told
    const stale = await total();
    const setTrust = (/** @type {number} */ n) => gm.evaluate(([id, to]) => /** @type {any} */ (game).actors.get(id).items.getName("Trustworthy").update({ "system.pool": to }).then(() => undefined), /** @type {const} */ ([ally, n]));
    await setTrust(0);
    await expect.poll(() => player.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Trustworthy").system.pool, ally)).toBe(0);
    await card.locator("[data-sots-late-help]").click();
    await expect(player.locator("#notifications")).toContainText("That point is gone.");
    await expect(card.locator("[data-sots-late-help]")).toHaveCount(0);
    expect([await total(), await trust()]).toEqual([stale, 0]);
    await setTrust(2);
    await player.evaluate(() => /** @type {any} */ (globalThis).ui.chat.updateMessage(/** @type {any} */ (game).messages.contents.at(-1)));
    await card.locator("[data-sots-best]").click();
    await player.locator("#context-menu .context-item", { hasText: "A quiet stair" }).click();
    await expect(card).toContainText("Short by 3: the others may still help.");
    await card.locator("[data-sots-late-help]").click();
    await expect(card).toContainText("Success");
    expect([await trust(), await out.count()]).toEqual([1, were]);

    // a missed attack takes the same help
    await setMorale(3);
    const showFoes = (/** @type {string} */ to) => gm.evaluate((v) => /** @type {any} */ (game).settings.set("sots-extras", "foeSeen", v), to);
    await showFoes("tracks");
    await expect.poll(() => player.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "foeSeen"))).toBe("tracks");
    await aimAt(player, ids.tokens.foe);
    await gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.update({ "system.resources.morale": { max: 20, value: 20 } }), ids.tokens.foe);
    await player.evaluate(() => /** @type {any} */ (globalThis).Hooks.once("createChatMessage", (/** @type {any} */ m) => {
      const short = m.rolls[0].total + 3;
      void m.update({ "system.difficulty.base": short, "flags.sots-extras.card.thresholds": [{ health: short, morale: short }] });
    }));
    await player.evaluate(async (id) => (await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href)).rollTest(/** @type {any} */ (game).actors.get(id).items.getName("Sway")), hero);
    // a Threshold kept from the players gives nothing away; one they see says how far short it fell
    await expect(card).toContainText("A miss: the others may still help.");
    await showFoes("all");
    await expect(card).toContainText("Short by 3: +1 for a best thing in life, and 2 more from the others.");
    await card.screenshot({ path: "aia-tmp/shots/best-late/missed.png" });
    await card.locator("[data-sots-late-help]").click();
    await expect(card.locator(".is-hit")).toHaveCount(1);
    await expect(card.locator(".sots-card-damage")).toHaveCount(1);
    expect(await trust()).toBe(0);

    // seven short takes two points of theirs and the best thing
    await giveBest(gm, hero);
    await setTrust(2);
    await setMorale(3);
    const before = await out.count();
    await failBy(7);
    await expect(card).toContainText("Short by 7: +1 for a best thing in life, and 6 more from the others.");
    await card.locator("[data-sots-late-help]").click();
    await expect(card).toContainText("Short by 4");
    await card.locator("[data-sots-late-help]").click();
    await expect(card).toContainText("A best thing in life would mend this.");
    // let stand after help, it does what it does once
    await card.locator("[data-sots-stands]").click();
    await expect(out).toHaveCount(before + 1);
    await expect(card.locator("[data-sots-best], [data-sots-late-help]")).toHaveCount(0);

    // two press Help at once: one point is taken, and the GM can give it back
    await setTrust(3);
    await failBy(4);
    const pressed = await total();
    await expect(last(gm).locator("[data-sots-late-help]")).toHaveCount(1);
    // held first: the slower press may land on a button already gone
    const presses = await Promise.all([card, last(gm)].map((at) => at.locator("[data-sots-late-help]").elementHandle()));
    await Promise.all(presses.map((button) => button.evaluate((el) => {
      /** @type {HTMLElement} */ (el).click();
    })));
    await expect(card).toContainText("A best thing in life would mend this.");
    await expect(last(gm).locator("[data-sots-late-help]")).toHaveCount(0);
    expect([await total(), await trust()]).toEqual([pressed + 3, 2]);
    await expect(card.getByRole("button", { name: "Undo the points" })).toHaveCount(0);
    await last(gm).getByRole("button", { name: "Undo the points" }).click();
    await expect.poll(trust).toBe(3);
    await card.locator("[data-sots-stands]").click();
    await expect(out).toHaveCount(before + 2);

    // a Difficulty the GM hides is not given away, by words, glass or help
    await failBy(4, { "system.difficulty.hidden": true });
    await expect(card).not.toContainText(/Short by|mend this/u);
    await expect(card.locator("[data-sots-best]")).toHaveCount(1);
    await expect(card.locator("[data-sots-late-help]")).toHaveCount(0);
    await expect(out).toHaveCount(before + 3);

    // in a contest or a chase a side's one point has its place on the board
    await failBy(4, { "flags.sots-extras.pursuit": true });
    await expect(card.locator("[data-sots-best]")).toHaveCount(1);
    await expect(card.locator("[data-sots-late-help], [data-sots-short]")).toHaveCount(0);
    await expect(out).toHaveCount(before + 4);

    // nobody has a point left: crossed out at once, and the failure does what it does
    await setTrust(0);
    await failBy(4);
    await expect(card.locator(".sots-best-icon.is-used")).toHaveCount(1);
    await expect(card).toContainText("Neither a best thing in life nor the others' help can mend this.");
    await expect(card.locator("[data-sots-best], [data-sots-stands], [data-sots-late-help]")).toHaveCount(0);
    await expect(out).toHaveCount(before + 5);
    await player.mouse.move(5, 5);
    await card.screenshot({ path: "aia-tmp/shots/best-late/crossed.png" });
  } finally {
    await strikeFight(gm, player, ids);
  }
});
