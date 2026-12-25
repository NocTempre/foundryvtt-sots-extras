/**
 * What a point of Leechcraft does beside healing (core p. 27 and 90): it wakes
 * someone without healing them, and makes a poison whose effects the book
 * lists, put on the foe who is picked, which the GM may refuse. The antidote's
 * half is points-do.spec.mjs's. Invented names and numbers; all it made is
 * deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";
import { asParty } from "./made.mjs";

const SHOTS = "aia-tmp/shots/poison-spends";
const RULES = {
  poisonHealDivisor: 2,
  poisonRound: 5, poisonMoreLow: 2, poisonMoreHigh: 4, poisonHarder: 3, poisonNoHeal: 3, healOther: 3, healSelf: 2,
  tables: { healthBands: [{ name: "Fine" }, { name: "Sore", edge: 0, penalty: 2 }, { name: "Bad", edge: 5, penalty: 3 }, { name: "Gone", edge: 10 }] },
};

test("a point of Leechcraft wakes someone, and poisons a foe as the book lists", { tag: ["@core.27.9", "@core.90.7"] }, async ({ gm, player }) => {
  test.setTimeout(240_000);
  fs.mkdirSync(SHOTS, { recursive: true });
  const ids = await stageFight(gm, player, "sots-extras poison check", [
    { key: "hero", name: "Mira", type: "pc", own: true, abilities: { "Leechcraft": 20, "Bind Wounds": 6, "Health": 12, "Morale": 10 } },
    { key: "pal", name: "Oren", type: "pc", abilities: { Health: 12, Morale: 10 } },
    { key: "foe", name: "Shade", type: "npc", system: { resources: { health: { min: -12, value: 20, max: 20 }, morale: { min: -12, value: 20, max: 20 } } } },
  ]);
  let leave = () => Promise.resolve();
  try {
    leave = await asParty(gm, [ids.actors.hero, ids.actors.pal]);
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), RULES);
    const dialog = player.locator(".sots-roll-dialog");
    const gmChat = gm.locator("#sidebar .chat-message");
    const go = async () => {
      await dialog.locator("button[data-action=ok]").click();
      await expect(dialog).toHaveCount(0);
    };
    const points = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Leechcraft").system.pool, ids.actors.hero);
    const uuidOf = (/** @type {string} */ who) => (who === "foe" ? ids.tokens.foe : `Actor.${ids.actors[who]}`);
    /** the module's effects on someone, by key and name */
    const on = (who = "foe") => gm.evaluate((uuid) => {
      const d = /** @type {any} */ (foundry).utils.fromUuidSync(uuid);
      return Object.fromEntries([...(d.actor ?? d).effects].filter((e) => e.getFlag("sots-extras", "effect")).map((e) => [e.getFlag("sots-extras", "effect"), e.name]));
    }, uuidOf(who));
    const out = () => gm.evaluate(([id, turn]) => {
      const g = /** @type {any} */ (game);
      return [g.actors.get(id).statuses.has("unconscious"), g.combat.combatants.get(turn).defeated];
    }, [ids.actors.pal, ids.turns.pal]);
    const open = async (/** @type {string} */ pick) => {
      await player.evaluate(async (id) => {
        const rolls = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
        void rolls.spendInvestigative(/** @type {any} */ (game).actors.get(id).items.getName("Leechcraft"), { board: true });
      }, ids.actors.hero);
      await dialog.locator(`[name=boost][value=${pick}]`).check();
    };

    // waking: no Health comes back, the hero may act again, and an Undo puts both marks back
    await gm.evaluate(async ([id]) => {
      const actor = /** @type {any} */ (game).actors.get(id);
      await actor.items.getName("Health").update({ "system.pool": -3 });
      const { relay } = await import(new URL("/modules/sots-extras/scripts/relay.mjs", location.href).href);
      await relay("out", { actor: actor.uuid, track: "health", bleeds: false });
    }, [ids.actors.pal]);
    await expect.poll(out).toEqual([true, true]);
    await player.waitForFunction((id) => /** @type {any} */ (game).actors.get(id).statuses.has("unconscious"), ids.actors.pal);
    await open("wake");
    await expect(dialog.locator("[name=wakes] option:checked")).toHaveText(/pal/u);
    await dialog.screenshot({ path: `${SHOTS}/wake.png` });
    await go();
    await expect.poll(out).toEqual([false, false]);
    await expect.poll(points).toBe(19);
    expect(await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Health").system.pool, ids.actors.pal)).toBe(-3);
    await gmChat.filter({ hasText: "wakes" }).last().locator("button", { hasText: "Undo" }).click();
    await expect.poll(out).toEqual([true, true]);

    // damage each round, on the track and for the rounds that are said; the GM refuses the first, and all of it comes back
    await open("poisonRounds");
    await expect(dialog.locator("[name=n]")).toHaveValue("5");
    await dialog.locator("[name=rounds]").fill("2");
    await dialog.locator("[name=hurtTrack]").selectOption("morale");
    await dialog.screenshot({ path: `${SHOTS}/rounds.png` });
    await go();
    await expect.poll(async () => Object.keys(await on())).toContain("poisonRounds");
    await gmChat.last().locator("button", { hasText: "Refuse" }).click();
    await expect.poll(async () => Object.keys(await on())).not.toContain("poisonRounds");
    await expect.poll(points).toBe(19);
    await open("poisonRounds");
    await dialog.locator("[name=rounds]").fill("2");
    await dialog.locator("[name=hurtTrack]").selectOption("morale");
    await go();
    await expect.poll(async () => Object.keys(await on())).toContain("poisonRounds");
    await gmChat.last().locator("button", { hasText: "Accept" }).click();
    await gm.evaluate(() => /** @type {any} */ (game).combat.nextRound());
    await expect(gmChat.last()).toContainText("rounds still to come: 1");
    await expect(gmChat.last().locator("[data-sots-apply]")).toContainText("5 to Morale");

    // more from everything else, the book's range a hint; its own damage stays as it is
    await open("poisonMore");
    await dialog.locator("[name=n]").fill("6");
    await expect(dialog.locator("[name=n][data-outside]")).toHaveCount(1);
    await dialog.locator("[name=n]").fill("4");
    await expect(dialog.locator("[name=n][data-outside]")).toHaveCount(0);
    await dialog.screenshot({ path: `${SHOTS}/more.png` });
    await go();
    await expect.poll(async () => Object.keys(await on())).toContain("poisonMore");
    const hurt = (/** @type {boolean} */ own) => gm.evaluate(async ([uuid, own]) => {
      const { postHarm } = await import(new URL("/modules/sots-extras/scripts/rules/harm.mjs", location.href).href);
      const actor = /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor;
      await postHarm({ name: "A test", formula: "3", on: actor, track: "health", bare: true, flags: own ? { harm: { on: actor.uuid, id: "none", own: true } } : {} });
    }, /** @type {const} */ ([ids.tokens.foe, own]));
    await hurt(false);
    await expect(gmChat.last().locator("[data-sots-apply]")).toContainText("7 to Health");
    await hurt(true);
    await expect(gmChat.last().locator("[data-sots-apply]")).toContainText("3 to Health");

    // harder tests and counting as Hurt both show on the foe's own roll
    for (const key of ["poisonTests", "poisonHurt"]) {
      await open(key);
      await go();
      await expect.poll(async () => Object.keys(await on())).toContain(key);
    }
    const penalties = await gm.evaluate(async (uuid) => {
      const { fieldPenalty } = await import(new URL("/modules/sots-extras/scripts/rules/field.mjs", location.href).href);
      return Object.fromEntries(fieldPenalty(/** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor, []).map((/** @type {any} */ r) => [r.key, r.n]));
    }, ids.tokens.foe);
    expect(penalties).toEqual({ harder: 3, climate: 2 });

    // what only the table can say is told in the effect's name
    await open("poisonMemory");
    await dialog.locator("[name=told]").fill("Forgets the last hour");
    await go();
    await expect.poll(async () => (await on()).poisonMemory).toContain("Forgets the last hour");

    // healing: half with one point, none with the number of points the rules say
    await open("poisonHeals");
    await expect(dialog.locator("[name=spend]")).toHaveValue("1");
    await dialog.locator("[data-action=close]").click();
    await expect(dialog).toHaveCount(0);
    await open("poisonNoHeals");
    await expect(dialog.locator("[name=spend]")).toHaveValue("3");
    await dialog.locator("[data-action=close]").click();
    await expect(dialog).toHaveCount(0);
    for (const [key, amount] of /** @type {const} */ ([["poisonHeals", "4"], ["poisonNoHeals", "0"]])) {
      await gm.evaluate(async ([id, key]) => {
        const m = await import(new URL("/modules/sots-extras/scripts/rules/effects.mjs", location.href).href);
        const pal = /** @type {any} */ (game).actors.get(id);
        await pal.items.getName("Health").update({ "system.pool": 1 });
        await m.putOn(pal, m.kindOf(key));
      }, [ids.actors.pal, key]);
      await player.waitForFunction(([id, stat]) => /** @type {any} */ (game).actors.get(id).flags["sots-extras"]?.now?.[stat] === true, [ids.actors.pal, key === "poisonHeals" ? "healsLess" : "healsNone"]);
      await player.evaluate(async (id) => {
        const m = await import(new URL("/modules/sots-extras/scripts/rules/healing.mjs", location.href).href);
        void m.healWith(/** @type {any} */ (game).actors.get(id).items.getName("Bind Wounds"));
      }, ids.actors.hero);
      await dialog.locator("[name=patient]").selectOption(`Actor.${ids.actors.pal}`);
      await dialog.locator("[name=points]").fill("3");
      await expect(dialog.locator("[name=amount]")).toHaveValue(amount);
      if (amount === "4") await dialog.screenshot({ path: `${SHOTS}/halved.png` });
      await dialog.locator("[data-action=close]").click();
      await expect(dialog).toHaveCount(0);
    }
  } finally {
    await leave();
    await strikeFight(gm, player, ids);
  }
});
