/**
 * Book rules the GM plays with a foe's own list and the module's boards, one
 * short check apiece: a foe takes the turn out of order, gives an ally Morale
 * and Malus, has its hits ignore Grit for the round, strikes each hero with a
 * roll of its own, is worse at one test, and heals as a scene ends; a hero is
 * tested without being told against whom, has a bonus against a disease,
 * carries too much, and meets a hazard the GM added. Made-up names and numbers; all it made is deleted.
 */
import { expect, test, toPageOf, toTab } from "./fixtures.mjs";
import { aimAt, stageFight, strikeFight } from "./fight-stage.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const NAME = "sots-extras foe rules";
const strike = (/** @type {string} */ name, /** @type {string} */ ability, /** @type {string} */ track) => ({ name, type: "sots-extras.ability", system: { kind: "attack", ability, bonus: 20, tracks: [track], damage: { modifier: 0, fixed: 7 } } });
const special = (/** @type {string} */ name, /** @type {any} */ system) => ({ name, type: "sots-extras.ability", system: { kind: "special", pool: "m", ...system } });
const foe = (/** @type {string} */ key, /** @type {string} */ name, /** @type {number} */ malus, /** @type {any[]} */ items) => ({
  key, name, type: /** @type {const} */ ("npc"), items,
  system: { stats: { hitThreshold: 3, armor: 0, moraleThreshold: 3, grit: 0, alertness: 0, stealth: 1 }, resources: { health: { min: -12, value: 6, max: 12 }, morale: { min: -12, value: 4, max: 8 } } },
  flags: { "sots-extras": { foe: { locked: true, refresh: 1, pools: [{ id: "m", name: "Malus", value: malus, max: 30 }] } } },
});

test("what a foe's list and the GM's boards do by the book", { tag: ["@core.42.20", "@core.52.14", "@core.86.17", "@core.88.13", "@core.89.5", "@core.162.1.4", "@core.163.1.4", "@core.164.1.2", "@core.165.1", "@core.190.8", "@core.339.10", "@lf.22.10"] }, async ({ gm, player, steps }) => {
  test.setTimeout(180_000);
  const stats = { hitThreshold: 4, moraleThreshold: 3, armor: 0, grit: 2 };
  const ids = await stageFight(gm, player, NAME, [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Athletics: 6, Stealth: 4, Health: 10, Morale: 8 }, system: { stats }, items: [
      { name: "The wheezes", type: "equipment", system: { categoryId: "disease", fields: { difficulty: 5, resist: "Health", stage1: "You squeak.", stage2: "You whistle.", moves: "scene" } } },
    ] },
    { key: "second", name: "Second", type: "pc", abilities: { Health: 10, Morale: 8 }, system: { stats } },
    foe("foe", "Haunt", 30, [
      strike("Claw", "warfare", "health"),
      strike("Whisper", "sway", "morale"),
      special("Made-up leap", { cost: 3 }),
      special("Made-up cheer", { cost: 1, does: [{ stat: "giveMorale", n: 1 }] }),
      special("Made-up gift", { cost: 1, does: [{ stat: "giveMalus", n: 1 }] }),
      special("Made-up coaxing", { cost: 3, does: [{ stat: "pierceGrit", n: 3, lasts: "round" }] }),
      special("Made-up whirl", { cost: 6, does: [{ stat: "apart", lasts: "round" }] }),
      special("Made-up mail", { does: [{ stat: "test", n: -4, of: "athletics" }] }),
      special("Made-up rest", { does: [{ stat: "healHealth", n: 3, lasts: "eachScene" }] }),
    ]),
    foe("ally", "Captain", 1, []),
  ]);
  const card = gm.locator("#sots-extras-carousel .is-card .sots-foe-card");
  const act = (/** @type {string} */ name) => card.locator("[data-action=special]", { hasText: name });
  const dialog = (/** @type {Page} */ page) => page.locator(".sots-roll-dialog");
  const said = (/** @type {Page} */ page, /** @type {string} */ text) => page.locator("#sidebar #chat .chat-message", { hasText: text }).last();
  const at = (/** @type {string} */ key) => gm.evaluate((u) => {
    const a = /** @type {any} */ (globalThis).fromUuidSync(u).actor;
    return { health: a.system.resources.health.value, morale: a.system.resources.morale.value, malus: a.getFlag("sots-extras", "foe").pools[0].value, pierce: Number(a.flags["sots-extras"]?.now?.pierce?.morale ?? 0) };
  }, ids.tokens[key]);
  const cardsOf = (/** @type {string} */ name) => gm.evaluate((n) => /** @type {any} */ (game).messages.contents.filter((/** @type {any} */ m) => m.getFlag("sots-extras", "card")?.name === n).map((/** @type {any} */ m) => ({ id: m.id, dice: m.rolls[0]?.dice.length ?? 0, at: m.getFlag("sots-extras", "card").targets.map((/** @type {any} */ x) => x.name) })), name);
  const hits = async (/** @type {string} */ who, /** @type {string} */ name) => {
    const had = (await cardsOf(name)).length;
    await aimAt(gm, ids.tokens[who]);
    await card.locator("[data-action=attack]", { hasText: name }).click();
    await expect.poll(async () => (await cardsOf(name)).length).toBe(had + 1);
    const made = (await cardsOf(name)).at(-1);
    return { ...made, line: gm.locator(`#sidebar .chat-message[data-message-id="${made.id}"]`) };
  };
  try {
    steps.step("164.1: a foe takes the turn when the GM says, whoever was to choose", async () => {
      await gm.locator(`#sots-extras-carousel .sots-carousel-turn:not(.is-card)[data-combatant-id="${ids.turns.foe}"] .sots-carousel-face`).click();
      await act("Made-up leap").click();
      await expect.poll(async () => (await at("foe")).malus).toBe(27);
      await gm.locator("#sidebar #chat .chat-message .sots-pass-card [data-sots-pass]:enabled", { hasText: "Haunt" }).last().click();
      await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).combats.get(id).combatant?.name, ids.combat)).toBe("Haunt");
      await expect(card.locator(".sots-foe-live.is-up")).toBeVisible();
    });

    steps.step("162.1: points passed to another foe, Morale and Malus", async () => {
      const give = async (/** @type {string} */ name, /** @type {string} */ whom, /** @type {string} */ times) => {
        await act(name).click();
        await dialog(gm).locator("[name=whom]").selectOption({ label: whom });
        await dialog(gm).locator("[name=times]").fill(times);
        await dialog(gm).locator("button[data-action=ok]").click();
        await expect(dialog(gm)).toHaveCount(0);
      };
      await give("Made-up cheer", "Captain (Morale 4 of 8)", "2");
      await expect.poll(async () => [(await at("ally")).morale, (await at("foe")).malus]).toEqual([6, 25]);
      await give("Made-up gift", "Captain (Malus 1 of 30)", "3");
      await expect.poll(async () => [(await at("ally")).malus, (await at("foe")).malus]).toEqual([4, 22]);
    }, { needs: ["164.1: a foe takes the turn when the GM says, whoever was to choose"] });

    steps.step("163.1: its attacks on Morale ignore Grit for the round, and no longer", async () => {
      const morale = "[data-sots-apply=morale]:not([data-ward])";
      await expect((await hits("hero", "Whisper")).line.locator(morale)).toHaveText("Apply 5 to Morale");
      await act("Made-up coaxing").click();
      await expect.poll(async () => {
        const f = await at("foe");
        return [f.pierce, f.malus];
      }).toEqual([3, 19]);
      await expect((await hits("hero", "Whisper")).line.locator(morale)).toHaveText("Apply 7 to Morale");
    }, { needs: ["162.1: points passed to another foe, Morale and Malus"] });

    steps.step("165.1: one click strikes every hero, with a roll for each", async () => {
      const had = (await cardsOf("Claw")).length;
      await act("Made-up whirl").click();
      await expect.poll(async () => (await at("foe")).malus).toBe(13);
      await gm.evaluate((uuids) => {
        for (const x of /** @type {any} */ (globalThis).canvas.tokens.placeables) x.setTarget(uuids.includes(x.document.uuid), { releaseOthers: false });
      }, [ids.tokens.hero, ids.tokens.second]);
      await card.locator("[data-action=attack]", { hasText: "Claw" }).click();
      await expect.poll(async () => (await cardsOf("Claw")).slice(had).map((x) => [x.dice, x.at])).toEqual([[1, ["Hero"]], [1, ["Second"]]]);
      for (const { id } of (await cardsOf("Claw")).slice(had)) await expect(gm.locator(`#sidebar .chat-message[data-message-id="${id}"]`).locator("[data-sots-apply=health]:not([data-ward])")).toHaveText("Apply 7 to Health");
      await gm.evaluate((id) => /** @type {any} */ (game).combats.get(id).nextRound(), ids.combat);
      await expect.poll(async () => (await at("foe")).pierce).toBe(0);
    }, { needs: ["163.1: its attacks on Morale ignore Grit for the round, and no longer"] });

    steps.step("339.10: what a foe is worse at is offered on that test alone", async () => {
      const open = (/** @type {string} */ name, /** @type {Record<string, string>} */ typed = {}) => gm.evaluate(async ([u, n, filled]) => {
        const { rollFoeTest } = await import(new URL("/modules/sots-extras/scripts/sheet/foe-rolls.mjs", location.href).href);
        // a foe's test opens its board on a right click alone, as a contest's or a chase's button does
        const button = Object.assign(document.createElement("button"), { className: "sots-extras", onclick: () => {
          void rollFoeTest({ actor: /** @type {any} */ (globalThis).fromUuidSync(u).actor, name: n, ability: n.toLowerCase(), difficulty: 4, typed: filled });
        } });
        button.dataset.board = "";
        document.body.append(button);
        button.dispatchEvent(new MouseEvent("contextmenu", { bubbles: true, cancelable: true }));
        button.remove();
      }, /** @type {const} */ ([ids.tokens.foe, name, typed]));
      const own = dialog(gm).locator("[name='on.special']");
      await open("Stealth");
      await expect(dialog(gm).locator("[name=bonus]")).toBeVisible();
      await expect(own).toHaveCount(0);
      await dialog(gm).locator("[data-action=close]").click();
      await expect(dialog(gm)).toHaveCount(0);
      // as a chase or a contest opens it, filled in: with one pool there is none to pick
      await open("Stealth", { pool: "m", spend: "2" });
      await expect(dialog(gm).locator("input[type=hidden][name=pool]")).toHaveValue("m");
      await expect(dialog(gm).locator("[name=spend]")).toHaveValue("2");
      await dialog(gm).locator("[data-action=close]").click();
      await expect(dialog(gm)).toHaveCount(0);
      await open("Athletics");
      await own.selectOption(String(await own.locator("option", { hasText: "Made-up mail" }).getAttribute("value")));
      await dialog(gm).locator("button[data-action=ok]").click();
      await expect(dialog(gm)).toHaveCount(0);
      await expect(said(gm, "Made-up mail").locator(".dice-total")).toBeAttached();
      expect(await gm.evaluate(() => {
        const r = /** @type {any} */ (game).messages.contents.at(-1).rolls[0];
        return r.total - r.dice[0].total;
      })).toBe(-4);
    });

    steps.step("52.14: the GM rolls for a hero, and no player reads against whom", async () => {
      void gm.evaluate(async (id) => {
        const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href);
        void rollTest(/** @type {any} */ (game).actors.get(id).items.getName("Stealth"), { board: true, difficulty: 4 });
      }, ids.actors.hero);
      const watch = dialog(gm).locator("[name=watch]");
      await gm.evaluate(() => {
        for (const x of [.../** @type {any} */ (game).user.targets]) x.setTarget(false, { releaseOthers: false });
      });
      await watch.selectOption(String(await watch.locator("option", { hasText: "Haunt in hiding" }).getAttribute("value")));
      await dialog(gm).locator("button[data-action=ok]").click();
      const rolled = said(gm, "Haunt in hiding");
      await expect(rolled).toBeAttached();
      const theirs = player.locator(`#sidebar .chat-message[data-message-id="${await rolled.getAttribute("data-message-id")}"]`);
      await expect(theirs.locator(".dice-total")).toBeAttached();
      await expect(theirs).not.toContainText("Haunt");
    });

    steps.step("89.5 and 88.13: a hazard the GM adds as a row is on the hazards' board, and one that would kill is taken back", async () => {
      await gm.evaluate(async () => {
        const { RulesApp } = await import(new URL("/modules/sots-extras/scripts/rules/rules-app.mjs", location.href).href);
        await new RulesApp().render({ force: true });
      });
      const form = gm.locator("#sots-extras-rules");
      await toPageOf(form.locator("[data-action=addRow][data-table=hazards]"));
      await form.locator("[data-action=addRow][data-table=hazards]").click();
      await form.locator("[name='tables.hazards.0.kind']").fill("Made-up lava");
      await form.locator("[name='tables.hazards.0.each']").fill("5");
      await form.locator("button[type=submit]").click();
      await expect(form).toHaveCount(0);
      await expect.poll(() => gm.evaluate(() => "hazards" in (/** @type {any} */ (globalThis).ui.controls.controls.sotsRun?.tools ?? {}))).toBe(true);
      await gm.evaluate(() => {
        /** @type {any} */ (globalThis).ui.controls.controls.sotsRun.tools.hazards.onChange(new Event("x"));
      });
      const board = gm.locator(".sots-hazard-dialog");
      await board.locator("[name=what]").selectOption({ label: "Made-up lava" });
      await board.locator("[name=times]").fill("2");
      await board.locator("label.checkbox", { hasText: "Hero" }).locator("input").check();
      await board.locator("button[data-action=ok]").click();
      const deadly = said(gm, "Damage: Made-up lava");
      const health = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Health").system.pool, ids.actors.hero);
      await deadly.locator(`[data-sots-apply=health][data-uuid="${ids.tokens.hero}"]`, { hasText: "Apply 10 to Health" }).click();
      await expect.poll(health).toBe(0);
      await deadly.locator("[data-sots-undo]").click();
      await expect.poll(health).toBe(10);
    });

    steps.step("190.8 and 22.10: a foe heals as the next scene starts", async () => {
      await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("The wheezes").setFlag("sots-extras", "stage", 1), ids.actors.hero);
      const entry = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).system.resources.health.value, ids.actors.foe);
      // hurt in the sidebar, and on its token by that alone, it healed once as the stage's own scene began
      expect([await entry(), (await at("foe")).health]).toEqual([9, 9]);
      // from here its token has a number of its own
      await gm.evaluate((u) => /** @type {any} */ (globalThis).fromUuidSync(u).actor.update({ "system.resources.health.value": 6 }), ids.tokens.foe);
      expect((await at("foe")).health).toBe(6);
      await gm.evaluate(async ([name, book]) => {
        const s = await /** @type {any} */ (foundry).documents.Scene.create({ name: `${name} next`, tokenVision: false, flags: { "sots-extras": { adventure: { journal: book, book, n: 2, title: `${name} next`, kind: "", ins: [], outs: [], clues: [], lines: [], sections: {} } } } });
        await s.activate();
      }, /** @type {const} */ ([NAME, ids.book]));
      await expect.poll(async () => [await entry(), (await at("foe")).health]).toEqual([12, 9]);
      await expect(said(gm, "Haunt regains 3 Health")).toBeVisible();
    });

    steps.step("86.17: a hero's bonus against a disease, typed by hand, helps the test it brings", async () => {
      await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render({ force: true, position: { left: 20, top: 10, width: 900, height: 700 } }), ids.actors.hero);
      await toTab(gm.locator(".sots-hero:not(.sots-foe)"), "general");
      const effects = gm.locator(".sots-hero:not(.sots-foe) .sots-in-effect");
      await effects.locator("[data-add-effect]").selectOption({ label: "Custom" });
      await dialog(gm).locator("[name=label]").fill("Made-up tonic");
      await dialog(gm).locator("[name=stat]").selectOption("nextResist");
      await dialog(gm).locator("[name=how]").selectOption("add");
      await dialog(gm).locator("[name=n]").fill("3");
      await dialog(gm).locator("[name=lasts]").selectOption("removed");
      await dialog(gm).locator("button[data-action=ok]").click();
      const tonic = effects.locator(".sots-effect", { hasText: "Made-up tonic" });
      await expect(tonic).toBeVisible();
      await said(player, "tests to resist The wheezes.").locator("[data-sots-disease=test]").click({ button: "right" });
      await expect(dialog(player).locator("[name=next]")).toBeChecked();
      await expect(dialog(player).locator("[name=next]")).toHaveAttribute("data-adds", "3");
      await dialog(player).locator("button[data-action=ok]").click();
      await expect(tonic).toHaveCount(0);
      await expect(dialog(player)).toHaveCount(0);
    }, { needs: ["190.8 and 22.10: a foe heals as the next scene starts"] });

    steps.step("42.20: too much gear makes Athletics harder by the GM's number, and nothing else", async () => {
      const effects = gm.locator(".sots-hero:not(.sots-foe) .sots-in-effect");
      await effects.locator("[data-add-effect]").selectOption({ label: "Custom" });
      await dialog(gm).locator("[name=label]").fill("Made-up load");
      await dialog(gm).locator("[name=stat]").selectOption("harderFor");
      await dialog(gm).locator("[name=of]").selectOption({ label: "Athletics" });
      await dialog(gm).locator("[name=how]").selectOption("add");
      await dialog(gm).locator("[name=n]").fill("3");
      await dialog(gm).locator("[name=lasts]").selectOption("removed");
      await dialog(gm).locator("button[data-action=ok]").click();
      await expect(effects.locator(".sots-effect", { hasText: "Made-up load" })).toBeVisible();
      await expect.poll(() => player.evaluate((id) => /** @type {any} */ (game).actors.get(id).flags["sots-extras"]?.now?.harderFor?.athletics, ids.actors.hero)).toBe(3);
      const meets = async (/** @type {string} */ name) => {
        void player.evaluate(async ([id, n]) => {
          const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href);
          void rollTest(/** @type {any} */ (game).actors.get(id).items.getName(n), { board: true, difficulty: 4 });
        }, /** @type {const} */ ([ids.actors.hero, name]));
        await expect(dialog(player).locator("[name=difficulty]")).toHaveValue("4");
        const n = await dialog(player).locator("[name='on.tactics'] option:checked").evaluateAll((all) => all.map((el) => Number(/** @type {HTMLElement} */ (el).dataset.n)));
        await dialog(player).locator("[data-action=close]").click();
        await expect(dialog(player)).toHaveCount(0);
        return n;
      };
      expect(await meets("Athletics")).toEqual([3]);
      expect(await meets("Stealth")).toEqual([]);
      await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.close(), ids.actors.hero);
    }, { needs: ["86.17: a hero's bonus against a disease, typed by hand, helps the test it brings"] });
    await steps.play();
  } finally {
    await gm.evaluate(async (scene) => {
      await /** @type {any} */ (foundry).applications.instances.get("sots-extras-rules")?.close();
      await /** @type {any} */ (game).scenes.get(scene)?.activate();
    }, ids.scene);
    for (const page of [gm, player]) {
      await page.waitForFunction((id) => {
        const c = /** @type {any} */ (globalThis).canvas;
        return c.ready && c.scene?.id === id;
      }, ids.scene);
    }
    await gm.evaluate(async (name) => {
      for (const s of /** @type {any} */ (game).scenes.filter((/** @type {any} */ x) => x.name === `${name} next`)) await s.delete();
    }, NAME);
    await strikeFight(gm, player, ids);
  }
});
