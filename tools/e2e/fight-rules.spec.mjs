/**
 * What a fight's rules offer besides the hit: Mooks who share a turn, foes who
 * give up, flee or test Morale once the last who is no Mook falls, the end of
 * the fight, a ward said to have been up already, and a failed test that
 * succeeds at a cost. Invented names and numbers; all it made is deleted.
 */
import fs from "node:fs";
import { each, expect, test } from "./fixtures.mjs";
import { aimAt, stageFight, strikeFight } from "./fight-stage.mjs";
import { closeParty } from "./pools.mjs";

const SHOTS = "aia-tmp/shots/fight-rules";
const foe = (/** @type {string} */ name, /** @type {number} */ health, /** @type {number} */ refresh) => ({ key: name, name, type: /** @type {const} */ ("npc"), system: { stats: { hitThreshold: 1, armor: 0 }, resources: { health: { min: 0, value: health, max: health }, morale: { min: 0, value: health, max: health } } }, flags: { "sots-extras": { foe: { refresh } } } });
const RULES = { talentRank: 8, wardDivisor: 2, tables: { wards: [{ uses: 2, band: null, most: null }] } };

/**
 * Puts the party's Refresh tokens at a number, and says what they were: a new
 * scene asks about any left over, on top of the fight.
 * @param {import("@playwright/test").Page} gm
 * @param {{value: number, held: number}} to
 */
const tokensAt = async (gm, to) => {
  const had = await gm.evaluate(async (set) => {
    const { changeRefresh, refreshPool } = await import(new URL("/modules/sots-extras/scripts/sheet/pools.mjs", location.href).href);
    const was = { value: Number(refreshPool()?.value) || 0, held: Number(refreshPool()?.held) || 0 };
    if (refreshPool()) await changeRefresh(() => ({ ...set, ended: false }));
    return was;
  }, to);
  await closeParty(gm);
  return had;
};

test("Mooks share a turn, give up when their leader falls, and the fight offers to end", { tag: ["@core.63.7", "@core.64.11", "@core.84.2", "@core.84.3", "@core.337.1"] }, async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const had = await tokensAt(gm, { value: 0, held: 0 });
  const ids = await stageFight(gm, player, "sots-extras fight rules", [
    { key: "hero", name: "Bram", type: "pc", own: true, abilities: { Warfare: 8 } },
    foe("Boss", 9, 3), foe("Thug 1", 1, 1), foe("Thug 2", 1, 1), foe("Thug 3", 1, 1),
  ]);
  const card = gm.locator("#sidebar .chat-message");
  const now = () => gm.evaluate((id) => {
    const c = /** @type {any} */ (game).combats.get(id);
    return Object.fromEntries(c.combatants.map((/** @type {any} */ x) => [x.name, { turns: x.system.passingTurnsRemaining, down: x.defeated, left: x.getFlag("sots-extras", "left") ?? "" }]));
  }, ids.combat);
  const tokens = (/** @type {string} */ key) => gm.evaluate((uuid) => Boolean(/** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.getFlag("sots-extras", "foe").refreshed), ids.tokens[key]);
  try {
    // by hand, from a foe's own card: three who act as one
    const board = gm.locator("#sots-extras-carousel");
    const open = async (/** @type {string} */ key) => {
      await board.locator(`.sots-carousel-turn:not(.is-card)[data-combatant-id="${ids.turns[key]}"] .sots-carousel-face`).click();
      await expect(board.locator(`.is-card[data-combatant-id="${ids.turns[key]}"]`)).toBeVisible();
    };
    await open("Thug 1");
    await gm.screenshot({ path: `${SHOTS}/card.png` });
    await board.locator(".is-card [data-action=together]").click();
    const dialog = gm.locator(".sots-roll-dialog");
    await dialog.locator("label", { hasText: "Thug 2" }).click();
    await dialog.locator("label", { hasText: "Thug 3" }).click();
    await gm.screenshot({ path: `${SHOTS}/together.png` });
    await dialog.locator("button[data-action=ok]").click();
    await expect.poll(() => gm.evaluate((id) => new Set(/** @type {any} */ (game).combats.get(id).combatants.map((/** @type {any} */ c) => c._source.group).filter(Boolean)).size, ids.combat)).toBe(1);

    // the boss goes, and passes to the three at once
    await player.locator("#sidebar .chat-message").last().locator("[data-sots-pass]", { hasText: "Boss" }).click();
    const pass = card.last().locator("[data-sots-pass]");
    await expect(pass).toHaveText([/\(3\)$/u]);
    await card.last().screenshot({ path: `${SHOTS}/pass.png` });
    await pass.click();
    await expect.poll(async () => Object.values(await now()).map((x) => x.turns)).toEqual([0, 0, 0, 0, 0]);
    await expect(gm.locator("#sots-extras-carousel .is-now")).toHaveCount(3);
    await expect(card.last()).toContainText("have the turn, together");
    await gm.screenshot({ path: `${SHOTS}/turn.png` });

    // by hand, before anyone fell: nobody but the Mooks is ticked, and they fight on
    await open("Boss");
    await board.locator(".is-card [data-action=askFoes]").click();
    await expect(card.last().locator(".sots-ending-who input:checked")).toHaveCount(3);
    await expect(card.last().locator(".sots-ending-who input")).toHaveCount(4);
    await card.last().locator("[data-sots-ending=on]").click();
    await expect(gm.locator("[data-sots-ending]")).toHaveCount(0);

    // the last who is no Mook falls: the GM says what the others do
    await gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.update({ "system.resources.health.value": 0 }), ids.tokens.Boss);
    const lead = card.filter({ has: gm.locator("[data-sots-ending=on]") });
    await expect(lead).toHaveCount(1);
    await expect(lead.locator(".sots-ending-who label")).toHaveCount(3);
    await expect(player.locator("[data-sots-ending]")).toHaveCount(0);
    await lead.screenshot({ path: `${SHOTS}/lead.png` });
    const tick = async (/** @type {string[]} */ names) => {
      for (const label of await each(lead.locator(".sots-ending-who label"))) await label.locator("input").setChecked(names.includes(String(await label.textContent()).trim()));
    };

    // one flees, and gives nothing; one fails a test it cannot pass, and gives up
    await tick(["Thug 1"]);
    await lead.locator("[data-sots-ending=fled]").click();
    await expect.poll(async () => (await now())["Thug 1"]).toEqual({ turns: 0, down: true, left: "fled" });
    expect(await tokens("Thug 1")).toBe(false);
    await expect(lead.locator(".sots-ending-who label")).toHaveCount(2);
    await tick(["Thug 2"]);
    await lead.locator("[data-sots-ending-n]").fill("20");
    await lead.locator("[data-sots-ending=test]").click();
    const roll = gm.locator(".sots-roll-dialog button[data-action=ok]");
    await expect(roll.or(lead.locator(".sots-ending-who label", { hasText: "Thug 3" }))).not.toHaveCount(0);
    if (await roll.count()) await roll.click();
    await expect.poll(async () => (await now())["Thug 2"].left).toBe("gave");
    await expect.poll(() => tokens("Thug 2")).toBe(true);
    // taken back, it stands again
    await card.filter({ hasText: "Thug 2 give" }).locator("button", { hasText: "Undo" }).click();
    await expect.poll(async () => (await now())["Thug 2"]).toEqual({ turns: 0, down: false, left: "" });

    // the GM's own marks end it as well
    await gm.evaluate(([combat, ...left]) => /** @type {any} */ (game).combats.get(combat).updateEmbeddedDocuments("Combatant", left.map((id) => ({ _id: id, defeated: true }))), [ids.combat, ids.turns["Thug 2"], ids.turns["Thug 3"]]);
    const end = card.filter({ has: gm.locator("[data-sots-ending=end]") });
    await expect(end.first()).toContainText("No foe is left standing");
    await expect(end).toHaveCount(1);
    await end.screenshot({ path: `${SHOTS}/end.png` });
    await end.locator("[data-sots-ending=end]").click();
    await gm.locator(".application.dialog button[data-action=yes]").click();
    await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).combats.has(id), ids.combat)).toBe(false);
  } finally {
    await strikeFight(gm, player, ids);
    await tokensAt(gm, had);
  }
});

test("a ward may have been up already, and a failed test may succeed at a cost", { tag: ["@core.28.8", "@core.76.12", "@core.206.3", "@lf.26.1"] }, async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const ids = await stageFight(gm, player, "sots-extras foresight", [
    { key: "hero", name: "Bram", type: "pc", own: true, abilities: { Preparedness: 3, Prophecy: 1, Athletics: 1, Stealth: 3 } },
    { key: "seer", name: "Isolde", type: "pc", own: true, abilities: { "Forgotten Lore": 1 } },
    foe("Brute", 9, 1),
  ]);
  const pool = (/** @type {string} */ who, /** @type {string} */ name) => gm.evaluate(([id, n]) => /** @type {any} */ (game).actors.get(id).items.find((/** @type {any} */ i) => i.name === n && i.type.endsWith("Ability")).system.pool, [ids.actors[who], name]);
  const dialog = player.locator(".sots-roll-dialog");
  try {
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), RULES);
    await aimAt(gm, ids.tokens.hero);
    await gm.evaluate(async (uuid) => {
      const { rollFoeAttack } = await import(new URL("/modules/sots-extras/scripts/sheet/foe-rolls.mjs", location.href).href);
      void rollFoeAttack({ board: false, actor: /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor, name: "Club", ability: "warfare", bonus: 20, fixed: 6, tracks: ["health"], dodgeable: false });
    }, ids.tokens.Brute);
    const hit = player.locator("#sidebar .chat-message", { has: player.locator("[data-sots-foresaw]") });
    await expect(hit).toHaveCount(1);
    await hit.screenshot({ path: `${SHOTS}/foresaw.png` });
    await hit.locator("[data-sots-foresaw]").click();
    // below the Talent's rank, a point of Prophecy gives it
    await expect(dialog.locator("select[name=by] option")).toHaveText([/Bram \(1 Prophecy/u]);
    const weave = player.locator("#sidebar .chat-message [data-sots-weave]");
    const tested = player.locator("#sidebar .chat-message", { hasText: "Preparedness" }).last();
    // too hard to have seen coming: the test fails, and no ward is to be had for it
    await dialog.locator("[name=n]").fill("30");
    await player.screenshot({ path: `${SHOTS}/foresee.png` });
    await dialog.locator("button[data-action=ok]").click();
    await expect.poll(() => pool("hero", "Prophecy")).toBe(0);
    await expect(tested).toContainText("Difficulty 30");
    await expect(tested).toContainText(/Failure|Failed 1/u);
    await expect(weave).toHaveCount(0);
    // the point holds for the scene, so the next one costs none
    await hit.locator("[data-sots-foresaw]").click();
    await expect(dialog.locator("select[name=by] option")).toHaveText(["Bram"]);
    await dialog.locator("[name=n]").fill("1");
    await dialog.locator("button[data-action=ok]").click();
    await expect(tested).toContainText("Difficulty 1");
    await expect(tested).toContainText("Success");
    await expect(dialog).toHaveCount(0);
    await weave.click();
    await dialog.locator("button[data-action=ok]").click();
    await expect.poll(() => pool("seer", "Forgotten Lore")).toBe(0);
    // the ward now stands where the button was
    await expect(hit).toHaveCount(0);
    const ward = player.locator("#sidebar .chat-message [data-ward]");
    await expect(ward).toHaveText("With the ward: 3 to Health");
    await player.screenshot({ path: `${SHOTS}/warded.png` });
    await ward.click();
    await expect.poll(() => gm.evaluate((a) => {
      const h = /** @type {any} */ (game).actors.get(a).system.resources.health;
      return h.max - h.value;
    }, ids.actors.hero)).toBe(3);

    // a test that cannot be passed, out of a fight's reach
    void player.evaluate(async (a) => {
      const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href);
      void rollTest(/** @type {any} */ (game).actors.get(a).items.getName("Stealth"), { board: true });
    }, ids.actors.hero);
    await dialog.locator("[name=difficulty]").fill("20");
    await dialog.locator("button[data-action=ok]").click();
    const mine = player.locator("#sidebar .chat-message").last();
    await expect(mine.locator("[data-sots-retry]")).toBeVisible();
    await expect(mine.locator("[data-sots-cost]")).toHaveCount(0);
    const theirs = gm.locator("#sidebar .chat-message").last();
    await theirs.locator("[data-sots-cost=offer]").click();
    await gm.locator(".sots-roll-dialog [name=price]").fill("the lantern goes out");
    await gm.screenshot({ path: `${SHOTS}/price.png` });
    await gm.locator(".sots-roll-dialog button[data-action=ok]").click();
    await expect(mine).toContainText("the lantern goes out");
    await mine.screenshot({ path: `${SHOTS}/cost.png` });
    const total = await mine.evaluate((el) => /** @type {any} */ (game).messages.get(/** @type {any} */ (el).dataset.messageId).rolls[0].total);
    await mine.locator("[data-sots-cost=take]").click();
    await expect(theirs).toContainText("Success at a cost: the lantern goes out");
    await expect(mine.locator("[data-sots-retry]")).toHaveCount(0);
    expect(await mine.evaluate((el) => /** @type {any} */ (game).messages.get(/** @type {any} */ (el).dataset.messageId).rolls[0].total)).toBe(total);
  } finally {
    await gm.evaluate(() => {
      for (const x of [.../** @type {any} */ (game).user.targets]) x.setTarget(false, { releaseOthers: false });
    });
    await strikeFight(gm, player, ids);
  }
});
