/**
 * The optional rules, each turned on for its own check: a hero and a foe
 * resist a maneuver by a test, a hero adds points once the die is seen, a
 * villain takes half while a Mook stands, and a hero has neither bloodshed nor
 * Corruption. Then the tally of a hero being
 * built. Made-up values; all it made is deleted and every switch is put back.
 */
import fs from "node:fs";
import { bring, expect, test } from "./fixtures.mjs";
import { aimAt, stageFight, strikeFight } from "./fight-stage.mjs";
import { openWalk, stepRows } from "./walk.mjs";

const KEYS = ["maneuverTest", "pointsAfter", "mooksGuard", "noMelee", "lowMagic"];
const RULES = {
  halfDivisor: 2, buildGeneral: 20, buildTracks: 12, buildTrackMin: 3, buildBonus: 1, buildSpheres: 1, unratedDamage: 1,
  tables: { heroSteps: stepRows("investigative", "general", "tracks", "sorcery"), buildPoints: [{ players: "1+", points: 9 }], heroTiers: [{ name: "Green", tracks: 9, trackMin: 2, general: 15, fewer: 2 }] },
};

test("optional rules, and the tally of a new hero", { tag: ["@core.11.12", "@core.11.13", "@core.14.2", "@core.219.9", "@core.219.13", "@core.220.12", "@core.221.10", "@core.225.7", "@core.226.16", "@lf.30.11"] }, async ({ gm, player }) => {
  fs.mkdirSync("aia-tmp/shots/options", { recursive: true });
  const foe = (/** @type {number} */ n) => ({ stats: { hitThreshold: 2, armor: 0 }, resources: { health: { min: -12, value: n, max: n }, morale: { min: -12, value: n, max: n } } });
  const ids = await stageFight(gm, player, "sots-extras options check", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Warfare: 8, Athletics: 6, Health: 10, Morale: 2 } },
    { key: "villain", name: "villain", type: "npc", system: foe(30) },
    { key: "mook", name: "mook", type: "npc", system: foe(1) },
  ]);
  // a switch is turned once the player's own copy has it too: their next window is built from it
  const turn = async (/** @type {string} */ key, /** @type {boolean} */ on) => {
    await gm.evaluate(([k, v]) => /** @type {any} */ (game).settings.set("sots-extras", k, v), /** @type {const} */ ([key, on]));
    await player.waitForFunction(([k, v]) => /** @type {any} */ (game).settings.get("sots-extras", k) === v, /** @type {const} */ ([key, on]));
  };
  const dialog = player.locator(".sots-roll-dialog");
  const card = (/** @type {import("@playwright/test").Page} */ page) => page.locator("#sidebar .chat-message").filter({ has: page.locator(".sots-card-targets") }).last();
  const attack = async (/** @type {string} */ maneuver) => {
    await expect(dialog).toHaveCount(0);
    void player.evaluate(async (id) => {
      const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
      void rollTest(/** @type {any} */ (game).actors.get(id).items.getName("Warfare"), { board: true });
    }, ids.actors.hero);
    if (maneuver) await (await bring(dialog, "maneuver")).fill(maneuver);
    await dialog.locator("[name=difficulty]").fill("2");
  };
  try {
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), RULES);
    // each switch stands in the window of the optional rules, off
    expect(await gm.evaluate((keys) => keys.map((k) => {
      const g = /** @type {any} */ (game);
      const s = g.settings.settings.get(`sots-extras.${k}`);
      return !s.config && !g.settings.get("sots-extras", k) && !g.i18n.localize(s.name).startsWith("SOTS");
    }), KEYS)).toEqual(KEYS.map(() => true));

    // a maneuver: the foe's GM spends enough that the test cannot fail
    await turn("maneuverTest", true);
    await aimAt(player, ids.tokens.villain);
    await attack("into the canal");
    await dialog.locator("[name=spend]").fill("2");
    await dialog.locator("button[data-action=ok]").click();
    await expect(card(gm)).toContainText("into the canal");
    await expect(card(gm).locator("[data-sots-maneuver]")).toHaveCount(0);
    await expect(card(player).locator("[data-sots-resist]")).toBeDisabled();
    await card(gm).locator("[data-sots-resist]").click({ button: "right" });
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
    await card(player).locator("[data-sots-resist]").click({ button: "right" });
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
    // the points are taken first, and the card says so a moment later
    await expect.poll(() => player.evaluate(() => {
      const m = /** @type {any} */ (game).messages.contents.at(-1);
      return [m.rolls[0].total - m.rolls[0].terms[0].total, m.system.spend];
    })).toEqual([6, 6]);
    await turn("pointsAfter", false);

    // half on the villain while the Mook stands, and all of it once it has fallen
    await gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.update({ "system.stats.hitThreshold": 2 }), ids.tokens.villain);
    const takes = async (/** @type {"health"|"morale"} */ track = "health") => {
      await gm.evaluate(async ([a, uuid, track]) => {
        const { post } = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
        await post(/** @type {any} */ (game).actors.get(a), "7", "hit", { kind: "damage", ability: "warfare", tracks: [track], targets: [{ uuid, name: "villain" }] });
      }, [ids.actors.hero, ids.tokens.villain, track]);
      return String(await gm.locator("#sidebar .chat-message").last().locator("[data-sots-apply]").first().textContent());
    };
    expect(await takes()).toContain("7");
    await turn("mooksGuard", true);
    // nobody is marked as the villain yet, so nobody is guarded
    expect(await takes()).toContain("7");
    await gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.sheet.render({ force: true }), ids.tokens.villain);
    const mark = gm.locator('.sots-foe-foot [name="flags.sots-extras.foe.villain"]');
    await mark.check();
    await expect.poll(() => gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.getFlag("sots-extras", "foe")?.villain, ids.tokens.villain)).toBe(true);
    await gm.locator(".sots-extras", { has: mark }).last().screenshot({ path: "aia-tmp/shots/options/villain.png" });
    await gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.sheet.close(), ids.tokens.villain);
    expect(await takes()).toContain("3");
    await expect(gm.locator("#sidebar .chat-message").last()).toContainText("half while Mooks guard the villain");
    expect(await takes("morale")).toBe("Apply 3 to Morale");
    await gm.evaluate(([c, t]) => /** @type {any} */ (game).combats.get(c).combatants.get(t).update({ defeated: true }), [ids.combat, ids.turns.mook]);
    expect(await takes()).toContain("7");
    await turn("mooksGuard", false);

    // a hero being built: what its ranks come to, and what they may
    await player.evaluate(async (id) => {
      const s = /** @type {any} */ (game).actors.get(id).sheet;
      await s.render({ force: true });
      s.changeTab("abilities", "primary");
      s.setPosition({ left: 110, top: 20, width: 900, height: 960 });
      await s.edit("character");
    }, ids.actors.hero);
    const { walk, line, close } = await openWalk(player);
    await expect(await line(2, "general")).toHaveText("14 / 20 General");
    await expect(await line(3, "tracks")).toHaveText("12 / 12 Health and Morale (each at least 3)");
    await expect(await line(1, "investigative")).toContainText("0 / 10 Investigative");
    await walk.locator("[name=tier]").selectOption("Green");
    await expect(await line(1, "investigative")).toContainText("0 / 8 Investigative");
    await expect(await line(2, "general")).toHaveText("14 / 15 General");
    await expect(await line(3, "tracks")).toHaveText("12 / 9 Health and Morale");
    await expect(await line(3, "tracks")).toHaveClass(/is-over/u);

    // no bloodshed: what only hurts Health leaves the sheet and the count, and Sorcery hurts Morale; the foe keeps its own
    const row = (/** @type {string} */ name) => player.locator(".sots-hero :is(.sots-row, .sots-grow-row)", { has: player.locator(".sots-name", { hasText: name }) });
    const hurts = (/** @type {string} */ uuid, /** @type {string} */ name) => gm.evaluate(async ([u, n]) => {
      const { roleOf } = await import(new URL("/modules/sots-extras/scripts/sheet/abilities.mjs", location.href).href);
      return roleOf(/** @type {any} */ (foundry).utils.fromUuidSync(u).items.getName(n), "sots-extras").hurts;
    }, [uuid, name]);
    await expect(row("Warfare")).toHaveCount(1);
    await turn("noMelee", true);
    await expect(row("Warfare")).toHaveCount(0);
    await expect(await line(2, "general")).toHaveText("6 / 15 General");
    expect(await hurts(`Actor.${ids.actors.hero}`, "Sorcery")).toEqual(["morale"]);
    await turn("noMelee", false);
    await expect(row("Warfare")).toHaveCount(1);
    expect(await hurts(`Actor.${ids.actors.hero}`, "Sorcery")).toEqual(["health", "morale"]);

    // no Corruption, and an ability made by hand that gives Sorcery in its place
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 960 } }), ids.actors.hero);
    const mine = gm.locator(".sots-hero");
    const group = mine.locator("[data-category=Sorcerer]");
    const editing = (/** @type {string} */ what) => gm.evaluate(([id, w]) => /** @type {any} */ (game).actors.get(id).sheet.edit(w), [ids.actors.hero, what]);
    await editing("sheet");
    await group.locator("[data-action=addAbility]").click();
    // the new ability's own sheet opens, to be named; it is put away here
    const own = gm.locator(".application:has(.inv-sheet-root--sheet_item)");
    await expect(own).toHaveCount(1);
    await own.locator("header [data-action=close]").click();
    await expect(own).toHaveCount(0);
    await editing("character");
    const made = group.locator(".sots-row").last();
    await made.locator(".sots-name").click({ button: "right" });
    await gm.locator(".sots-roll-dialog [data-action=toggleControls]").click();
    await gm.locator("#context-menu li", { hasText: "What it does" }).click();
    const does = gm.locator("dialog.application", { hasText: "What it does" });
    await does.locator("[name=opens]").check();
    await does.locator("button[data-action=ok]").click();
    await made.locator("[data-field=rating]").fill("2");
    await made.locator("[data-field=rating]").press("Tab");
    await expect(await line(4, "spheres")).toHaveText("0 / 2 Sorcerous Spheres");
    const corruption = await gm.evaluate((id) => {
      const i = /** @type {any} */ (game).actors.get(id).items.find((/** @type {any} */ x) => x.getFlag("sots-extras", "role")?.corruption);
      return i && { id: i.id, name: i.name };
    }, ids.actors.hero);
    await gm.evaluate(([a, i]) => /** @type {any} */ (game).actors.get(a).items.get(i).update({ "system.rating": 1 }), [ids.actors.hero, corruption.id]);
    await expect(await line(4, "spheres")).toHaveText("0 / 3 Sorcerous Spheres (only one ability may give Sorcery)");
    await turn("lowMagic", true);
    await expect(row(corruption.name)).toHaveCount(0);
    await expect(await line(4, "spheres")).toHaveText("0 / 2 Sorcerous Spheres");
    // its Sorcery stands without Corruption
    void player.evaluate(async (id) => {
      const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
      void rollTest(/** @type {any} */ (game).actors.get(id).items.getName("Sorcery"), { board: true });
    }, ids.actors.hero);
    await expect(dialog).toBeVisible();
    await expect(dialog).not.toContainText("No ranks in Corruption");
    await player.screenshot({ path: "aia-tmp/shots/options/own-sorcery.png" });
    await dialog.locator("[data-action=close]").click();
    await turn("lowMagic", false);
    await expect(row(corruption.name)).toHaveCount(1);
    await expect(await line(1, "investigative")).toContainText("3 / 8 Investigative");
    await player.screenshot({ path: "aia-tmp/shots/options/build.png" });
    // a ready-made hero has its own ranks, and one more for each player fewer than it is made for
    await gm.evaluate(async ([id, rules]) => {
      await /** @type {any} */ (game).settings.set("sots-extras", "rules", { ...rules, readyPlayers: 4, buildPlayers: 2 });
      await /** @type {any} */ (game).actors.get(id).setFlag("sots-extras", "sheet", { printed: 6 });
    }, /** @type {const} */ ([ids.actors.hero, RULES]));
    await expect(await line(1, "investigative")).toContainText("3 / 8 Investigative");
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).setFlag("sots-extras", "sheet", { printed: 5 }), ids.actors.hero);
    await expect(await line(1, "investigative")).toContainText("3 / 7 Investigative");
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).setFlag("sots-extras", "sheet", { advanceEarned: 1 }), ids.actors.hero);
    await expect(walk.locator("[data-line]")).toHaveCount(0);
    await close();
  } finally {
    for (const key of KEYS) await turn(key, false);
    await strikeFight(gm, player, ids);
  }
});
