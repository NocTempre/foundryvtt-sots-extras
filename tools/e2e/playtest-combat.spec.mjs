/**
 * What the first playtest found missing in a fight: a GM's foe aims at a hero
 * from the row, more of a foe that is no Mook come in, a hero readied without
 * a token gets one, the beats stay clear of the fight, several points of one
 * Investigative ability go on an attack, and a critical may be dealt without
 * its dice so that other foes are struck. Invented names and numbers.
 */
import fs from "node:fs";
import { bring, expect, test } from "./fixtures.mjs";
import { aimAt, stageFight, strikeFight } from "./fight-stage.mjs";

const RULES = { critMargin: 4, critStep: 3, cleaveRank: 6, cleaveStep: 4, cleaveRange: 0, spendDice: 1, attackSpendBonus: 2 };
const foe = (/** @type {string} */ key) => ({ key, name: key, type: /** @type {const} */ ("npc"), system: { stats: { hitThreshold: 3, armor: 0 }, resources: { health: { min: -12, value: 30, max: 30 } } } });

test("a fight aims, grows and strikes as the table asks", async ({ gm, player }) => {
  fs.mkdirSync("aia-tmp/shots/playtest", { recursive: true });
  const ids = await stageFight(gm, player, "sots-extras playtest check", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Warfare: 12, Charm: 3 } },
    foe("brute"), foe("thug"),
  ]);
  const board = gm.locator("#sots-extras-carousel");
  const targets = () => gm.evaluate(() => [.../** @type {any} */ (game).user.targets].map((/** @type {any} */ x) => x.document.actorId));
  try {
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), RULES);
    // the beats stay in reach over the fight
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).update({ "flags.sots-extras.adventure.sections": [{ id: "a", title: "Arrive", clues: [] }, { id: "b", title: "Talk", clues: [] }] }), ids.scene);
    const beats = gm.locator("#sots-extras-dashboard .sots-screen-beats");
    await expect(beats).toBeVisible();
    await expect.poll(async () => {
      const [b, r] = [await beats.boundingBox(), await board.locator(".sots-carousel-round").boundingBox()];
      return Boolean(b && r && r.y >= b.y + b.height);
    }).toBe(true);

    // the GM opens the brute's card and aims it at the hero
    await board.locator(`[data-combatant-id="${ids.turns.brute}"] .sots-carousel-face`).click();
    await expect(board.locator(".is-card .sots-foe-name")).toHaveText("brute");
    const aim = (/** @type {string} */ key) => board.locator(`[data-combatant-id="${ids.turns[key]}"] [data-action=aim]`);
    await gm.waitForFunction(() => /** @type {any} */ (globalThis).canvas.tokens.placeables.every((/** @type {any} */ x) => x.targetArrows));
    await aim("hero").click();
    await expect.poll(targets).toEqual([ids.actors.hero]);
    await expect(aim("hero")).toHaveAttribute("aria-pressed", "true");
    await expect(board.locator(".sots-foe-aim")).toContainText("Hero");
    await gm.screenshot({ path: "aia-tmp/shots/playtest/aim.png" });
    await aim("hero").click();
    await expect.poll(targets).toEqual([]);

    // two more of the brute, who is no Mook
    await board.locator("[data-action=wave]").click();
    const asks = gm.locator(".sots-roll-dialog");
    await expect(asks.locator("[name=n]")).toHaveValue("1");
    await asks.locator("[name=n]").fill("2");
    await asks.locator("button[data-action=ok]").click();
    await expect(board.locator(".sots-carousel-turn")).toHaveCount(5);
    await gm.screenshot({ path: "aia-tmp/shots/playtest/more.png" });

    // several points of one ability, and a critical dealt without its dice
    const bar = player.locator("#sots-extras-carousel");
    const dialog = player.locator(".sots-roll-dialog");
    const card = player.locator("#sidebar .chat-message").last();
    const flag = () => player.evaluate(() => /** @type {any} */ (game).messages.contents.at(-1).getFlag("sots-extras", "card"));
    await aimAt(player, ids.tokens.brute);
    await bar.locator(".is-card [data-action=act]", { hasText: "Warfare" }).click({ button: "right" });
    await dialog.locator("[name=spend]").fill("12");
    await expect(dialog.locator("[name=point] option", { hasText: "Charm" })).toHaveText(["Charm (3)", "Charm ×2 (+4)", "Charm ×3 (+6)"]);
    await (await bring(dialog, "point")).selectOption({ label: "Charm ×2 (+4)" });
    await player.screenshot({ path: "aia-tmp/shots/playtest/points.png" });
    await dialog.locator("button[data-action=ok]").click();
    await expect.poll(async () => Boolean((await flag())?.damage?.crit)).toBe(true);
    expect(await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Charm").system.pool, ids.actors.hero)).toBe(1);
    const plain = (await flag()).damage.crit.total;
    await expect(card.locator(".sots-card-damage")).toContainText("at least 6, the points spent");
    await card.screenshot({ path: "aia-tmp/shots/playtest/critical.png" });
    await card.locator("[data-plain]").click();
    const left = (/** @type {string} */ key) => gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.system.resources.health.value, ids.tokens[key]);
    await expect.poll(() => left("brute")).toBe(30 - plain);
    await expect(card.locator("[data-sots-also]").first()).toBeVisible();
    await card.locator("[data-sots-also]", { hasText: "thug" }).click();
    await expect.poll(async () => (await flag()).targets.length).toBe(2);
    await card.locator("[data-sots-apply=health]").click();
    await expect.poll(() => left("thug")).toBeLessThan(30);
    // the card is drawn again once the damage is on it
    await expect(() => card.screenshot({ path: "aia-tmp/shots/playtest/struck.png" })).toPass();
  } finally {
    await gm.evaluate(() => {
      for (const x of [.../** @type {any} */ (game).user.targets]) x.setTarget(false, { releaseOthers: false });
    });
    await strikeFight(gm, player, ids);
  }
});
