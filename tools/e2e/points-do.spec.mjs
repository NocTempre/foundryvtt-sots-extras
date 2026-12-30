/**
 * What points do beyond a number on a roll: the book's own spends picked from
 * the window and undone from the card, one use of Sway split among several, a
 * poison that goes on until its antidote, a fire that is put out, a scene of
 * bad luck, and a passed Preparedness test into Gear. Invented names and
 * numbers; all it made is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";
import { asParty } from "./made.mjs";

const SHOTS = "aia-tmp/shots/points";
const RULES = {
  spendSolidAll: 3, spendCrossParty: 2, gazeLow: 2, gazeHigh: 6, spendBlackmail: 2, spendPrepared: 5, wealthPoints: 4, healOther: 3, healSelf: 1,
  tables: {
    hazards: [{ kind: "Steam", name: "a wisp", modifier: 0, armor: true }],
    burns: [{ name: "Lamp oil", difficulty: 1, rounds: "4" }],
    fees: [{ name: "The Old Baths", cost: 3 }],
    moraleBands: [{ name: "Fine" }, { name: "Sore", edge: 0, penalty: 1 }, { name: "Bad", edge: 5, penalty: 2 }, { name: "Gone", edge: 10 }],
  },
};

test("points, poisons, fires and luck do what the book says", { tag: ["@core.24.16", "@core.25.5", "@core.29.11", "@core.30.8", "@core.38.22", "@core.83.8", "@core.83.14", "@core.89.3", "@core.90.5", "@core.91.4", "@core.134.10", "@core.139.29", "@core.140.12", "@core.257.10", "@core.291.11", "@lf.7.12"] }, async ({ gm, player }) => {
  test.setTimeout(300_000);
  fs.mkdirSync(SHOTS, { recursive: true });
  const ids = await stageFight(gm, player, "sots-extras points check", [
    { key: "hero", name: "Mira", type: "pc", own: true, abilities: { "Spirit Sight": 4, "Skulduggery": 3, "Ridiculous Luck": 2, "Sway": 8, "Preparedness": 6, "Athletics": 6, "Health": 12, "Morale": 10 }, flags: { "sots-extras": { sheet: { wealth: 5, allegiances: [{ id: "f1", name: "The Porters", side: "for", rating: 2, pool: 2 }] } } } },
    { key: "pal", name: "Oren", type: "pc", own: true, abilities: { Health: 12, Morale: 10 } },
    { key: "foe", name: "Shade", type: "npc", system: { resources: { health: { min: -12, value: 20, max: 20 } } } },
  ]);
  let leave = () => Promise.resolve();
  try {
    leave = await asParty(gm, [ids.actors.hero, ids.actors.pal]);
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), RULES);
    // the player's client hears of it a moment later
    await expect.poll(() => player.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules")?.spendSolidAll)).toBe(RULES.spendSolidAll);
    const dialog = player.locator(".sots-roll-dialog");
    const last = player.locator("#sidebar .chat-message").last();
    const gmLast = gm.locator("#sidebar .chat-message").last();
    const go = async () => {
      await dialog.locator("button[data-action=ok]").click();
      await expect(dialog).toHaveCount(0);
    };
    const pool = (/** @type {string} */ name, who = "hero") => gm.evaluate(([id, n]) => /** @type {any} */ (game).actors.get(id).items.getName(n).system.pool, [ids.actors[who], name]);
    const setPool = (/** @type {string} */ name, /** @type {number} */ n, who = "hero") => gm.evaluate(([id, item, to]) => /** @type {any} */ (game).actors.get(id).items.getName(item).update({ "system.pool": to }), /** @type {const} */ ([ids.actors[who], name, n]));
    const wealth = () => gm.evaluate((id) => Number(/** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "sheet").wealth), ids.actors.hero);
    const on = (who = "hero") => gm.evaluate((uuid) => {
      const d = /** @type {any} */ (foundry).utils.fromUuidSync(uuid);
      return [...(d.actor ?? d).effects].map((e) => e.getFlag("sots-extras", "effect")).filter(Boolean).sort((x, y) => (x < y ? -1 : Number(x > y)));
    }, who === "foe" ? ids.tokens.foe : `Actor.${ids.actors[who]}`);
    const open = (/** @type {string} */ name) => player.evaluate(async ([id, n]) => {
      const rolls = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
      void rolls.spendInvestigative(/** @type {any} */ (game).actors.get(id).items.getName(n), { board: true });
    }, [ids.actors.hero, name]);
    const pick = (/** @type {string} */ key) => dialog.locator(`[name=boost][value=${key}]`).check();

    // a spend with a price of its own fills it in, goes on the foe, and one Undo takes both back
    await open("Spirit Sight");
    await pick("solidAll");
    await expect(dialog.locator("[name=spend]")).toHaveValue("3");
    await dialog.screenshot({ path: `${SHOTS}/solid.png` });
    await go();
    await expect.poll(() => on("foe")).toContain("solidAll");
    await expect.poll(() => pool("Spirit Sight")).toBe(1);
    await gmLast.locator("button", { hasText: "Undo" }).click();
    await expect.poll(() => pool("Spirit Sight")).toBe(4);
    await expect.poll(() => on("foe")).not.toContain("solidAll");

    // a look into the spirit world costs no point and the Morale the GM says, its range a hint
    await open("Spirit Sight");
    await pick("gaze");
    await expect(dialog.locator("[name=gaze]")).toHaveAttribute("placeholder", "2–6");
    await dialog.locator("[name=gaze]").fill("9");
    await expect(dialog.locator("[name=gaze][data-outside]")).toHaveCount(1);
    await dialog.locator("[name=gaze]").fill("4");
    await dialog.screenshot({ path: `${SHOTS}/gaze.png` });
    await go();
    await player.locator("#sidebar .chat-message").getByRole("button", { name: /Apply 4 to Morale/u }).last().click();
    await expect.poll(() => pool("Morale")).toBe(6);
    await expect.poll(() => pool("Spirit Sight")).toBe(4);
    // the hero sees the spirit world till the scene ends; ended here, the rest reads a bare hero
    await expect.poll(on).toEqual(["spiritSeen"]);
    await gm.evaluate(async (id) => {
      for (const e of [.../** @type {any} */ (game).actors.get(id).effects]) await e.delete();
    }, ids.actors.hero);

    // blackmail pays for each point, and the Undo takes the Wealth back too
    await open("Skulduggery");
    await pick("blackmail");
    await dialog.locator("[name=spend]").fill("2");
    await expect(dialog.locator("[name=n]")).toHaveValue("4");
    await go();
    await expect.poll(wealth).toBe(9);
    await last.screenshot({ path: `${SHOTS}/blackmail.png` });
    await gmLast.locator("button", { hasText: "Undo" }).click();
    await expect.poll(wealth).toBe(5);

    // a door that costs Wealth brings its price
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render({ force: true }), ids.actors.hero);
    const sheet = player.locator(".sots-hero:not(.sots-foe)");
    await sheet.locator(".sots-tabs [data-tab=lifestyle]").click();
    await sheet.locator(".sots-life-side [data-stack='1']").first().click();
    await sheet.locator("[data-life=what]").fill("The Old Baths");
    await expect(sheet.locator("[data-life=price]")).toHaveValue("3");
    await sheet.locator("[data-action=lifeSpend]").click();
    await expect.poll(wealth).toBe(2);
    await gmLast.locator("button", { hasText: "Undo" }).click();
    await expect.poll(wealth).toBe(5);
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.close(), ids.actors.hero);

    // one use of Sway heals two, each with their own points
    await setPool("Morale", 2, "pal");
    await player.evaluate(async (id) => {
      const m = await import(new URL("/modules/sots-extras/scripts/rules/healing.mjs", location.href).href);
      void m.healWith(/** @type {any} */ (game).actors.get(id).items.getName("Sway"));
    }, ids.actors.hero);
    await dialog.locator("[name=points0]").fill("2");
    await dialog.locator("[name=points1]").fill("2");
    await expect(dialog.locator(".sots-heal-works")).toContainText("4 of 8");
    await dialog.screenshot({ path: `${SHOTS}/sway.png` });
    await go();
    await expect.poll(async () => [await pool("Morale"), await pool("Morale", "pal"), await pool("Sway")]).toEqual([8, 8, 4]);

    // a poison goes on each round until its antidote
    await gm.evaluate(async (id) => {
      const [item] = await /** @type {any} */ (game).actors.get(id).createEmbeddedDocuments("Item", [{ name: "Bog Tea", type: "equipment", system: { categoryId: "poison", fields: { minor: "It burns.", minorHarm: "2", minorRounds: 5, minorMore: 1, antidotes: 1 } }, flags: { "sots-extras": { taken: true, effect: "minor" } } }]);
      const [{ harmOf }, { putHarm }] = await Promise.all(["harm-math", "harm-effect"].map((m) => import(new URL(`/modules/sots-extras/scripts/rules/${m}.mjs`, location.href).href)));
      await putHarm(item.parent, { from: item.id, name: item.name, harm: harmOf(item.system.fields, "minor"), bare: true });
    }, ids.actors.hero);
    await gm.evaluate((id) => /** @type {any} */ (game).combats.get(id).nextRound(), ids.combat);
    // two a round, and one more from every loss of Health
    await gm.locator("#sidebar .chat-message", { hasText: "Bog Tea" }).last().getByRole("button", { name: /Apply 3 to Health/u }).first().click();
    await expect.poll(() => pool("Health")).toBe(9);
    await player.evaluate(async (id) => {
      const s = /** @type {any} */ (game).actors.get(id).sheet;
      await s.render(true);
      s.changeTab("inventory", "primary");
    }, ids.actors.hero);
    await player.locator("[data-action=antidote]").first().click();
    await expect.poll(on).toEqual([]);
    await player.locator(".sots-extras.sheet").first().screenshot({ path: `${SHOTS}/sheet.png` });

    // a drug that lets go asks for its Morale test
    await gm.evaluate(async (id) => {
      const actor = /** @type {any} */ (game).actors.get(id);
      const { putHarm } = await import(new URL("/modules/sots-extras/scripts/rules/harm-effect.mjs", location.href).href);
      const on = await putHarm(actor, { from: "dream", name: "Dream Dust", harm: { formula: "", rounds: null, more: 0, lower: [], adds: 0, long: false }, bare: true, wakes: 1 });
      await on.delete();
    }, ids.actors.hero);
    await player.locator("#sidebar [data-sots-wakes]").last().click({ button: "right" });
    await go();
    await expect(player.locator("#sidebar .chat-message", { hasText: "remembers what happened" })).toHaveCount(1);

    // an Ally's point spent has a line with a blank
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.changeTab("abilities", "primary"), ids.actors.hero);
    await player.locator("[data-action=allegiance]").first().click();
    await last.locator("input[type=text]").fill("The gate stays open");
    await last.locator("input[type=text]").press("Enter");
    await expect(gmLast.locator(".sots-told")).toContainText("The gate stays open");
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.close(), ids.actors.hero);

    // what burns goes on until the test puts it out
    await gm.evaluate(() => {
      /** @type {any} */ (globalThis).ui.controls.controls.sotsRun.tools.hazards.onChange(new Event("x"));
    });
    const hazard = gm.locator(".sots-hazard-dialog");
    await hazard.locator("[name=fixed]").fill("2");
    await hazard.locator("[name=goes]").selectOption({ index: 1 });
    await expect(hazard.locator("[name=goesOut]")).toHaveValue("1");
    await hazard.locator("label.checkbox", { hasText: "Mira" }).locator("input").check();
    await hazard.screenshot({ path: `${SHOTS}/fire.png` });
    await hazard.locator("button[data-action=ok]").click();
    await expect.poll(on).toEqual(["harm-burns"]);
    await gm.evaluate((id) => /** @type {any} */ (game).combats.get(id).nextRound(), ids.combat);
    const burning = player.locator("#sidebar .chat-message", { hasText: "Lamp oil" }).last();
    await burning.screenshot({ path: `${SHOTS}/burning.png` });
    await burning.locator("[data-sots-free]").first().click({ button: "right" });
    await go();
    await expect.poll(on).toEqual([]);

    // a passed Preparedness test puts what it was into Gear
    await player.evaluate(async (id) => {
      const rolls = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
      void rolls.rollTest(/** @type {any} */ (game).actors.get(id).items.getName("Preparedness"), { board: true, difficulty: 1 });
    }, ids.actors.hero);
    await dialog.locator("[name=told]").evaluate((el) => {
      /** @type {HTMLInputElement} */ (el).value = "A coil of rope";
    });
    await go();
    await player.locator("[data-sots-to-gear]").last().click();
    await expect.poll(() => gm.evaluate((id) => Boolean(/** @type {any} */ (game).actors.get(id).items.getName("A coil of rope")), ids.actors.hero)).toBe(true);

    // a scene of bad luck: no point of it goes, and one more is there after; whoever is Broken is back, Panicked
    await gm.evaluate(async (id) => {
      const m = await import(new URL("/modules/sots-extras/scripts/rules/effects.mjs", location.href).href);
      await m.putOn(/** @type {any} */ (game).actors.get(id), m.readyOf("badLuck"));
    }, ids.actors.hero);
    await setPool("Morale", -13, "pal");
    // who drops is marked so in the fight, before the fight goes
    await expect.poll(() => gm.evaluate(([combat, id]) => /** @type {any} */ (game).combats.get(combat).combatants.find((/** @type {any} */ c) => c.actorId === id).isDefeated, [ids.combat, ids.actors.pal])).toBe(true);
    await open("Ridiculous Luck");
    await expect(dialog).toHaveCount(0);
    // the fight first: core breaks if a scene goes with a turn mark on it. The next scene is the adventure's own; any other would be a map for this one
    const next = await gm.evaluate(async ([combat, from]) => {
      const g = /** @type {any} */ (game);
      await g.combats.get(combat).delete();
      await new Promise((r) => {
        setTimeout(r, 1000);
      });
      const adventure = g.scenes.get(from).toObject().flags["sots-extras"].adventure;
      const scene = await /** @type {any} */ (foundry).documents.Scene.create({ name: "sots-extras points check next", tokenVision: false, flags: { "sots-extras": { adventure: { ...adventure, n: 2 } } } });
      await scene.activate();
      return scene.id;
    }, [ids.combat, ids.scene]);
    await expect.poll(() => pool("Ridiculous Luck")).toBe(3);
    await expect.poll(() => pool("Morale", "pal")).toBe(-10);
    await gm.evaluate(async ([id, back]) => {
      await /** @type {any} */ (game).scenes.get(back)?.activate();
      /* what lasted the scene is taken off its foes first */ await new Promise((r) => {
        setTimeout(r, 1500);
      });
      await /** @type {any} */ (game).scenes.get(id).delete();
    }, [next, ids.scene]);
  } finally {
    await leave();
    await strikeFight(gm, player, ids);
  }
});
