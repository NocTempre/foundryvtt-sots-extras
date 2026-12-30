/**
 * Who is out of a fight, with made-up values: a foe out of Health is marked
 * defeated and back when the hit is undone; a hero who fails a band's test is
 * unconscious, bleeds in the second band until an ally stabilizes them, and
 * back once healed; a broken Morale is counted and a possession gains by it; a
 * foe's pool is spent on its attack; and the GM brings in a wave of Mooks.
 * All it made is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { aimAt, stageFight, strikeFight } from "./fight-stage.mjs";

const bands = (/** @type {string} */ a) => [{}, { name: `${a} one`, edge: 2, penalty: 1 }, { name: `${a} two`, edge: 5, penalty: 2 }, { name: `${a} three`, edge: 8 }];
// a band's test nobody passes, and one to stabilize that nobody fails
const RULES = { healthTest: 30, moraleTest: 30, stabilizeTest: 1, bleedLoss: 1, bleedEvery: 10, healOther: 2, healSelf: 1, healDivisor: 2, healFull: 1, brokenBonus: 1, maneuverLoss: 2, waveLow: 2, waveHigh: 3, tables: { healthBands: bands("Health"), moraleBands: bands("Morale") } };

test("foes and heroes drop out of a fight and come back, and a wave comes in", { tag: ["@core.78.4", "@core.78.7", "@core.79.3", "@core.82.3", "@core.83.9", "@core.154.8", "@core.163.1.5", "@lf.9.1", "@lf.9.2"] }, async ({ gm, player }) => {
  fs.mkdirSync("aia-tmp/shots/injury", { recursive: true });
  const ids = await stageFight(gm, player, "sots-extras injury check", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Health: 10, Morale: 10 } },
    { key: "friend", name: "Friend", type: "pc", own: true, abilities: { "Bind Wounds": 8, "Leechcraft": 2 } },
    { key: "boss", name: "Boss", type: "npc", system: { resources: { health: { value: 10, max: 10 }, morale: { value: 10, max: 10 } } }, flags: { "sots-extras": { foe: { pools: [{ id: "pool1", name: "Cunning", value: 6, max: 6 }] } } } },
    { key: "mook", name: "Mook", type: "npc", system: { resources: { health: { value: 1, max: 1 }, morale: { value: 1, max: 1 } } } },
  ]);
  const combatant = (/** @type {string} */ key) => gm.evaluate(([c, t]) => {
    const x = /** @type {any} */ (game).combats.get(c).combatants.get(t);
    return { out: x.defeated, marks: [...x.actor.statuses].sort((x, y) => (x < y ? -1 : Number(x > y))) };
  }, /** @type {const} */ ([ids.combat, ids.turns[key]]));
  const track = (/** @type {string} */ name, /** @type {number} */ n) => gm.evaluate(([id, name, n]) => /** @type {any} */ (game).actors.get(id).items.find((/** @type {any} */ i) => i.name === name && i.system.linkToResource).update({ "system.pool": n }), /** @type {const} */ ([ids.actors.hero, name, n]));
  const health = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).system.resources.health.value, ids.actors.hero);
  const card = (/** @type {import("@playwright/test").Page} */ page, /** @type {string} */ text) => page.locator("#sidebar .chat-message", { hasText: text }).last();
  try {
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), RULES);
    const boss = (/** @type {number} */ n) => gm.evaluate(([uuid, n]) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.update({ "system.resources.health.value": n }), /** @type {const} */ ([ids.tokens.boss, n]));
    await boss(0);
    await expect.poll(() => combatant("boss")).toEqual({ out: true, marks: ["dead"] });
    await boss(4);
    await expect.poll(() => combatant("boss")).toEqual({ out: false, marks: [] });

    // the first band: the player rolls the test it calls for, and fails
    const dialog = player.locator(".sots-roll-dialog");
    const fail = async (/** @type {string} */ band) => {
      await card(player, `is ${band}.`).locator("[data-sots-band-test]").click({ button: "right" });
      await dialog.locator("button[data-action=ok]").click();
      await expect(dialog).toHaveCount(0);
    };
    await track("Health", -3);
    await fail("Health one");
    await expect(card(player, "drops unconscious")).toBeVisible();
    await expect.poll(() => combatant("hero")).toEqual({ out: true, marks: ["dead", "unconscious"] });
    await track("Health", 2);
    await expect.poll(() => combatant("hero")).toEqual({ out: false, marks: [] });

    // the second: bleeding too, a point every ten minutes, until the friend stabilizes them
    await track("Health", -6);
    await fail("Health two");
    const bleeding = card(player, "until stabilized");
    await expect.poll(async () => (await combatant("hero")).marks).toEqual(["bleeding", "dead", "unconscious"]);
    await expect(bleeding).toContainText("They lose 1 Health every 10 minutes until stabilized.");
    // time passes at the GM's word, on the reminder bar
    const lose = gm.locator("#sots-extras-reminders .sots-reminder", { hasText: "injury check hero" }).locator("[data-reminder=lose]");
    await lose.click();
    await expect.poll(health).toBe(-7);
    // both numbers are on the hero's own effect: the GM changes them there, and the card follows on both seats
    const effect = () => gm.evaluate((id) => {
      const actor = /** @type {any} */ (game).actors.get(id);
      const e = actor.effects.find((/** @type {any} */ x) => x.statuses.has("bleeding"));
      const { bleeds, bleedEvery } = actor.flags["sots-extras"].now;
      return [e.name, e.getFlag("sots-extras", "effect"), bleeds, bleedEvery];
    }, ids.actors.hero);
    expect(await effect()).toEqual(["Bleeding 1", "bleeding", 1, 10]);
    await track("Health", -6);
    await gm.evaluate((id) => {
      const e = /** @type {any} */ (game).actors.get(id).effects.find((/** @type {any} */ x) => x.statuses.has("bleeding"));
      return e.update({ system: { changes: e.system.toObject().changes.map((/** @type {any} */ c) => ({ ...c, value: c.key.endsWith("bleedEvery") ? 25 : 2 })) } });
    }, ids.actors.hero);
    for (const page of [gm, player]) await expect(card(page, "until stabilized")).toContainText("They lose 2 Health every 25 minutes until stabilized.");
    await expect(lose).toHaveText("Lose 2 Health");
    await lose.click();
    await expect.poll(health).toBe(-8);
    await expect(card(gm, "After 25 minutes, sots-extras injury check hero loses 2 Health.")).toBeVisible();
    // the token's own icon takes the effect off, and puts the same one on
    const click = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).toggleStatusEffect("bleeding"), ids.actors.hero);
    await click();
    await expect.poll(async () => (await combatant("hero")).marks).toEqual(["dead", "unconscious"]);
    await click();
    await expect.poll(effect).toEqual(["Bleeding 1", "bleeding", 1, 10]);
    await track("Health", -7);
    await card(gm, "until stabilized").screenshot({ path: "aia-tmp/shots/injury/bleeding.png" });
    await player.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).object.control({ releaseOthers: true }), ids.tokens.friend);
    await bleeding.locator("[data-sots-stable]").click({ button: "right" });
    await expect(dialog.locator("[name=difficulty]")).toHaveValue("1");
    await dialog.locator("button[data-action=ok]").click();
    await expect(card(player, "is stabilized")).toBeVisible();
    await expect.poll(async () => (await combatant("hero")).marks).toEqual(["dead", "unconscious"]);

    // 4 points of Bind Wounds restore 4 there, or 8 with a point of Leechcraft, which is enough to stand
    await aimAt(player, ids.tokens.hero);
    void player.evaluate(async (id) => {
      const { healWith } = await import(new URL("/modules/sots-extras/scripts/rules/healing.mjs", location.href).href);
      void healWith(/** @type {any} */ (game).actors.get(id).items.getName("Bind Wounds"));
    }, ids.actors.friend);
    await dialog.locator("[name=patient]").selectOption({ index: 1 });
    await dialog.locator("[name=points]").fill("4");
    await dialog.locator("[name=full]").check();
    await player.screenshot({ path: "aia-tmp/shots/injury/heal.png" });
    await dialog.locator("button[data-action=ok]").click();
    await expect.poll(health).toBe(1);
    await expect.poll(() => combatant("hero")).toEqual({ out: false, marks: [] });
    expect(await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Leechcraft").system.pool, ids.actors.friend)).toBe(1);

    // past the last Morale band the player says how; the sheet counts it
    await track("Morale", -9);
    const how = card(player, "chooses how");
    await how.locator("[data-sots-broken=yes]").click();
    await expect(card(player, "Times broken: 1.")).toBeVisible();
    await expect.poll(async () => (await combatant("hero")).out).toBe(true);
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render({ force: true, position: { left: 20, top: 20, width: 900, height: 900 } }), ids.actors.hero);
    const broken = player.locator(".sots-hero [name='flags.sots-extras.sheet.broken']");
    await expect(broken).toHaveValue("1");
    await player.locator(".sots-hero .sots-tracks").screenshot({ path: "aia-tmp/shots/injury/sheet.png" });
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.close(), ids.actors.hero);

    // the boss would possess them: 4 points of its pool, and 1 for the one time broken
    await aimAt(gm, ids.tokens.hero);
    void gm.evaluate(async (uuid) => {
      const { rollFoeAttack } = await import(new URL("/modules/sots-extras/scripts/sheet/foe-rolls.mjs", location.href).href);
      void rollFoeAttack({ board: true, actor: /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor, name: "Whisper", ability: "sway", bonus: 1, tracks: ["morale"] });
    }, ids.tokens.boss);
    const theirs = gm.locator(".sots-roll-dialog");
    await theirs.locator("[name=spend]").fill("4");
    await theirs.locator("[name=possess]").check();
    await gm.screenshot({ path: "aia-tmp/shots/injury/attack.png" });
    await theirs.locator("button[data-action=ok]").click();
    await expect(theirs).toHaveCount(0);
    await expect.poll(() => gm.evaluate(() => {
      const m = /** @type {any} */ (game).messages.contents.at(-1);
      return [m.rolls[0]?.formula, m.getFlag("sots-extras", "card")?.spent];
    })).toEqual(["1d6 + 6", 4]);
    expect(await gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.getFlag("sots-extras", "foe").pools[0].value, ids.tokens.boss)).toBe(2);

    // another wave: two for each hero, each on its own though the foe's sheet links its tokens
    await gm.evaluate(([c, t]) => {
      const x = /** @type {any} */ (game).combats.get(c).combatants.get(t);
      return /** @type {any} */ (game).actors.get(x.actorId).update({ "prototypeToken.actorLink": true });
    }, /** @type {const} */ ([ids.combat, ids.turns.mook]));
    const board = gm.locator("#sots-extras-carousel");
    await expect(board.locator("[data-action=wave]")).toHaveCount(0);
    await board.locator(`[data-combatant-id="${ids.turns.mook}"] .sots-carousel-face`).click();
    await board.locator("[data-action=wave]").click();
    await expect(theirs.locator("[name=n]")).toHaveValue("4");
    await theirs.locator("button[data-action=ok]").click();
    await expect(board.locator(".sots-carousel-turn")).toHaveCount(8);
    // and the four who came share a turn
    await expect.poll(() => gm.evaluate((c) => [.../** @type {any} */ (game).combats.get(c).groups].map((/** @type {any} */ g) => g.members.size), ids.combat)).toEqual([4]);
    await expect(player.locator("#sots-extras-carousel .sots-carousel-turn")).toHaveCount(8);
    await gm.waitForTimeout(800);
    await gm.screenshot({ path: "aia-tmp/shots/injury/wave.png" });
    // each falls on its own
    await gm.evaluate(([c, t]) => {
      const x = /** @type {any} */ (game).combats.get(c).combatants.find((/** @type {any} */ y) => y.name.endsWith("mook 2") && y.id !== t);
      return x.actor.update({ "system.resources.health.value": 0 });
    }, /** @type {const} */ ([ids.combat, ids.turns.mook]));
    await expect.poll(() => gm.evaluate((c) => /** @type {any} */ (game).combats.get(c).combatants.filter((/** @type {any} */ x) => x.defeated && x.actor.type === "npc").length, ids.combat)).toBe(1);
  } finally {
    await gm.evaluate(() => {
      for (const x of [.../** @type {any} */ (game).user.targets]) x.setTarget(false, { releaseOthers: false });
    });
    await strikeFight(gm, player, ids);
  }
});

test("with no Difficulty and no time in the rules, stabilizing asks for one and the card leaves the other out", { tag: ["@lf.9.1"] }, async ({ gm, player }) => {
  const ids = await stageFight(gm, player, "sots-extras bleeding check", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Health: 10, Morale: 10 } },
    { key: "friend", name: "Friend", type: "pc", own: true, abilities: { "Bind Wounds": 8 } },
  ]);
  const bleeds = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).statuses.has("bleeding"), ids.actors.hero);
  const card = player.locator("#sidebar .chat-message", { hasText: "until stabilized" }).last();
  try {
    const { stabilizeTest: _test, bleedEvery: _every, ...rules } = RULES;
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), rules);
    await gm.evaluate(async (id) => {
      const { failedBand } = await import(new URL("/modules/sots-extras/scripts/rules/last-band.mjs", location.href).href);
      await failedBand(/** @type {any} */ (game).actors.get(id), "health", 2);
    }, ids.actors.hero);
    await expect.poll(bleeds).toBe(true);
    await expect(card).toContainText("They go on losing 1 Health until stabilized.");
    await player.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).object.control({ releaseOthers: true }), ids.tokens.friend);
    await card.getByRole("button", { name: "Stabilize them", exact: true }).click();
    const dialog = player.locator(".sots-roll-dialog");
    await expect(dialog.locator("[name=difficulty]")).toHaveValue("");
    await dialog.locator("[name=difficulty]").fill("1");
    await dialog.locator("button[data-action=ok]").click();
    await expect.poll(bleeds).toBe(false);
  } finally {
    await strikeFight(gm, player, ids);
  }
});
