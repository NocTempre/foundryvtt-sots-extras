/**
 * The optional rules, each turned on for its own check: a hero and a foe
 * resist a maneuver by a test, a hero adds points once the die is seen, and a
 * villain takes half while a Mook stands. Then the tally of a hero being
 * built. Made-up values; all it made is deleted and every switch is put back.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { aimAt, stageFight, strikeFight } from "./fight-stage.mjs";

const KEYS = ["maneuverTest", "pointsAfter", "mooksGuard"];
const RULES = {
  buildGeneral: 20, buildTracks: 12, buildTrackMin: 3, buildBonus: 1,
  tables: { buildPoints: [{ players: "1+", points: 9 }], heroTiers: [{ name: "Green", tracks: 9, trackMin: 2, general: 15, fewer: 2 }] },
};

test("optional rules, and the tally of a new hero", async ({ gm, player }) => {
  fs.mkdirSync("aia-tmp/shots/options", { recursive: true });
  const foe = (/** @type {number} */ n) => ({ stats: { hitThreshold: 2, armor: 0 }, resources: { health: { min: -12, value: n, max: n }, morale: { min: -12, value: n, max: n } } });
  const ids = await stageFight(gm, player, "sots-extras options check", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Warfare: 8, Athletics: 6, Health: 10, Morale: 2 } },
    { key: "villain", name: "villain", type: "npc", system: foe(30) },
    { key: "mook", name: "mook", type: "npc", system: foe(1) },
  ]);
  const turn = (/** @type {string} */ key, /** @type {boolean} */ on) => gm.evaluate(([k, v]) => /** @type {any} */ (game).settings.set("sots-extras", k, v), /** @type {const} */ ([key, on]));
  const dialog = player.locator(".sots-roll-dialog");
  const card = (/** @type {import("@playwright/test").Page} */ page) => page.locator("#sidebar .chat-message").filter({ has: page.locator(".sots-card-targets") }).last();
  const attack = async (/** @type {string} */ maneuver) => {
    await expect(dialog).toHaveCount(0);
    void player.evaluate(async (id) => { const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href); void rollTest(/** @type {any} */ (game).actors.get(id).items.getName("Warfare")); }, ids.actors.hero);
    if (maneuver) await dialog.locator("[name=maneuver]").fill(maneuver);
    await dialog.locator("[name=difficulty]").fill("2");
  };
  try {
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), RULES);
    // the module's settings list each switch, off
    expect(await gm.evaluate((keys) => keys.map((k) => { const s = /** @type {any} */ (game).settings.settings.get(`sots-extras.${k}`); return s.config && !/** @type {any} */ (game).settings.get("sots-extras", k) && !/** @type {any} */ (game).i18n.localize(s.name).startsWith("SOTS"); }), KEYS)).toEqual([true, true, true]);

    // a maneuver: the foe's GM spends enough that the test cannot fail
    await turn("maneuverTest", true);
    await aimAt(player, ids.tokens.villain);
    await attack("into the canal");
    await dialog.locator("[name=spend]").fill("2");
    await dialog.locator("button[data-action=ok]").click();
    await expect(card(gm)).toContainText("into the canal");
    await expect(card(gm).locator("[data-sots-maneuver]")).toHaveCount(0);
    await expect(card(player).locator("[data-sots-resist]")).toBeDisabled();
    await card(gm).locator("[data-sots-resist]").click();
    const asked = gm.locator(".sots-roll-dialog");
    await asked.locator("[name=n]").fill("9");
    await gm.screenshot({ path: "aia-tmp/shots/options/foe-resists.png" });
    await asked.locator("button[data-action=ok]").click();
    await expect(card(gm)).toContainText("Resisted");
    const health = (/** @type {string} */ uuid) => gm.evaluate((u) => /** @type {any} */ (foundry).utils.fromUuidSync(u).actor.system.resources.health.value, uuid);
    expect(await health(ids.tokens.villain)).toBe(21);

    // the foe's maneuver: the player's own test, with no points and a Difficulty no die reaches
    await aimAt(gm, ids.tokens.hero);
    await gm.evaluate(async (uuid) => {
      const { post } = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
      await post(/** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor, "1d6 + 10", "shove", { kind: "attack", ability: "warfare", name: "shove", maneuver: "off the roof", tracks: ["health"] });
    }, ids.tokens.villain);
    await expect(card(player)).toContainText("off the roof");
    await card(player).locator("[data-sots-resist]").click();
    await dialog.locator("button[data-action=ok]").click();
    await expect(card(player)).toContainText("accepted the effect");
    await turn("maneuverTest", false);

    // points after the die: no field for them before, and the attack's damage waits for them
    await turn("pointsAfter", true);
    await aimAt(player, ids.tokens.villain);
    const pool = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Warfare").system.pool, ids.actors.hero);
    const had = await pool();
    await gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.update({ "system.stats.hitThreshold": 8 }), ids.tokens.villain);
    await attack("");
    await expect(dialog.locator("[name=spend]")).toHaveCount(0);
    await dialog.locator("[name=difficulty]").fill("8");
    await dialog.locator("button[data-action=ok]").click();
    const add = player.locator(".sots-add-dialog");
    await expect(add).toContainText("against 8");
    await player.screenshot({ path: "aia-tmp/shots/options/after.png" });
    expect(await card(player).locator(".sots-card-damage").count()).toBe(0);
    await add.locator("[name=n]").fill("6");
    await add.locator("button[data-action=ok]").click();
    await expect(card(player).locator(".sots-card-damage")).toHaveCount(await player.evaluate(() => (/** @type {any} */ (game).messages.contents.at(-1).rolls[0].terms[0].total + 6 >= 8 ? 1 : 0)));
    await expect.poll(pool).toBe(had - 6);
    expect(await player.evaluate(() => { const m = /** @type {any} */ (game).messages.contents.at(-1); return [m.rolls[0].total - m.rolls[0].terms[0].total, m.system.spend]; })).toEqual([6, 6]);
    await turn("pointsAfter", false);

    // half on the villain while the Mook stands, and all of it once it has fallen
    await gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.update({ "system.stats.hitThreshold": 2 }), ids.tokens.villain);
    const takes = async () => {
      await gm.evaluate(async ([a, uuid]) => {
        const { post } = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
        await post(/** @type {any} */ (game).actors.get(a), "7", "hit", { kind: "damage", ability: "warfare", tracks: ["health"], targets: [{ uuid, name: "villain" }] });
      }, [ids.actors.hero, ids.tokens.villain]);
      return String(await gm.locator("#sidebar .chat-message").last().locator("[data-sots-apply]").first().textContent());
    };
    expect(await takes()).toContain("7");
    await turn("mooksGuard", true);
    expect(await takes()).toContain("3");
    await gm.evaluate(([c, t]) => /** @type {any} */ (game).combats.get(c).combatants.get(t).update({ defeated: true }), [ids.combat, ids.turns.mook]);
    expect(await takes()).toContain("7");
    await turn("mooksGuard", false);

    // a hero being built: what its ranks come to, and what they may
    await player.evaluate(async (id) => { const s = /** @type {any} */ (game).actors.get(id).sheet; await s.render({ force: true }); s.changeTab("abilities", "primary"); s.setPosition({ left: 110, top: 20, width: 900, height: 960 }); }, ids.actors.hero);
    const line = (/** @type {string} */ key) => player.locator(`.sots-build [data-line=${key}]`);
    await expect(line("general")).toHaveText("General 14 / 20");
    await expect(line("tracks")).toHaveText("Health and Morale 12 / 12 (each at least 3)");
    await expect(line("investigative")).toHaveText("Investigative 0 / 9");
    await player.locator(".sots-build select").selectOption("Green");
    await expect(line("general")).toHaveText("General 14 / 15");
    await expect(line("tracks")).toHaveText("Health and Morale 12 / 9");
    await expect(line("tracks")).toHaveClass(/is-over/);
    await expect(line("investigative")).toHaveText("Investigative 0 / 7");
    await player.locator(".sots-build").scrollIntoViewIfNeeded();
    await player.screenshot({ path: "aia-tmp/shots/options/build.png" });
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).setFlag("sots-extras", "sheet", { advanceEarned: 1 }), ids.actors.hero);
    await expect(player.locator(".sots-build")).toHaveCount(0);
  } finally {
    for (const key of KEYS) await turn(key, false);
    await strikeFight(gm, player, ids);
  }
});
