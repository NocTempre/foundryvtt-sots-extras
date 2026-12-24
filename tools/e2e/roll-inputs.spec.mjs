/**
 * What the roll windows fill in can be typed over: a foe's fixed damage (or
 * dice instead), the Threshold an attack meets, Health's or Morale's, one
 * target's or every target's, and what a point spent on a
 * Threshold costs, which raises it for one attack. A General ability with no
 * ranks is tried by checking off a best thing in life. Invented names and
 * numbers.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { aimAt, stageFight, strikeFight } from "./fight-stage.mjs";

const SHOTS = "aia-tmp/shots/roll-inputs";
const RULES = { spendThreshold: 3, spendSoak: 4, bestBonus: 1 };

test("the numbers a roll window fills in are the table's to change", { tag: ["@core.17.12", "@core.35.6", "@core.51.21", "@core.66.9", "@core.158.14", "@lf.4.21"] }, async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const ids = await stageFight(gm, player, "sots-extras roll inputs", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Warfare: 3, Charm: 3 }, system: { stats: { hitThreshold: 3 } } },
    { key: "friend", name: "Friend", type: "pc", own: true, abilities: { Warfare: 3 }, system: { stats: { hitThreshold: 4 } } },
    { key: "brute", name: "brute", type: "npc", system: { stats: { hitThreshold: 4 }, resources: { health: { min: -12, value: 30, max: 30 } } } },
  ]);
  const roll = (/** @type {import("@playwright/test").Page} */ page, /** @type {string} */ what, /** @type {any} */ arg) => page.evaluate(async ([fn, actor, more]) => {
    const rolls = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
    const a = /** @type {any} */ (game).actors.get(actor);
    if (more.item) rolls[fn](a.items.getName(more.item), { board: true });
    else rolls[fn]({ actor: a, ...more, board: true });
  }, /** @type {const} */ ([what, arg.item ? ids.actors.hero : ids.actors.brute, arg]));
  const card = () => gm.evaluate(() => /** @type {any} */ (game).messages.contents.at(-1)?.getFlag("sots-extras", "card") ?? {});
  const threshold = () => gm.evaluate(async (id) => (await import(new URL("/modules/sots-extras/scripts/rules/round-boost.mjs", location.href).href)).statNow(/** @type {any} */ (game).actors.get(id), "hitThreshold"), ids.actors.hero);
  const dialog = gm.locator(".sots-roll-dialog");
  const mine = player.locator(".sots-roll-dialog");
  const go = async (/** @type {import("@playwright/test").Locator} */ d) => {
    await d.locator("button[data-action=ok]").click();
    await expect(d).toHaveCount(0);
  };
  const blow = { name: "A blow", ability: "warfare", bonus: 0, modifier: 2, fixed: 4, tracks: ["health"] };
  try {
    await gm.evaluate(async ([rules, id]) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "rules", rules);
      await g.actors.get(id).setFlag("sots-extras", "sheet", { best: [{ id: "b1", text: "a made-up delight", mark: false }, { id: "b2", text: "a second one", mark: false }] });
    }, /** @type {const} */ ([RULES, ids.actors.hero]));
    await aimAt(gm, ids.tokens.hero);

    // a foe's blow: the damage and the Threshold as they stand, both typed over
    await roll(gm, "rollFoeAttack", blow);
    await expect(dialog.locator("[name=fixed]")).toHaveValue("4");
    await expect(dialog.locator("[name=final]")).toHaveValue("3");
    await dialog.locator("[name=fixed]").fill("9");
    await dialog.locator("[name=final]").fill("1");
    await dialog.screenshot({ path: `${SHOTS}/foe.png` });
    await go(dialog);
    await expect.poll(async () => (await card()).damage?.total).toBe(9);
    expect((await card()).thresholds[0].health).toBe(1);
    await expect(gm.locator("#sidebar .chat-message").last()).toContainText("−2 by hand");
    await gm.locator("#sidebar .chat-message").last().screenshot({ path: `${SHOTS}/foe-card.png` });

    // left blank, the dice are rolled
    await roll(gm, "rollFoeAttack", blow);
    await dialog.locator("[name=fixed]").fill("");
    await dialog.locator("[name=final]").fill("1");
    await go(dialog);
    await expect.poll(async () => String((await card()).damage?.formula ?? "")).toContain("1d6");
    // and from the foe sheet's own damage button
    await roll(gm, "rollDamage", { ...blow, ability: "warfare" });
    await expect(dialog.locator("[name=fixed]")).toHaveValue("4");
    await dialog.locator("[name=fixed]").fill("6");
    await go(dialog);
    await expect.poll(() => gm.evaluate(() => {
      const m = /** @type {any} */ (game).messages.contents.at(-1);
      return [m.getFlag("sots-extras", "card")?.kind, m.rolls[0]?.total];
    })).toEqual(["damage", 6]);

    // Morale's Threshold, not Health's
    const says = { name: "A taunt", ability: "sway", bonus: 0, modifier: 0, tracks: ["morale"] };
    const stands = await gm.evaluate(async (id) => (await import(new URL("/modules/sots-extras/scripts/rules/round-boost.mjs", location.href).href)).statNow(/** @type {any} */ (game).actors.get(id), "moraleThreshold"), ids.actors.hero);
    await roll(gm, "rollFoeAttack", says);
    await expect(dialog.locator("[name=final]")).toHaveValue(String(stands));
    await dialog.locator("[name=final]").fill("1");
    await go(dialog);
    await expect.poll(async () => (await card()).thresholds?.[0]?.morale).toBe(1);
    await expect(gm.locator("#sidebar .chat-message").last().locator(".is-hit")).toContainText("Morale Threshold 1");

    // two targets: one number moves each one's own Threshold
    await gm.evaluate((uuids) => {
      for (const x of /** @type {any} */ (globalThis).canvas.tokens.placeables) x.setTarget(uuids.includes(x.document.uuid), { releaseOthers: false });
    }, [ids.tokens.hero, ids.tokens.friend]);
    await roll(gm, "rollFoeAttack", blow);
    await expect(dialog.locator("[name=final]")).toHaveCount(0);
    await dialog.locator("[name=metAll]").fill("2");
    await dialog.screenshot({ path: `${SHOTS}/several.png` });
    await go(dialog);
    await expect.poll(async () => (await card()).targets?.length).toBe(2);
    const both = await card();
    expect(Object.fromEntries(both.targets.map((/** @type {any} */ x, /** @type {number} */ i) => [x.name, both.thresholds[i].health]))).toEqual({ Hero: 5, Friend: 6 });
    await gm.locator("#sidebar .chat-message").last().screenshot({ path: `${SHOTS}/several-card.png` });
    await aimAt(gm, ids.tokens.hero);

    // two points typed for a Threshold: one attack meets it raised, and then it is as it was
    await roll(player, "spendInvestigative", { item: "Charm" });
    await mine.locator("[name=boost][value=hitThreshold]").check();
    await mine.locator("[name=spend]").fill("2");
    await mine.screenshot({ path: `${SHOTS}/spend.png` });
    await go(mine);
    await expect.poll(threshold).toBe(6);
    await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Charm").system.pool, ids.actors.hero)).toBe(1);
    await roll(gm, "rollFoeAttack", blow);
    await expect(dialog.locator("[name=final]")).toHaveValue("6");
    await go(dialog);
    await expect.poll(async () => (await card()).thresholds?.[0]?.health).toBe(6);
    await expect.poll(threshold).toBe(3);

    // a hero's Difficulty typed over the Threshold decides the hit on the card
    await aimAt(player, ids.tokens.brute);
    await roll(player, "rollTest", { item: "Warfare" });
    await expect(mine.locator("[name=difficulty]")).toHaveValue("4");
    await mine.locator("[name=difficulty]").fill("1");
    await go(mine);
    await expect.poll(async () => (await card()).thresholds?.[0]?.health).toBe(1);
    await expect(player.locator("#sidebar .chat-message").last().locator(".is-hit")).toBeVisible();

    // no ranks in Burglary: a best thing in life lets the hero try, and is the test's only one
    await roll(player, "rollTest", { item: "Burglary" });
    await mine.locator("[data-sots-best]").click();
    await player.locator("#context-menu .context-item", { hasText: "a made-up delight" }).click();
    await mine.screenshot({ path: `${SHOTS}/best.png` });
    await go(mine);
    const last = player.locator("#sidebar .chat-message").last();
    await expect(last.locator(".sots-best-icon.is-used")).toHaveAttribute("aria-label", "Tried with no ranks, for a best thing in life: a made-up delight");
    await expect(last.locator("[data-sots-best]")).toHaveCount(0);
    await last.screenshot({ path: `${SHOTS}/best-card.png` });
    expect(await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "sheet").best.map((/** @type {any} */ b) => b.mark), ids.actors.hero)).toEqual([true, false]);
    // one with ranks needs none to be tried: the other is offered for its bonus, off until picked
    await roll(player, "rollTest", { item: "Health" });
    await expect(mine.locator("[name=spend]")).toBeVisible();
    await expect(mine.locator("[data-sots-best]")).toHaveAttribute("aria-label", "What is Best in Life? +1");
    await expect(mine.locator("[name=best]")).toHaveValue("");
    await mine.locator("[data-action=close]").first().click();
  } finally {
    await strikeFight(gm, player, ids);
  }
});
