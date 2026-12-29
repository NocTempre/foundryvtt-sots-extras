/**
 * The single uses of a point the core book lists, one after another: each is
 * on offer at its cost, its words stand on the card, and Undo gives the points
 * back. Then the points that ease a test to come, a poison ended by a point,
 * being blinded or stunned by a Maneuver, and the words and the reminders of a
 * roll. Invented names and numbers; all it made is deleted.
 */
import fs from "node:fs";
import { bring, expect, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";
import { asParty } from "./made.mjs";

const SHOTS = "aia-tmp/shots/point-rows";
const RULES = { spendCrossParty: 3, spendCure: 4, spendPrepared: 5, trapSense: 2, maneuverLoss: 2, maneuverDaze: 4, blindNear: 2, blindTouch: 3, blindLost: 6 };

/** What the book has a point buy, by the ability it is on: its key, what it takes, and whether the GM says how many. */
const USES = /** @type {{tag: string, ability: string, key: string, cost: number, open?: boolean}[]} */ ([
  { tag: "24.9", ability: "Felonious Intent", key: "contact", cost: 1 },
  { tag: "24.13", ability: "Laws & Traditions", key: "strings", cost: 2, open: true },
  { tag: "25.6", ability: "Spirit Sight", key: "crossing", cost: 1 },
  { tag: "25.6", ability: "Spirit Sight", key: "crossParty", cost: 3 },
  { tag: "28.5", ability: "Prophecy", key: "treasure", cost: 1 },
  { tag: "29.9", ability: "Ridiculous Luck", key: "coincidence", cost: 1 },
  { tag: "30.4", ability: "Scurrilous Rumors", key: "rumor", cost: 2 },
  { tag: "31.13", ability: "Spot Frailty", key: "smash", cost: 2, open: true },
  { tag: "153.6", ability: "High Repute", key: "companion", cost: 1 },
  { tag: "153.10", ability: "Wilderness Mastery", key: "tamed", cost: 1 },
]);

test("each use of a point is on offer, told on its card and taken back, and a roll keeps its words", { tag: ["@core.24.9", "@core.25.6", "@core.27.12", "@core.28.5", "@core.28.8", "@core.29.9", "@core.30.8", "@core.31.13", "@core.39.10", "@core.41.14", "@core.73.2", "@core.73.5", "@core.73.6", "@core.85.11", "@core.90.4", "@core.95.15", "@core.103.7", "@core.112.3", "@core.153.6"] }, async ({ gm, player }) => {
  test.setTimeout(300_000);
  fs.mkdirSync(SHOTS, { recursive: true });
  const abilities = Object.fromEntries([...new Set(USES.map((u) => u.ability))].map((name) => [name, 6]));
  const ids = await stageFight(gm, player, "sots-extras uses check", [
    { key: "hero", name: "Mira", type: "pc", own: true, items: [{ name: "High Repute", type: "investigativeAbility", flags: { "sots-extras": { key: "high-repute" } } }], abilities: { ...abilities, Prophecy: 2, Leechcraft: 6, Preparedness: 6, Stealth: 6, Burglary: 6, Sorcery: 6, Sway: 6, Athletics: 6, Health: 12, Morale: 10 } },
    { key: "foe", name: "Shade", type: "npc", system: { resources: { health: { min: -12, value: 20, max: 20 }, morale: { min: -12, value: 20, max: 20 } } } },
  ]);
  let leave = () => Promise.resolve();
  try {
    leave = await asParty(gm, [ids.actors.hero]);
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), RULES);
    const dialog = player.locator(".sots-roll-dialog");
    const last = player.locator("#sidebar .chat-message").last();
    const gmLast = gm.locator("#sidebar .chat-message").last();
    const go = async () => {
      await dialog.locator("button[data-action=ok]").click();
      await expect(dialog).toHaveCount(0);
    };
    const shut = async () => {
      await dialog.locator("[data-action=close]").click();
      await expect(dialog).toHaveCount(0);
    };
    const pool = (/** @type {string} */ name) => gm.evaluate(([id, n]) => /** @type {any} */ (game).actors.get(id).items.getName(n).system.pool, [ids.actors.hero, name]);
    const now = () => player.evaluate((id) => /** @type {any} */ (game).actors.get(id).flags["sots-extras"]?.now ?? {}, ids.actors.hero);
    const on = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).effects.contents.map((/** @type {any} */ e) => e.getFlag("sots-extras", "effect")).filter(Boolean), ids.actors.hero);
    const spend = async (/** @type {string} */ name, /** @type {string} */ key) => {
      await player.evaluate(async ([id, n]) => {
        const rolls = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
        void rolls.spendInvestigative(/** @type {any} */ (game).actors.get(id).items.getName(n), { board: true });
      }, [ids.actors.hero, name]);
      await dialog.locator(`[name=boost][value=${key}]`).check();
    };
    const roll = (/** @type {string} */ name, options = {}) => player.evaluate(async ([id, n, more]) => {
      const rolls = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
      void rolls.rollTest(/** @type {any} */ (game).actors.get(id).items.getName(n), { board: true, difficulty: 4, .../** @type {any} */ (more) });
    }, /** @type {const} */ ([ids.actors.hero, name, options]));

    for (const { tag, ability, key, cost, open } of USES) {
      await test.step(`${tag}: ${key}`, async () => {
        const had = await pool(ability);
        await spend(ability, key);
        await expect(dialog.locator("[data-sots-ask-gm=spend]")).toBeVisible({ visible: Boolean(open) });
        if (open) {
          await dialog.locator("[data-sots-ask-gm=spend]").click();
          const asked = gm.locator(".sots-gm-asked");
          await asked.locator("[name=n]").fill(String(cost));
          await asked.locator("button[data-action=ok]").click();
        } else if (key === "rumor") await dialog.locator("[name=spend]").fill(String(cost));
        await expect(dialog.locator("[name=spend]")).toHaveValue(String(cost));
        await dialog.locator("[name=told]").fill(`What ${key} does here`);
        await go();
        await expect.poll(() => pool(ability)).toBe(had - cost);
        await expect(gmLast.locator(".sots-told")).toContainText(`What ${key} does here`);
        // the GM is asked about the spirit world first, and a point refused comes back
        await gmLast.locator("button", { hasText: key.startsWith("cross") ? "Refuse" : "Undo" }).click();
        await expect.poll(() => pool(ability)).toBe(had);
      });
    }

    await test.step("27.12 and 85.11: each point eases the next test against a poison or a disease, once", async () => {
      await spend("Leechcraft", "cure");
      await dialog.locator("[name=spend]").fill("2");
      await expect(dialog.locator("[name=n]")).toHaveValue("8");
      await go();
      await expect.poll(async () => (await now()).nextResist).toBe(8);
      await roll("Health", { resist: true, disease: true });
      await expect(dialog.locator("[name=next]")).toBeChecked();
      await dialog.screenshot({ path: `${SHOTS}/resist.png` });
      await go();
      await expect.poll(async () => (await now()).nextResist).toBeUndefined();
      await roll("Health", { resist: true });
      await expect(dialog).toBeVisible();
      await expect(dialog.locator("[name=next]")).toHaveCount(0);
      await shut();
    });

    await test.step("28.8: a point of Prophecy lends Flashback for the scene, or eases a Preparedness test", async () => {
      await spend("Prophecy", "flashback");
      await go();
      await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).statuses.has("sots-flashback"), ids.actors.hero)).toBe(true);
      await spend("Prophecy", "foreseen");
      await go();
      await expect.poll(async () => (await now()).nextPrepared).toBe(5);
      await roll("Preparedness");
      await expect(dialog.locator("[name=next]")).toBeChecked();
      // five off a Difficulty of four: as low as one goes, and four again without it
      await expect(dialog.locator("[name=final]")).toHaveValue("1");
      await dialog.locator("[name=next]").uncheck();
      await expect(dialog.locator("[name=final]")).toHaveValue("4");
      await shut();
    });

    await test.step("90.4: a point ends a poison, and Undo brings it back", async () => {
      await gm.evaluate(async (id) => {
        const { putHarm } = await import(new URL("/modules/sots-extras/scripts/rules/harm-effect.mjs", location.href).href);
        await putHarm(/** @type {any} */ (game).actors.get(id), { from: "tea", name: "Bog Tea", harm: { formula: "2", rounds: null, more: 0, lower: [], adds: 0, long: false } });
      }, ids.actors.hero);
      await player.waitForFunction((id) => /** @type {any} */ (game).actors.get(id).effects.some((/** @type {any} */ e) => e.name === "Bog Tea"), ids.actors.hero);
      await spend("Leechcraft", "antidote");
      await expect(dialog.locator("[name=cures] option:checked")).toContainText("Bog Tea");
      await go();
      await expect.poll(on).not.toContain("harm-tea");
      await gmLast.locator("button", { hasText: "Undo" }).click();
      await expect.poll(on).toContain("harm-tea");
    });

    await test.step("95.15: a sense of disaster helps a look for traps, and nothing else", async () => {
      await roll("Burglary");
      await expect(dialog.locator("[name=traps]")).toHaveAttribute("data-adds", "4");
      await shut();
      await roll("Athletics");
      await expect(dialog).toBeVisible();
      await expect(dialog.locator("[name=traps]")).toHaveCount(0);
      await shut();
    });

    await test.step("73.5 and 73.6: blinded and stunned make a test harder until the board says", async () => {
      for (const key of ["blinded", "stunned"]) {
        await gm.evaluate(async ([id, k]) => {
          const m = await import(new URL("/modules/sots-extras/scripts/rules/effects.mjs", location.href).href);
          await m.putOn(/** @type {any} */ (game).actors.get(id), m.kindOf(k));
        }, [ids.actors.hero, key]);
      }
      await expect.poll(async () => (await now()).harder).toBe(4);
      await roll("Athletics");
      await expect(dialog.locator("[name=final]")).toHaveValue("8");
      await dialog.locator("[name=blind]").selectOption("blindLost");
      await expect(dialog.locator("[name=final]")).toHaveValue("14");
      await dialog.screenshot({ path: `${SHOTS}/blinded.png` });
      await shut();
      for (let i = 0; i < 2; i++) await gm.evaluate((id) => /** @type {any} */ (game).combats.get(id).nextRound(), ids.combat);
      await expect.poll(async () => (await on()).filter((/** @type {string} */ x) => ["blinded", "stunned"].includes(x))).toEqual([]);
    });

    await test.step("39.10, 41.14 and 112.3: the words typed on a roll are on its card", async () => {
      for (const name of ["Preparedness", "Stealth", "Sorcery"]) {
        await roll(name);
        const told = await bring(dialog, "told");
        await told.fill(`What ${name} looks like`);
        if (name === "Sorcery") await expect(dialog.locator("[data-limits=told]")).toContainText("SotS p. 103");
        await go();
        await expect(last).toContainText(`What ${name} looks like`);
      }
    });

    await test.step("73.2: a Maneuver against someone's will is reminded of its limit", async () => {
      await roll("Sway");
      await (await bring(dialog, "maneuver")).fill("does as they are told");
      await expect(dialog.locator("[data-limits=maneuver]", { hasText: "SotS p. 73" })).toBeVisible();
      await dialog.screenshot({ path: `${SHOTS}/mind.png` });
      await shut();
    });
  } finally {
    await leave();
    await strikeFight(gm, player, ids);
  }
});
