/**
 * The boards a right click opens: what the die needs, the points a step at a
 * time, a pick for each value of a table with Off and Custom, the last number
 * typed over, the damage a hit does set by hand, and Save changes, which
 * writes what has a home of its own and can be undone. Invented names and numbers.
 */
import fs from "node:fs";
import { bring, expect, test, toPageOf } from "./fixtures.mjs";
import { aimAt, stageFight, strikeFight } from "./fight-stage.mjs";

const SHOTS = "aia-tmp/shots/boards";
const RULES = {
  rangeRaise: 2, handRange: 2, coverExposed: 1, coverMost: 3, attackSpendBonus: 3, generalSpendBonus: 3, maneuverLoss: 1, bestBonus: 1,
  tables: {
    difficulty: [{ n: 3, name: "Mild" }, { n: 4, name: "Fair" }, { n: 6, name: "Grim" }],
    ranges: ["Nose", "Room", "Street", "Field", "Horizon"].map((name) => ({ name, distance: null })),
  },
};

test("each value on a board can be changed for the roll, and saved where it lives", async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const ids = await stageFight(gm, player, "sots-extras boards check", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Warfare: 6, Athletics: 5, Charm: 2 }, items: [
      { name: "Long fork", type: "sots-extras.ability", system: { kind: "attack", ability: "warfare", tracks: ["health"], damage: { modifier: 1, fixed: 0 }, ranges: [1] } },
    ] },
    { key: "brute", name: "brute", type: "npc", system: { stats: { hitThreshold: 4, armor: 2 }, resources: { health: { min: -12, value: 30, max: 30 } } }, items: [
      { name: "Claw", type: "sots-extras.ability", system: { kind: "attack", ability: "warfare", tracks: ["health"], bonus: 2, damage: { modifier: 0, fixed: 5 }, ranges: [1] } },
    ] },
  ]);
  const board = (/** @type {import("@playwright/test").Page} */ page) => page.locator(".sots-roll-dialog");
  const open = async (/** @type {import("@playwright/test").Page} */ page, /** @type {string} */ name) => {
    void page.evaluate(async ([id, n]) => {
      const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href);
      void rollTest(/** @type {any} */ (game).actors.get(id).items.getName(n), { board: true });
    }, /** @type {const} */ ([ids.actors.hero, name]));
    await expect(board(page)).toHaveCount(1);
  };
  const press = async (/** @type {import("@playwright/test").Page} */ page, /** @type {string} */ action) => {
    await board(page).locator(`button[data-action=${action}]`).last().click();
    await expect(board(page)).toHaveCount(0);
  };
  const on = (/** @type {import("@playwright/test").Page} */ page, /** @type {string} */ name) => board(page).locator(`[name="${name}"]`);
  try {
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), RULES);
    await expect.poll(() => player.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules").coverMost)).toBe(3);

    // a test: its Difficulty by name, the points a step at a time, and what the die needs
    await open(player, "Athletics");
    await board(player).locator("[data-level='6']").click();
    await expect(on(player, "final")).toHaveValue("6");
    await board(player).locator("[data-stack='1']").click();
    await board(player).locator("[data-stack='1']").click();
    await expect(on(player, "spend")).toHaveValue("2");
    await expect(board(player).locator(".sots-odds strong")).toHaveText("Needs 4 or more");
    await expect(board(player).locator(".sots-odds li.is-hit")).toHaveText(["4", "5", "6"]);
    await board(player).screenshot({ path: `${SHOTS}/test.png` });
    // nothing on it has a home to be saved to
    await expect(board(player).locator("button[data-action=save]")).toBeDisabled();
    // a click on the pile rolls, as Roll once does
    const before = await player.evaluate(() => /** @type {any} */ (game).messages.size);
    await board(player).locator(".sots-pile").click();
    await expect(board(player)).toHaveCount(0);
    await expect.poll(() => player.evaluate(() => /** @type {any} */ (game).messages.size)).toBe(before + 1);

    // an attack: cover off by default, any of its table's, or one of the roller's own
    await aimAt(player, ids.tokens.brute);
    await open(player, "Warfare");
    await expect(on(player, "difficulty")).toHaveValue("4");
    await expect(on(player, "on.cover").locator("option").first()).toHaveText("Off");
    await expect(on(player, "on.cover").locator("option").last()).toHaveText("Custom");
    await expect(on(player, "on.cover.n")).toBeHidden();
    await on(player, "on.cover").selectOption({ label: "Full cover (+2)" });
    await expect(on(player, "final")).toHaveValue("6");
    await on(player, "on.cover").selectOption("custom");
    await on(player, "on.cover.label").fill("Hanging laundry");
    await on(player, "on.cover.n").fill("1");
    await expect(on(player, "final")).toHaveValue("5");
    await (await bring(board(player), "maneuver")).fill("");
    await on(player, "spend").fill("6");
    await on(player, "effect").fill("9");
    await player.screenshot({ path: `${SHOTS}/attack.png` });
    await press(player, "ok");
    const card = player.locator("#sidebar .chat-message").filter({ has: player.locator(".sots-card-targets") }).last();
    await expect(card.locator(".sots-card-how summary")).toHaveText("Difficulty 5 = 4 + 1");
    await expect(card.locator(".sots-card-how li", { hasText: "Hanging laundry" })).toHaveCount(1);
    await expect(card.locator(".is-hit")).toContainText("Threshold 5");
    // the damage set by hand is what the hit does, with no Armor off it
    await expect(card.locator(".sots-card-damage")).toHaveText("9 damage, as set by hand");
    await expect(gm.locator("#sidebar .chat-message").last().locator("[data-sots-apply=health]")).toHaveText("Apply 9 to Health");

    // a best thing in life is offered before the die too: the die needs less, and the card says which went to it
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).setFlag("sots-extras", "sheet", { best: [{ id: "b1", text: "Plum brandy", mark: false }, { id: "b2", text: "A quiet stair", mark: false }] }), ids.actors.hero);
    const best = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "sheet").best.map((/** @type {any} */ b) => Boolean(b.mark)), ids.actors.hero);
    await open(player, "Athletics");
    await on(player, "difficulty").fill("5");
    await expect(board(player).locator(".sots-odds strong")).toHaveText("Needs 5 or more");
    const menu = player.locator("#context-menu .context-item");
    await board(player).locator("[data-sots-best]").click();
    await expect(menu).toHaveText(["Off", "Plum brandy", "A quiet stair"]);
    // once it has opened
    await menu.nth(1).hover();
    await player.screenshot({ path: `${SHOTS}/best-board.png` });
    await menu.nth(1).click();
    await expect(board(player).locator(".sots-best-icon.is-on")).toHaveAttribute("aria-label", "What is Best in Life? +1: Plum brandy");
    await expect(on(player, "final")).toHaveValue("5");
    await expect(board(player).locator(".sots-odds strong")).toHaveText("Needs 4 or more");
    await board(player).screenshot({ path: `${SHOTS}/best-picked.png` });
    await press(player, "ok");
    const lucky = player.locator("#sidebar .chat-message").filter({ has: player.locator(".sots-best-icon.is-used") }).last();
    await expect(lucky.locator(".sots-best-icon.is-used")).toHaveAttribute("aria-label", "+1 for a best thing in life: Plum brandy");
    await expect(lucky.locator("[data-sots-best]")).toHaveCount(0);
    await expect.poll(best).toEqual([true, false]);
    const thrown = await player.evaluate(() => {
      const m = /** @type {any} */ (game).messages.contents.findLast((/** @type {any} */ x) => x.type === "abilityTest");
      return [m.rolls[0].total, m.rolls[0].dice[0].total];
    });
    expect(thrown[0]).toBe(thrown[1] + 1);
    // a click asks nothing: the same icon by the result then opens the same menu, and the pick goes on the roll
    await player.evaluate(async (id) => (await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href)).rollTest(/** @type {any} */ (game).actors.get(id).items.getName("Athletics"), { difficulty: 1 }), ids.actors.hero);
    const after = player.locator("#sidebar .chat-message").last();
    await after.locator("[data-sots-best]").click();
    await expect(menu).toHaveText(["A quiet stair"]);
    await menu.first().hover();
    await player.screenshot({ path: `${SHOTS}/best-card.png` });
    await menu.first().click();
    await expect(after.locator(".sots-best-icon.is-used")).toHaveAttribute("aria-label", "+1 for a best thing in life: A quiet stair");
    await after.screenshot({ path: `${SHOTS}/best-used.png` });
    await expect.poll(best).toEqual([true, true]);
    // a miss it turns into a hit rolls its damage on the same card
    const threshold = (/** @type {number} */ n) => gm.evaluate(([uuid, to]) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.update({ "system.stats.hitThreshold": to }), /** @type {const} */ ([ids.tokens.brute, n]));
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).setFlag("sots-extras", "sheet", { best: [{ id: "b3", text: "Fresh ink", mark: false }] }), ids.actors.hero);
    await threshold(30);
    await player.evaluate(async (id) => (await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href)).rollTest(/** @type {any} */ (game).actors.get(id).items.getName("Warfare")), ids.actors.hero);
    const swing = player.locator("#sidebar .chat-message").last();
    await expect(swing.locator("[data-sots-best]")).toHaveCount(1);
    await expect(swing.locator(".is-hit, .sots-card-damage")).toHaveCount(0);
    // the card keeps the Threshold it was rolled against: put it one above the total
    const swung = String(await swing.getAttribute("data-message-id"));
    await gm.evaluate(async (id) => {
      const m = /** @type {any} */ (game).messages.get(id);
      await m.setFlag("sots-extras", "card", { thresholds: [{ health: m.rolls[0].total + 1, morale: 30 }] });
    }, swung);
    await expect(swing).toContainText("misses");
    const cards = await player.locator("#sidebar .chat-message").count();
    await swing.locator("[data-sots-best]").click();
    await menu.first().click();
    await expect(swing.locator(".is-hit")).toHaveCount(1);
    await expect(swing.locator(".sots-card-damage")).toHaveCount(1);
    await expect(player.locator("#sidebar .chat-message")).toHaveCount(cards);
    await swing.screenshot({ path: `${SHOTS}/best-hit.png` });
    await threshold(4);
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render({ force: true }), ids.actors.hero);
    await expect(player.locator(".sots-hero .sots-best .sots-best-icon")).toHaveAttribute("aria-label", /one to a roll it relates to: \+1 on the die/u);
    await toPageOf(player.locator(".sots-hero .sots-best"));
    await player.locator(".sots-hero .sots-best").first().screenshot({ path: `${SHOTS}/best-sheet.png` });
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.close(), ids.actors.hero);

    // the player may save to the weapon, and not to the foe
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Warfare").update({ "system.pool": 6 }), ids.actors.hero);
    await open(player, "Warfare");
    await on(player, "difficulty").fill("7");
    await on(player, "on.cover").selectOption({ label: "Full cover (+2)" });
    await expect(board(player).locator("button[data-action=save]")).toBeDisabled();
    await on(player, "damageModifier").fill("3");
    await expect(board(player).locator(".sots-saves")).toContainText("Long fork");
    await press(player, "save");
    const damage = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Long fork").system.damage.modifier, ids.actors.hero);
    await expect.poll(damage).toBe(3);

    // the GM saves the Threshold, the cover and an entry of their own
    await aimAt(gm, ids.tokens.brute);
    await open(gm, "Warfare");
    await on(gm, "difficulty").fill("7");
    await on(gm, "on.cover").selectOption({ label: "Full cover (+3)" });
    await expect(board(gm).locator(".sots-saves")).toContainText("Health Threshold 7");
    await gm.screenshot({ path: `${SHOTS}/save.png` });
    await press(gm, "save");
    const stands = () => gm.evaluate((uuid) => {
      const a = /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor;
      return [a.system.stats.hitThreshold, a.flags["sots-extras"]?.now?.cover?.health ?? 0];
    }, ids.tokens.brute);
    await expect.poll(stands).toEqual([7, 3]);
    await open(gm, "Warfare");
    await expect(on(gm, "final")).toHaveValue("10");
    await expect(on(gm, "on.cover").locator("option:checked")).toHaveText("Full cover (+3)");
    await on(gm, "on.cover").selectOption("custom");
    await on(gm, "on.cover.label").fill("Hanging laundry");
    await on(gm, "on.cover.n").fill("1");
    await press(gm, "save");
    await expect.poll(() => gm.evaluate(() => (/** @type {any} */ (game).settings.get("sots-extras", "rules").tables.ownValues ?? []).length)).toBe(1);
    await open(gm, "Warfare");
    await on(gm, "on.cover").selectOption({ label: "Hanging laundry (+1)" });
    await expect(on(gm, "final")).toHaveValue("8");
    await press(gm, "close");
    // a foe's attack saves to its own item
    const claw = () => gm.evaluate((id) => {
      const s = /** @type {any} */ (game).actors.get(id).items.getName("Claw").system;
      return [s.bonus, s.damage.modifier, s.damage.fixed];
    }, ids.actors.brute);
    const strike = (/** @type {string} */ how) => gm.evaluate(async ([id, fn, uuid]) => {
      const { [fn]: roll } = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
      const { attackOf } = await import(new URL("/modules/sots-extras/scripts/sheet/ability-item.mjs", location.href).href);
      for (const x of /** @type {any} */ (globalThis).canvas.tokens.placeables) x.setTarget(x.document.uuid === uuid, { releaseOthers: false });
      const actor = /** @type {any} */ (game).actors.get(id);
      void roll({ board: true, actor, ...attackOf(actor.items.getName("Claw")) });
    }, /** @type {const} */ ([ids.actors.brute, how, ids.tokens.hero]));
    await strike("rollFoeAttack");
    await expect(on(gm, "bonus")).toHaveValue("2");
    await on(gm, "bonus").fill("4");
    await on(gm, "damageModifier").fill("3");
    await on(gm, "fixed").fill("6");
    await gm.screenshot({ path: `${SHOTS}/foe.png` });
    await press(gm, "save");
    await expect.poll(claw).toEqual([4, 3, 6]);
    // damage alone, set by hand: that much and no Armor off it, on a card with nothing of an attack's
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).update({ "system.stats.armor": 2 }), ids.actors.hero);
    await strike("rollDamage");
    await on(gm, "effect").fill("5");
    await press(gm, "ok");
    const alone = gm.locator("#sidebar .chat-message").last();
    await expect(alone.locator("[data-sots-apply=health]")).toHaveText("Apply 5 to Health");
    await expect(alone.locator(".sots-card-damage, .sots-card-extra")).toHaveCount(0);

    // the player whose turn it is saves the range, through the GM, and the GM takes it back
    const range = () => gm.evaluate((id) => Object.values(/** @type {any} */ (game).combats.get(id).getFlag("sots-extras", "field")?.ranges ?? {}).map(Number).filter(Boolean), ids.combat);
    await open(player, "Warfare");
    await on(player, "on.range").selectOption("3");
    const named = String(await on(player, "on.range").locator("option:checked").textContent()).trim();
    await press(player, "save");
    await expect.poll(range).toEqual([3]);
    await gm.locator("#sidebar .chat-message", { hasText: named }).last().locator("button", { hasText: "Undo" }).click();
    await expect.poll(range).toEqual([]);

    // the first save taken back
    const saved = gm.locator("#sidebar .chat-message", { hasText: "Health Threshold 7" }).last();
    await saved.screenshot({ path: `${SHOTS}/saved.png` });
    await saved.locator("button", { hasText: "Undo" }).click();
    await expect.poll(stands).toEqual([4, 0]);
  } finally {
    await strikeFight(gm, player, ids);
  }
});
