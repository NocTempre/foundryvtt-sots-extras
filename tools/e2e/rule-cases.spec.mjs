/**
 * Cases the core book describes that use what other rules are built on: a
 * Flashback more than one hero pays for, sorcery in place of an everyday act,
 * a spend, a test or a Maneuver, Corruption put into a relative, a true name
 * someone else finds, dogs that lost the scent, and a poison that keeps the
 * lower of two dice. Invented names and numbers; all it made is deleted.
 */
import fs from "node:fs";
import { bring, expect, test } from "./fixtures.mjs";
import { aimAt, stageFight, strikeFight } from "./fight-stage.mjs";
import { asParty } from "./made.mjs";

const SHOTS = "aia-tmp/shots/rule-cases";
const RULES = { spendPrepared: 5, poisonHarder: 3, gearTrackers: 2, internalBase: 2, internalStep: 1, externalBase: 1, externalStep: 1, externalLoss: 1, maneuverLoss: 2, trueNameTokens: 3, trueNameEase: 2 };
test("what several heroes, a sorcerer, a relative, a true name, dogs and a poison do", { tag: ["@core.39.10", "@core.91.1", "@core.112.3", "@core.118.2", "@core.121.6", "@core.135.9", "@core.138.3"] }, async ({ gm, player, steps }) => {
  test.setTimeout(300_000);
  fs.mkdirSync(SHOTS, { recursive: true });
  const ids = await stageFight(gm, player, "sots-extras cases check", [
    { key: "mira", name: "Mira", type: "pc", own: true, abilities: { Preparedness: 8, Prophecy: 3, Charm: 3, Corruption: 3, Sorcery: 8, Athletics: 6, Stealth: 6, Health: 8 } },
    { key: "karla", name: "Karla", type: "pc", own: true, abilities: { Burglary: 6, Leechcraft: 4, Skulduggery: 2 } },
    { key: "dog", name: "Watchdog", type: "npc", system: { stats: { alertness: 3 }, resources: { health: { min: -12, value: 20, max: 20 }, morale: { min: -12, value: 20, max: 20 } } } },
    { key: "guard", name: "Guard", type: "npc", system: { stats: { alertness: 1 }, resources: { health: { min: -12, value: 20, max: 20 } } } },
  ]);
  let leave = () => Promise.resolve();
  try {
    leave = await asParty(gm, [ids.actors.mira, ids.actors.karla]);
    await gm.evaluate(async ([rules, id]) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "rules", rules);
      const sorcery = g.actors.get(id).items.getName("Sorcery");
      await sorcery.setFlag("sots-extras", "role", { ...sorcery.getFlag("sots-extras", "role"), track: "health" });
    }, /** @type {const} */ ([RULES, ids.actors.mira]));
    const dialog = player.locator(".sots-roll-dialog");
    const last = player.locator("#sidebar .chat-message").last();
    const go = async () => {
      await dialog.locator("button[data-action=ok]").click();
      await expect(dialog).toHaveCount(0);
    };
    const shut = async () => {
      await dialog.locator("[data-action=close]").click();
      await expect(dialog).toHaveCount(0);
    };
    const pool = (/** @type {string} */ who, /** @type {string} */ name) => gm.evaluate(([id, n]) => /** @type {any} */ (game).actors.get(id).items.getName(n).system.pool, [ids.actors[who], name]);
    const spend = (/** @type {string} */ who, /** @type {string} */ name) => player.evaluate(async ([id, n]) => {
      const rolls = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
      void rolls.spendInvestigative(/** @type {any} */ (game).actors.get(id).items.getName(n), { board: true });
    }, [ids.actors[who], name]);
    const roll = (/** @type {string} */ who, /** @type {string} */ name) => player.evaluate(async ([id, n]) => {
      const rolls = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
      void rolls.rollTest(/** @type {any} */ (game).actors.get(id).items.getName(n), { board: true, difficulty: 4 });
    }, [ids.actors[who], name]);
    /** a point spent with words of the player's own, and nothing picked from the list */
    const says = async (/** @type {string} */ who, /** @type {string} */ name, /** @type {string} */ words, points = "1") => {
      const had = await pool(who, name);
      await spend(who, name);
      await dialog.locator("[name=spend]").fill(points);
      await dialog.locator("[name=told]").fill(words);
      await go();
      await expect(last).toContainText(words);
      await expect.poll(() => pool(who, name)).toBe(had - Number(points));
    };
    /** a test with words of the player's own, on its card */
    const tests = async (/** @type {string} */ who, /** @type {string} */ name, /** @type {string} */ words) => {
      await roll(who, name);
      await (await bring(dialog, "told")).fill(words);
      await expect(dialog.locator("[name=final]")).toHaveValue("4");
      await go();
      await expect(last).toContainText(words);
    };
    const on = (/** @type {string} */ uuid) => gm.evaluate((u) => {
      const d = /** @type {any} */ (foundry).utils.fromUuidSync(u);
      return [...(d.actor ?? d).effects].map((/** @type {any} */ e) => e.getFlag("sots-extras", "effect"));
    }, uuid);

    steps.step("39.16, 39.19 and 91.1: one hero's Flashback, another's test and points, and the foe is already poisoned", async () => {
      const had = await pool("mira", "Preparedness");
      await tests("mira", "Preparedness", "The dog's supper was dosed at noon");
      await tests("karla", "Burglary", "Karla slipped it into the bowl");
      await spend("karla", "Leechcraft");
      await dialog.locator("[name=boost][value=poisonTests]").check();
      await dialog.locator("[name=foe]").selectOption({ label: "Watchdog" });
      await dialog.locator("[name=told]").fill("Mixed two hours ago");
      await dialog.screenshot({ path: `${SHOTS}/flashback.png` });
      await go();
      await expect.poll(() => on(ids.tokens.dog)).toContain("poisonTests");
      // each paid from their own
      expect(await pool("karla", "Leechcraft")).toBe(3);
      expect(await pool("mira", "Preparedness")).toBe(had);
    });

    steps.step("112: sorcery in place of an act, a spend, a test and a Maneuver costs what the plain one does, and no Corruption", async () => {
      // no point at all, for what anyone could do
      await says("mira", "Charm", "The tray floats around the room", "0");
      await says("mira", "Charm", "A love spell, in the voice of the tide");
      await tests("mira", "Athletics", "Drifts up the wall");
      await aimAt(player, ids.tokens.guard);
      await player.evaluate(async (id) => {
        const rolls = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
        void rolls.rollTest(/** @type {any} */ (game).actors.get(id).items.getName("Sorcery"), { board: true });
      }, ids.actors.mira);
      await (await bring(dialog, "maneuver")).fill("trips on the rising floor");
      await (await bring(dialog, "told")).fill("The flagstones swell");
      await dialog.locator("[name=difficulty]").fill("1");
      await dialog.screenshot({ path: `${SHOTS}/maneuver.png` });
      await go();
      await expect(last).toContainText("trips on the rising floor");
      await expect(last).toContainText("The flagstones swell");
      expect(await pool("mira", "Corruption")).toBe(3);
      await expect(player.locator("#sidebar .sots-corruption-card")).toHaveCount(0);
    });

    steps.step("118.2: the Health test for Corruption taken in , and the spend, say that a relative takes it", async () => {
      await spend("mira", "Corruption");
      await dialog.locator("[name=spend]").fill("1");
      await dialog.locator("[name=told]").fill("Her brother is to carry it");
      await expect(dialog.locator("[data-limits=told]")).toContainText("SotS p. 103");
      await dialog.screenshot({ path: `${SHOTS}/corruption.png` });
      await go();
      await expect(player.locator("#sidebar .chat-message .sots-told", { hasText: "Her brother is to carry it" })).toHaveCount(1);
      await player.locator("#sidebar [data-sots-corruption=inward]").last().click({ button: "right" });
      await expect(dialog.locator("[name=difficulty]")).toHaveValue("3");
      await (await bring(dialog, "told")).fill("It goes into her little brother");
      await dialog.screenshot({ path: `${SHOTS}/relative.png` });
      await go();
      await expect(player.locator("#sidebar .chat-message", { hasText: "It goes into her little brother" })).toHaveCount(1);
    });

    steps.step("121.6, 121.7 and 122.1: a true name is divined for someone else, who says who knows it, or bargained for", async () => {
      await says("mira", "Prophecy", "Divines Karla's true name");
      const names = async (/** @type {string} */ who, /** @type {Record<string, string>} */ typed) => {
        await player.evaluate(async (id) => {
          const s = /** @type {any} */ (game).actors.get(id).sheet;
          await s.render({ force: true });
          s.changeTab("journal", "primary");
        }, ids.actors[who]);
        const box = player.locator(".sots-hero [data-application-part=names]");
        for (const [key, value] of Object.entries(typed)) {
          await box.locator(`[name='flags.sots-extras.names.${key}']`).fill(value);
          await box.locator(`[name='flags.sots-extras.names.${key}']`).press("Tab");
          await expect.poll(() => gm.evaluate(([id, k]) => /** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "names")?.[k], [ids.actors[who], key])).toBe(value);
        }
        // the sheet may draw itself again while the picture is taken
        await expect(() => box.screenshot({ path: `${SHOTS}/names-${who}.png`, timeout: 5000 })).toPass();
        await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.close(), ids.actors[who]);
        await expect(box).toHaveCount(0);
      };
      await names("karla", { own: "Ashlar", told: "Mira" });
      // the bargain is played out, and what it brings is written down: it eases Sorcery against that foe, and no other
      await says("mira", "Prophecy", "Trades a secret for the guard's name");
      await gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.setFlag("sots-extras", "names", { own: "Orrin Vane" }), ids.tokens.guard);
      const eases = () => player.evaluate(async ([id, ...foes]) => {
        const { thresholdAgainst } = await import(new URL("/modules/sots-extras/scripts/rules/field.mjs", location.href).href);
        const F = /** @type {any} */ (foundry);
        return foes.map((u) => thresholdAgainst(F.utils.fromUuidSync(u).actor, "health", /** @type {any} */ (game).actors.get(id), { ability: "sorcery", reach: [] }).parts);
      }, [ids.actors.mira, ids.tokens.guard, ids.tokens.dog]);
      await names("mira", { known: "Karla: Ashlar\nGuard: Orrin Vane" });
      await expect.poll(async () => (await eases()).map((parts) => parts.some((/** @type {string} */ p) => p.includes("true name")))).toEqual([true, false]);
    });

    steps.step("135.9: a powder on the trail dulls the dog's nose and nobody else's, for one who sneaks past", async () => {
      const past = async (/** @type {string} */ who) => {
        await aimAt(player, ids.tokens[who]);
        await roll("mira", "Stealth");
        const pick = await bring(dialog, "watch");
        await pick.selectOption({ index: 1 });
        const final = await dialog.locator("[name=final]").inputValue();
        if (who === "dog") await dialog.screenshot({ path: `${SHOTS}/dog.png` });
        await shut();
        return Number(final);
      };
      expect([await past("dog"), await past("guard")]).toEqual([7, 5]);
      // the GM marks the dog, with the token's own icons
      await gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.toggleStatusEffect("sots-dulled"), ids.tokens.dog);
      await expect.poll(() => player.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.flags["sots-extras"]?.now?.alertness, ids.tokens.dog)).toBe(-2);
      expect([await past("dog"), await past("guard")]).toEqual([5, 5]);
    });

    steps.step("140.19 and 140.20: a poison keeps the lower of two dice on what it names, and nothing else", async () => {
      await gm.evaluate(async (id) => {
        const { putHarm } = await import(new URL("/modules/sots-extras/scripts/rules/harm-effect.mjs", location.href).href);
        await putHarm(/** @type {any} */ (game).actors.get(id), { from: "shakes", name: "Shaking hands", harm: { formula: "", rounds: null, more: 0, lower: ["Athletics"], adds: 0, long: true } });
      }, ids.actors.mira);
      await player.waitForFunction((id) => /** @type {any} */ (game).actors.get(id).flags["sots-extras"]?.now?.lower?.athletics, ids.actors.mira);
      await roll("mira", "Stealth");
      await expect(dialog).toBeVisible();
      await expect(dialog.locator("[name=twice]")).toHaveCount(0);
      await shut();
      const rolled = () => player.evaluate((id) => {
        const m = /** @type {any} */ (game).messages.contents.filter((/** @type {any} */ x) => x.type === "abilityTest" && x.speaker.actor === id);
        const r = m.at(-1)?.rolls[0];
        return { count: m.length, total: r?.total, dice: r?.dice[0].results.map((/** @type {any} */ x) => x.result) };
      }, ids.actors.mira);
      const before = (await rolled()).count;
      for (let i = 1; i <= 4; i++) {
        await roll("mira", "Athletics");
        await expect(dialog.locator("[name=twice]")).toBeChecked();
        await expect(dialog.locator(".form-group", { has: player.locator("[name=twice]") })).toContainText("the worse kept");
        await dialog.locator("[name=spend]").evaluate((el) => {
          /** @type {HTMLInputElement} */ (el).value = "0";
        });
        if (i === 1) await dialog.screenshot({ path: `${SHOTS}/lower.png` });
        // unticked, the last is rolled with one die
        if (i === 4) await dialog.locator("[name=twice]").uncheck();
        await go();
        await expect.poll(async () => (await rolled()).count).toBe(before + i);
        const { total, dice } = await rolled();
        expect(dice).toHaveLength(i === 4 ? 1 : 2);
        expect(total).toBe(Math.min(...dice));
      }
    });
    await steps.play();
  } finally {
    await leave();
    await strikeFight(gm, player, ids);
  }
});
