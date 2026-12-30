/**
 * Attacks that do more than hit: a critical's dice for each step past the
 * Threshold, the other foes a strong attack strikes in their place, a teamwork
 * attack whose dice wait for an ally, and a maneuver its target softens.
 * Invented names and numbers; all it made is deleted.
 */
import fs from "node:fs";
import { bring, expect, test } from "./fixtures.mjs";
import { aimAt, dragCoin, giveBest, stageFight, strikeFight, withoutBest } from "./fight-stage.mjs";

const RULES = { bestBonus: 1, critMargin: 4, critStep: 3, cleaveRank: 6, cleaveStep: 4, cleaveRange: 2, cleaveFlat: 4, teamDice: 1, spendDice: 1, maneuverLoss: 2, maneuverEase: 3, tables: { ranges: ["Nose", "Room", "Street", "Field", "Horizon"].map((name, i) => ({ name, distance: [null, 10, 40, 100, null][i] })) } };
const foe = (/** @type {string} */ key, /** @type {number} */ threshold) => ({ key, name: key, type: /** @type {const} */ ("npc"), system: { stats: { hitThreshold: threshold, armor: 0 }, resources: { health: { min: -12, value: 30, max: 30 } } } });

test("a strong attack is a critical or strikes more foes, helps an ally, and a maneuver is softened", { tag: ["@core.40.7", "@core.40.9", "@core.40.10", "@core.40.11", "@core.40.12", "@core.40.13", "@core.68.13", "@core.68.16", "@core.69.2", "@core.69.14", "@core.72.3", "@core.72.7", "@lf.3.14", "@lf.3.15", "@lf.6.30"] }, async ({ gm, player }) => {
  fs.mkdirSync("aia-tmp/shots/strong", { recursive: true });
  const ids = await stageFight(gm, player, "sots-extras strong check", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Warfare: 12, Sway: 12, Charm: 2 } },
    { key: "friend", name: "Friend", type: "pc", own: true, abilities: { Warfare: 12 } },
    foe("brute", 4), foe("thug", 3), foe("captain", 5), foe("archer", 3),
  ]);
  try {
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), RULES);
    for (const hero of [ids.actors.hero, ids.actors.friend]) await giveBest(gm, hero);
    const bar = player.locator("#sots-extras-carousel");
    // the brute is beside the hero, the thug anywhere, and the archer too far from the brute to be struck besides
    await dragCoin(player, bar.locator(`[data-map="${ids.turns.hero}"] [data-map-coin][data-combatant-id="${ids.turns.brute}"]`), bar.locator(`[data-map="${ids.turns.hero}"] [data-map-zone]`, { hasText: "Room" }));
    await expect(bar.locator(`[data-map="${ids.turns.hero}"] [data-map-zone]`, { hasText: "Room" }).locator(`[data-combatant-id="${ids.turns.brute}"]`)).toBeVisible();
    await dragCoin(player, bar.locator(`[data-map="${ids.turns.hero}"] [data-map-coin][data-combatant-id="${ids.turns.archer}"]`), bar.locator(`[data-map="${ids.turns.hero}"] [data-map-zone]`, { hasText: "Field" }));
    const dialog = player.locator(".sots-roll-dialog");
    const card = player.locator("#sidebar .chat-message").last();
    const flag = () => player.evaluate(() => /** @type {any} */ (game).messages.contents.at(-1).getFlag("sots-extras", "card"));
    const attack = async (/** @type {string} */ who, /** @type {Record<string, string>} */ fill = {}) => {
      await player.evaluate(async (id) => {
        const i = /** @type {any} */ (game).actors.get(id).items.getName("Warfare");
        await i.update({ "system.pool": 12 });
      }, ids.actors[who]);
      if (who === "hero") await bar.locator(".is-card [data-action=act]", { hasText: "Warfare" }).click({ button: "right" });
      else {
        void player.evaluate(async (id) => {
          const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href);
          void rollTest(/** @type {any} */ (game).actors.get(id).items.getName("Warfare"), { board: true });
        }, ids.actors[who]);
      }
      await dialog.locator("[name=spend]").fill("12");
      for (const [k, v] of Object.entries(fill)) await (k === "help" ? (await bring(dialog, k)).selectOption({ label: v }) : (await bring(dialog, k)).fill(v));
      if (fill.help) await player.screenshot({ path: "aia-tmp/shots/strong/dialog.png" });
      await dialog.locator("button[data-action=ok]").click();
      await expect(dialog).toHaveCount(0);
    };

    // 13 to 18 against 4: at least two dice of critical, and two foes besides
    await aimAt(player, ids.tokens.brute);
    await attack("hero");
    await expect(card.locator(".is-crit")).toBeVisible();
    await expect.poll(async () => (await flag()).damage?.formula).toMatch(/^1d6min6 \+ [234]d6$/u);
    const first = await flag();
    const also = card.locator("[data-sots-also]");
    await expect(also).toHaveText(["Also strike thug", "thug for 4, no roll"]);
    await expect(card.locator(".sots-card-extra")).toContainText("in place of the critical");
    await expect(card.locator(".sots-card-extra")).toContainText("how close thug stood");
    await card.screenshot({ path: "aia-tmp/shots/strong/critical.png" });
    await also.first().click();
    await expect.poll(async () => (await flag()).targets.length).toBe(2);
    const then = await flag();
    expect(then.damage).toEqual(first.damage.crit);
    expect(then.own[1].formula).toBe("1d6");
    await expect(card.locator("[data-sots-apply=health]")).toHaveText([`Apply ${then.damage.total} to Health`, `Apply ${then.own[1].total} to Health`]);
    await expect(card.locator(".is-crit")).toHaveCount(0);
    await card.screenshot({ path: "aia-tmp/shots/strong/also.png" });
    // taken back, the critical is there again; struck again, the second foe's die stays as it fell
    await gm.locator('#sidebar [data-sots-unpower="strike-1"]').last().click();
    await expect.poll(async () => {
      const { damage, targets, own } = await flag();
      return [damage, targets.length, Object.keys(own ?? {}).length];
    }).toEqual([first.damage, 1, 0]);
    await also.first().click();
    await expect.poll(async () => {
      const { damage, own } = await flag();
      return [damage, own?.[1]];
    }).toEqual([then.damage, then.own[1]]);
    const left = (/** @type {string} */ key) => gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.system.resources.health.value, ids.tokens[key]);
    await card.locator("[data-sots-apply=health]").last().click();
    await expect.poll(() => left("thug")).toBe(30 - then.own[1].total);
    expect(await left("brute")).toBe(30);

    // the same strike again, with the flat damage in place of the roll
    await attack("hero");
    await also.last().click();
    await expect.poll(async () => (await flag()).own?.[1]).toEqual({ formula: "4", total: 4 });
    await card.screenshot({ path: "aia-tmp/shots/strong/flat.png" });

    // teamwork: no damage of its own; its dice wait for the friend
    const aid = () => gm.evaluate((id) => Object.values(/** @type {any} */ (game).combats.get(id).getFlag("sots-extras", "aid") ?? {}), ids.combat);
    await attack("hero", { help: "Friend" });
    await expect.poll(async () => (await aid()).length).toBe(1);
    const given = /** @type {any} */ ((await aid())[0]);
    expect(given.dice).toBeGreaterThanOrEqual(3);
    await expect(card.locator(".sots-card-aid")).toHaveText(`${given.dice} damage dice for Friend's next attack on brute`);
    await expect(card.locator("[data-sots-apply]")).toHaveCount(0);
    await card.screenshot({ path: "aia-tmp/shots/strong/teamwork.png" });
    // the GM sees it on the friend's card and may change it
    const board = gm.locator("#sots-extras-carousel");
    await board.locator(`[data-combatant-id="${ids.turns.friend}"] .sots-carousel-face`).click();
    await board.locator("[data-field=aid]").fill("2");
    await board.locator("[data-field=aid]").press("Tab");
    await expect.poll(async () => /** @type {any} */ ((await aid())[0]).dice).toBe(2);
    await board.screenshot({ path: "aia-tmp/shots/strong/screen.png" });
    await attack("friend");
    await expect.poll(async () => (await flag()).aid?.[0]?.dice).toBe(2);
    const helped = await flag();
    await expect(card.locator("[data-sots-apply=health]:not([data-plain])")).toHaveText(`Apply ${helped.damage.total + helped.aid[0].n} to Health, critical`);
    await expect(card.locator(".sots-card-target .sots-card-sum").last()).toContainText("with help from Hero");
    await card.screenshot({ path: "aia-tmp/shots/strong/helped.png" });
    await expect.poll(async () => (await aid()).length).toBe(0);

    // whatever a card shows, the hero who rolled it is offered What is Best in Life? on it, once
    await expect.poll(() => withoutBest(player)).toEqual({ seen: ["Warfare", "Warfare", "Warfare", "Warfare"], bare: [], dry: [] });

    // a foe's maneuver at the hero: 10 and a die, 2 off, 1 more for Armor, and 3 more for a point
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).update({ "system.stats.armor": 1 }), ids.actors.hero);
    await gm.evaluate(async ([id, uuid]) => {
      const { rollFoeAttack } = await import(new URL("/modules/sots-extras/scripts/sheet/foe-rolls.mjs", location.href).href);
      const g = /** @type {any} */ (game);
      for (const x of /** @type {any} */ (globalThis).canvas.tokens.placeables) x.setTarget(x.document.uuid === uuid, { releaseOthers: false });
      void rollFoeAttack({ board: true, actor: g.actors.get(id), name: "Shove", ability: "warfare", bonus: 10, tracks: ["health"], dodgeable: false });
    }, [ids.actors.brute, ids.tokens.hero]);
    await (await bring(gm.locator(".sots-roll-dialog"), "maneuver")).fill("falls down");
    await gm.locator(".sots-roll-dialog button[data-action=ok]").click();
    await expect(card.locator("[data-sots-maneuver=take]")).toBeVisible();
    // the point spent posts a card of its own after this one
    const shove = player.locator(`#sidebar .chat-message[data-message-id="${await card.getAttribute("data-message-id")}"]`);
    const take = shove.locator("[data-sots-maneuver=take]");
    const n = Number((await take.textContent())?.match(/\d+/u)?.[0]);
    // Armor left out, as for an effect it does not help against, and counted again
    const less = shove.locator("[data-sots-soaked]");
    await less.uncheck();
    await expect(take).toHaveText(`Take ${n + 1} Health instead`);
    await less.check();
    await expect(take).toHaveText(`Take ${n} Health instead`);
    await shove.locator("[data-sots-ease]").click();
    await (await bring(dialog, "point")).selectOption({ label: "Charm (2)" });
    await dialog.locator("button[data-action=ok]").click();
    await expect(take).toHaveText(`Take ${n - 3} Health instead`);
    await shove.screenshot({ path: "aia-tmp/shots/strong/maneuver.png" });
    const health = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).system.resources.health.value, ids.actors.hero);
    const before = await health();
    await take.click();
    await expect.poll(health).toBe(Math.max(-12, before - (n - 3)));
    expect(await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Charm").system.pool, ids.actors.hero)).toBe(1);

    // a maneuver against the mind: Grit takes its number off the Morale it costs
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).update({ "system.stats.grit": 3 }), ids.actors.hero);
    await gm.evaluate(async (id) => {
      const { rollFoeAttack } = await import(new URL("/modules/sots-extras/scripts/sheet/foe-rolls.mjs", location.href).href);
      void rollFoeAttack({ board: true, actor: /** @type {any} */ (game).actors.get(id), name: "Taunt", ability: "sway", bonus: 12, tracks: ["morale"], dodgeable: false });
    }, ids.actors.brute);
    await (await bring(gm.locator(".sots-roll-dialog"), "maneuver")).fill("looks away");
    await gm.locator(".sots-roll-dialog button[data-action=ok]").click();
    const taunt = player.locator("#sidebar .chat-message", { hasText: "looks away" }).last();
    const bear = taunt.locator("[data-sots-maneuver=take]");
    await expect(taunt).toContainText("Grit");
    const m = Number((await bear.textContent())?.match(/\d+/u)?.[0]);
    await taunt.locator("[data-sots-soaked]").uncheck();
    await expect(bear).toHaveText(`Take ${m + 3} Morale instead`);
    await taunt.locator("[data-sots-soaked]").check();
    await expect(bear).toHaveText(`Take ${m} Morale instead`);
    await taunt.screenshot({ path: "aia-tmp/shots/strong/grit.png" });
  } finally {
    await gm.evaluate(() => {
      for (const x of [.../** @type {any} */ (game).user.targets]) x.setTarget(false, { releaseOthers: false });
    });
    await strikeFight(gm, player, ids);
  }
});
