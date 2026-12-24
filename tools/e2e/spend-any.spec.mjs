/**
 * The Spend buttons on a hero's card in a fight: any General ability as the
 * attack or as a test, its damage filled in from the rules and typed over, and
 * an Investigative spend picked in its window.
 * Invented names and numbers; all it made is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { aimAt, giveBest, stageFight, strikeFight, withoutBest } from "./fight-stage.mjs";

const SHOTS = "aia-tmp/shots/spend-any";
/** A picture once what it shows has settled: chat draws a card again as the hit is worked out. */
const shoot = (/** @type {import("@playwright/test").Locator} */ what, /** @type {string} */ name) => expect(() => what.screenshot({ path: `${SHOTS}/${name}.png`, timeout: 3000 })).toPass();

test("any ability is spent from the fight card, a General one as the attack too", { tag: ["@core.38.14", "@core.39.6", "@core.79.6"] }, async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const ids = await stageFight(gm, player, "sots-extras spend check", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { "Warfare": 8, "Athletics": 9, "Preparedness": 5, "Burglary": 8, "Charm": 2, "Spot Frailty": 1 } },
    { key: "brute", name: "brute", type: "npc", system: { stats: { hitThreshold: 3, moraleThreshold: 4, armor: 0, grit: 0 }, resources: { health: { min: -12, value: 30, max: 30 }, morale: { min: -12, value: 30, max: 30 } } } },
  ]);
  try {
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "rules", { generalDamage: "1d8", bestBonus: 1 }));
    await giveBest(gm, ids.actors.hero);
    await aimAt(player, ids.tokens.brute);
    const bar = player.locator("#sots-extras-carousel");
    const dialog = player.locator(".sots-roll-dialog");
    const card = player.locator("#sidebar .chat-message").last();
    const flag = () => player.evaluate(() => /** @type {any} */ (game).messages.contents.at(-1).getFlag("sots-extras", "card"));
    const pool = (/** @type {string} */ name) => gm.evaluate(([id, n]) => /** @type {any} */ (game).actors.get(id).items.getName(n).system.pool, [ids.actors.hero, name]);
    const general = bar.locator(".is-card [data-action=useAny][data-kind=generalAbility]");
    await expect(general).toBeVisible();
    await player.screenshot({ path: `${SHOTS}/card.png` });

    // as the attack: the ability picked, its own points, the foe's Threshold, and the damage as the rules have it
    await general.click();
    const ability = dialog.locator("[name=anyAbility]");
    await expect(ability.locator("option", { hasText: "Warfare" })).toHaveCount(0);
    await ability.selectOption({ label: "Athletics (9 left)" });
    await expect(dialog.locator(".sots-board-head b")).toHaveText("Athletics");
    await expect(dialog).toHaveCount(1);
    await expect(dialog.locator("[name=difficulty]")).toHaveValue("3");
    await expect(dialog.locator("[name=damageDice]")).toHaveValue("1d8");
    await dialog.locator("[data-switch=morale]").click();
    await expect(dialog.locator("[name=difficulty]")).toHaveValue("4");
    await dialog.locator("[data-switch=health]").click();
    await dialog.locator("[name=spend]").fill("4");
    await shoot(dialog, "attack");
    await dialog.locator("button[data-action=ok]").click();
    await expect(dialog).toHaveCount(0);
    await expect.poll(async () => (await flag())?.damage?.formula).toBe("1d8min4");
    expect((await flag()).tracks).toEqual(["health"]);
    expect(await pool("Athletics")).toBe(5);
    await shoot(card, "hit");
    const { total } = (await flag()).damage;
    await gm.locator("#sidebar .chat-message").last().locator("[data-sots-apply=health]").first().click();
    await expect.poll(() => gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.system.resources.health.value, ids.tokens.brute)).toBe(30 - total);

    // against Morale, with the damage typed over
    await general.click();
    await ability.selectOption({ label: "Athletics (5 left)" });
    await expect(dialog.locator(".sots-board-head b")).toHaveText("Athletics");
    await dialog.locator("[data-switch=morale]").click();
    await dialog.locator("[name=damageDice]").fill("2d4");
    await dialog.locator("[name=spend]").fill("3");
    await dialog.locator("button[data-action=ok]").click();
    await expect(dialog).toHaveCount(0);
    await expect.poll(async () => (await flag())?.damage?.formula).toBe("1d4min3 + 1d4");
    expect((await flag()).tracks).toEqual(["morale"]);

    // as a test: no Threshold, no damage, and Warfare is on offer
    await general.click();
    await dialog.locator("[data-switch=test]").click();
    await expect(dialog.locator("[name=damageDice]")).toHaveCount(0);
    await expect(ability.locator("option", { hasText: "Warfare" })).toHaveCount(1);
    await ability.selectOption({ label: "Preparedness (5 left)" });
    await expect(dialog.locator(".sots-board-head b")).toHaveText("Preparedness");
    await expect(dialog).toHaveCount(1);
    await dialog.locator("[name=spend]").fill("1");
    await shoot(dialog, "test");
    await dialog.locator("button[data-action=ok]").click();
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => pool("Preparedness")).toBe(4);
    expect((await flag())?.kind).toBeUndefined();

    // an Investigative point
    await bar.locator(".is-card [data-action=useAny][data-kind=investigativeAbility]").click();
    await ability.selectOption({ label: "Charm (2 left)" });
    await expect(dialog.locator(".sots-board-head b")).toHaveText("Charm");
    await shoot(dialog, "investigative");
    await dialog.locator("button[data-action=ok]").click();
    await expect(dialog).toHaveCount(0);
    await expect.poll(() => pool("Charm")).toBe(1);

    // Fast Hands: its own Difficulty, less when the target may notice, once a round
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "rules", { pocketTest: 5, pocketSeen: 2, bestBonus: 1 }));
    const pocket = () => player.evaluate(async (id) => {
      const { pickPocket } = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
      void pickPocket(/** @type {any} */ (game).actors.get(id).items.getName("Burglary"), "Fast Hands");
    }, ids.actors.hero);
    await expect.poll(() => player.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules").pocketTest)).toBe(5);
    await pocket();
    await expect(card).toContainText("Burglary");
    expect(await player.evaluate(() => /** @type {any} */ (game).messages.contents.at(-1).system.difficulty.base)).toBe(5);
    await expect.poll(() => gm.evaluate((id) => Boolean(/** @type {any} */ (game).actors.get(id).items.getName("Burglary").getFlag("sots-extras", "pocketAt")), ids.actors.hero)).toBe(true);
    // each result, the attacks and the tests, offers What is Best in Life?
    await expect.poll(() => withoutBest(player)).toEqual({ seen: ["Athletics", "Athletics", "Preparedness", "Burglary"], bare: [], dry: [] });
    await pocket();
    await expect(dialog).toContainText("was used already this round");
    await dialog.locator("[name='on.seen']").selectOption({ value: "seen" });
    await expect(dialog.locator("[name=final]")).toHaveValue("3");
    await shoot(dialog, "pocket");
    await player.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);

    // a defeated hero: the windows say what is left to them
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).setFlag("sots-extras", "bands", [{ track: "health", band: 3, name: "Down", penalty: 0 }]), ids.actors.hero);
    await expect.poll(() => player.evaluate((id) => /** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "bands")?.length, ids.actors.hero)).toBe(1);
    await bar.locator(".is-card [data-action=act]", { hasText: "Warfare" }).click();
    await expect(dialog).toContainText("is defeated and can take no action");
    await shoot(dialog, "defeated");
    await player.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await bar.locator(".is-card [data-action=useAny][data-kind=investigativeAbility]").click();
    await ability.selectOption({ label: "Charm (1 left)" });
    await expect(dialog.locator(".sots-board-head b")).toHaveText("Charm");
    await expect(dialog).not.toContainText("is defeated");
    // any but a Social one or an Allegiance says so
    await ability.selectOption({ label: "Spot Frailty (1 left)" });
    await expect(dialog).toContainText("only an Allegiance or a Social ability may be spent");
    await shoot(dialog, "pleads");
  } finally {
    await strikeFight(gm, player, ids);
  }
});
