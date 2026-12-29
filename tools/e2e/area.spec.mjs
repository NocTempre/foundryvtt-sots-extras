/**
 * Corruption spent on a hit, from the player's seat: damage to everyone
 * within a range of the target, whom the sorcerer picks for a point of Lore,
 * and the place scarred by the GM when it is let out. Invented names and
 * numbers; all it made is deleted.
 */
import fs from "node:fs";
import { bring, expect, test } from "./fixtures.mjs";
import { aimAt, stageFight, strikeFight } from "./fight-stage.mjs";

const RULES = {
  attackSpendBonus: 3, corruptionBonus: 2, internalBase: 1, internalStep: 1, externalBase: 1, externalStep: 1, externalLoss: 2,
  tables: {
    ranges: ["Nose", "Room", "Street", "Field", "Horizon"].map((name) => ({ name, distance: null })),
    corruptionArea: [{ spend: 1, single: "1 die +7", point: "5 damage", close: "-" }, { spend: 2, single: "2 dice +7", point: "1 die +7", close: "4 damage" }],
    corruptionStages: [{ stage: "1", effect: "The milk turns.", heals: "a week", cleanse: "1" }, { stage: "2", effect: "The walls hum.", heals: "a year", cleanse: "5" }],
  },
};
const foe = (/** @type {string} */ key) => ({ key, name: key, type: /** @type {const} */ ("npc"), system: { stats: { hitThreshold: 3, armor: 0 }, resources: { health: { min: -12, value: 30, max: 30 } } } });

test("Corruption on a hit hurts everyone near the target, and scars the place", { tag: ["@core.26.11", "@core.41.4", "@core.113.2", "@core.114.1", "@core.115.4", "@core.118.10", "@lf.3.7", "@lf.8.13"] }, async ({ gm, player }) => {
  fs.mkdirSync("aia-tmp/shots/area", { recursive: true });
  const ids = await stageFight(gm, player, "sots-extras area check", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { "Sorcery": 12, "Corruption": 3, "Forgotten Lore": 1 } },
    foe("brute"), foe("thug"), foe("archer"),
  ]);
  try {
    await gm.evaluate(async ([rules, hero]) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "rules", rules);
      const sorcery = g.actors.get(hero).items.getName("Sorcery");
      await sorcery.setFlag("sots-extras", "role", { ...sorcery.getFlag("sots-extras", "role"), track: "health" });
    }, /** @type {const} */ ([RULES, ids.actors.hero]));
    // the archer is too far from the brute to be in it; nobody said how far the thug is
    await gm.evaluate(([combat, a, b]) => /** @type {any} */ (game).combats.get(combat).setFlag("sots-extras", "field", { ranges: { [[a, b].sort((x, y) => (x < y ? -1 : Number(x > y))).join("-")]: 4 } }), [ids.combat, ids.turns.brute, ids.turns.archer]);
    const dialog = player.locator(".sots-roll-dialog");
    const pool = (/** @type {string} */ name) => gm.evaluate(([id, n]) => /** @type {any} */ (game).actors.get(id).items.getName(n).system.pool, [ids.actors.hero, name]);
    // a player's test names the foe they targeted, and tells them of nobody else on the scene
    await gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.update({ "system.stats.alertness": 2, "system.stats.stealth": -1 }), ids.tokens.brute);
    const watched = async (/** @type {string} */ name) => {
      void player.evaluate(async ([id, n]) => {
        const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href);
        void rollTest(/** @type {any} */ (game).actors.get(id).items.getName(n), { board: true });
      }, /** @type {const} */ ([ids.actors.hero, name]));
      await expect(dialog.locator("[name=difficulty]")).toBeVisible();
      const said = await dialog.locator("[name=watch] option").allTextContents();
      await dialog.locator("[data-action=close]").click();
      await expect(dialog).toHaveCount(0);
      return said.slice(1);
    };
    expect(await watched("Stealth")).toEqual([]);
    await aimAt(player, ids.tokens.brute);
    expect(await watched("Stealth")).toEqual(["brute on the lookout (+2)", "brute in hiding (−1)"]);
    expect(await watched("Burglary")).toEqual(["brute in hiding (−1)"]);
    expect(await watched("Athletics")).toEqual([]);
    void player.evaluate(async (id) => {
      const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href);
      void rollTest(/** @type {any} */ (game).actors.get(id).items.getName("Sorcery"), { board: true });
    }, ids.actors.hero);
    await dialog.locator("[name=spend]").fill("12");
    // a Sorcery attack takes more than one point for its roll
    await expect(dialog.locator("[name=point] option", { hasText: "Corruption" })).toHaveText(["Corruption (3)", "Corruption ×2 (+6)", "Corruption ×3 (+9)"]);
    const says = dialog.locator(".sots-roll-corruption");
    await (await bring(dialog, "corruption")).fill("2");
    await expect(says).toHaveText("2d6 + 7 more damage");
    await (await bring(dialog, "corruptionOn")).selectOption("2");
    await expect(says).toHaveText("4 damage to each");
    await (await bring(dialog, "corruption")).fill("1");
    await expect(says).toHaveText("1 Corruption does no damage there.");
    await (await bring(dialog, "corruption")).fill("2");
    await (await bring(dialog, "corruptionSpare")).selectOption("lore");
    await player.screenshot({ path: "aia-tmp/shots/area/dialog.png" });
    await dialog.locator("button[data-action=ok]").click();

    // it hit: who stands there
    const who = dialog.locator("[name=who]");
    await expect(who).toHaveCount(3);
    await expect(dialog.locator("label", { hasText: "brute" }).locator("input")).toBeChecked();
    await expect(dialog.locator("label", { hasText: "archer" })).toHaveCount(0);
    await dialog.locator("label", { hasText: "thug" }).locator("input").check();
    await player.screenshot({ path: "aia-tmp/shots/area/who.png" });
    await dialog.locator("button[data-action=ok]").click();
    const last = () => player.evaluate(() => {
      const m = /** @type {any} */ (game).messages.contents.at(-1);
      return { total: m.rolls[0]?.total, card: m.getFlag("sots-extras", "card") };
    });
    await expect.poll(async () => (await last()).card?.kind).toBe("damage");
    expect(await last()).toMatchObject({ total: 4, card: { tracks: ["health"], targets: [{ name: "brute" }, { name: "thug" }] } });
    const card = player.locator("#sidebar .chat-message").last();
    await card.locator("[data-sots-apply=health]").last().click();
    await expect.poll(() => gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.system.resources.health.value, ids.tokens.thug)).toBe(26);
    // the card is drawn again once the damage is on it
    await expect(() => card.screenshot({ path: "aia-tmp/shots/area/card.png" })).toPass();
    expect([await pool("Corruption"), await pool("Forgotten Lore")]).toEqual([1, 0]);

    // let out, it scars the place: the GM's to say
    await player.locator("#sidebar [data-sots-corruption=outward]").last().click();
    await expect(player.locator("#sidebar [data-sots-ally-test]")).toBeVisible();
    await expect(player.locator("#sidebar [data-sots-scar]")).toHaveCount(0);
    const scar = gm.locator("#sidebar [data-sots-scar]");
    await expect(scar).toHaveText("Scar this place: stage 2");
    await scar.click();
    const stage = () => gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).getFlag("sots-extras", "scar") ?? 0, ids.scene);
    await expect.poll(stage).toBe(2);
    await gm.evaluate((id) => /** @type {any} */ (game).combats.get(id).delete(), ids.combat);
    const dash = gm.locator("#sots-extras-dashboard");
    await gm.evaluate(() => /** @type {any} */ (foundry.applications.instances.get("sots-extras-dashboard")).togglePane("notes"));
    await expect(dash.locator(".sots-screen-scar")).toContainText("The walls hum.");
    await gm.screenshot({ path: "aia-tmp/shots/area/scar.png" });
    await dash.locator("[name=scar]").fill("1");
    await dash.locator("[name=scar]").press("Tab");
    await expect.poll(stage).toBe(1);
    await expect(dash.locator(".sots-screen-scar")).toContainText("The milk turns.");
    // and in the scene's own settings
    await gm.evaluate((id) => {
      void /** @type {any} */ (game).scenes.get(id).sheet.render({ force: true });
    }, ids.scene);
    await expect(gm.locator(".sots-scene-scar input")).toHaveValue("1");
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).sheet.close(), ids.scene);
  } finally {
    await strikeFight(gm, player, ids);
  }
});

test("a corrupted place takes Morale once a scene, may possess, and is cleansed between the heroes", { tag: ["@core.25.4", "@core.119.1", "@core.120.10"] }, async ({ gm, player }) => {
  fs.mkdirSync("aia-tmp/shots/area", { recursive: true });
  const NAME = "sots-extras scar check";
  const ids = await stageFight(gm, player, NAME, [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { "Morale": 9, "Forgotten Lore": 5 } },
    { key: "friend", name: "Friend", type: "pc", own: true, abilities: { "Morale": 9, "Forgotten Lore": 4 } },
    foe("thug"),
  ]);
  // made-up numbers: the third stage takes more after dark, the first possesses and lets Grit count
  const row = (/** @type {string} */ stage, more = {}) => ({ stage, effect: `Stage ${stage} hums.`, heals: "a week", cleanse: "some", loss: null, dark: null, grit: false, lingers: false, possess: false, ability: "Forgotten Lore", cost: 5, least: 2, ...more });
  const stages = [row("1", { loss: 3, grit: true, possess: true }), row("2", { loss: 1, lingers: true }), row("3", { loss: 2, dark: 5 })];
  const dash = gm.locator("#sots-extras-dashboard");
  const enter = dash.locator("[data-action=scarEnter]");
  const cleanse = dash.locator("[data-action=scarCleanse]");
  const dialog = gm.locator(".sots-roll-dialog");
  const chat = (/** @type {import("@playwright/test").Page} */ page) => page.locator("#sidebar .chat-message");
  const now = () => gm.evaluate(([scene, a, b]) => {
    const g = /** @type {any} */ (game);
    const of = (/** @type {string} */ id, /** @type {string} */ name) => g.actors.get(id).items.getName(name).system.pool;
    return { stage: g.scenes.get(scene).getFlag("sots-extras", "scar") ?? 0, morale: [of(a, "Morale"), of(b, "Morale")], lore: [a, b].map((id) => g.actors.get(id).items.find((/** @type {any} */ i) => i.getFlag("sots-extras", "key") === "forgotten-lore").system.pool) };
  }, [ids.scene, ids.actors.hero, ids.actors.friend]);
  const notesOpen = () => gm.evaluate(async () => {
    const dashboard = /** @type {any} */ (foundry.applications.instances.get("sots-extras-dashboard"));
    if (dashboard.pane !== "notes") await dashboard.togglePane("notes");
  });
  const undo = () => chat(gm).last().locator("button", { hasText: "Undo" }).click();
  try {
    await gm.evaluate(async ([rules, combat, scene]) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "rules", rules);
      await g.combats.get(combat).delete();
      await g.scenes.get(scene).setFlag("sots-extras", "scar", 3);
    }, /** @type {const} */ ([{ ...RULES, tables: { ...RULES.tables, corruptionStages: stages } }, ids.combat, ids.scene]));
    // the party here is the check's own two heroes, whatever the world holds
    const pick = async (/** @type {string[]} */ names) => {
      for (const label of await dialog.locator(".sots-who label").all()) {
        const said = String(await label.textContent()).trim();
        await label.locator("input").setChecked(names.some((n) => said.startsWith(n)));
      }
    };
    // an earlier check may have left the drawer open
    await notesOpen();
    await expect(enter).toBeVisible();
    await expect(enter).toHaveText("They come in");
    await enter.scrollIntoViewIfNeeded();
    await gm.screenshot({ path: "aia-tmp/shots/area/scar-notes.png" });

    // the board: a stage less with each range, more after dark, and the number typed over
    await enter.click({ button: "right" });
    const loss = dialog.locator("[name=loss]");
    await expect(dialog.locator("[name=at] option")).toHaveText(["Nose: stage 3", "Room: stage 2", "Street: stage 1"]);
    await expect(loss).toHaveValue("2");
    await dialog.locator("[name=dark]").check();
    await expect(loss).toHaveValue("5");
    await dialog.locator("[name=at]").selectOption("2");
    await expect(loss).toHaveValue("1");
    await expect(dialog.locator("[data-dark]")).toBeHidden();
    await dialog.locator("[name=at]").selectOption("3");
    await expect(loss).toHaveValue("5");
    await pick(["Hero"]);
    await dialog.screenshot({ path: "aia-tmp/shots/area/scar-board.png" });
    await dialog.locator("button[data-action=ok]").click();
    await expect.poll(async () => (await now()).morale).toEqual([4, 9]);
    await gm.evaluate(() => {
      const bar = /** @type {any} */ (globalThis).ui.sidebar;
      bar.changeTab("chat", "primary");
      bar.expand();
    });
    await expect(chat(gm).last()).toContainText("Hero loses 5 Morale.");
    await expect(chat(gm).last()).toContainText("stage 3");
    await expect(chat(gm).last()).toContainText("After dark");
    await gm.screenshot({ path: "aia-tmp/shots/area/scar-hurt.png" });

    // not twice in a scene: the hero hurt is left out, unless the GM ticks them; an Undo lets it hurt them again
    await enter.click({ button: "right" });
    await expect(dialog.locator(".sots-who label", { hasText: "Hero" }).first()).toContainText("hurt here this scene");
    await expect(dialog.locator(".sots-who label", { hasText: "hurt here this scene" }).locator("input")).not.toBeChecked();
    await dialog.locator("[data-action=close]").click();
    await expect(dialog).toHaveCount(0);
    await undo();
    await expect.poll(async () => (await now()).morale).toEqual([9, 9]);
    const hurt = () => gm.evaluate((id) => Object.keys(/** @type {any} */ (game).scenes.get(id).getFlag("sots-extras", "scarHurt") ?? {}).length, ids.scene);
    await expect.poll(hurt).toBe(0);

    // a number changed on the board is saved to the table
    await enter.click({ button: "right" });
    await loss.fill("4");
    await dialog.locator("button[data-action=save]").click();
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules").tables.corruptionStages[2].loss)).toBe(4);
    await expect(dialog).toHaveCount(0);

    // the first stage possesses: the hero chooses, and Grit counts
    await gm.evaluate(async ([scene, hero]) => {
      const g = /** @type {any} */ (game);
      await g.scenes.get(scene).setFlag("sots-extras", "scar", 1);
      await g.actors.get(hero).update({ "system.stats.grit": 1 });
    }, [ids.scene, ids.actors.hero]);
    await enter.click({ button: "right" });
    await expect(loss).toHaveValue("3");
    await pick(["Hero", "Friend"]);
    await dialog.locator("button[data-action=ok]").click();
    await expect.poll(hurt).toBe(2);
    await player.evaluate(() => {
      const bar = /** @type {any} */ (globalThis).ui.sidebar;
      bar.changeTab("chat", "primary");
      bar.expand();
    });
    const choice = (/** @type {string} */ who) => chat(player).filter({ hasText: `reaches for ${NAME} ${who}` });
    await expect(choice("hero").locator("[data-sots-frenzy=take]")).toHaveText("Lose 2 Morale");
    await expect(choice("friend").locator("[data-sots-frenzy=take]")).toHaveText("Lose 3 Morale");
    await player.screenshot({ path: "aia-tmp/shots/area/scar-possess.png" });
    await choice("hero").locator("[data-sots-frenzy=take]").click();
    await expect.poll(async () => (await now()).morale).toEqual([7, 9]);
    await choice("friend").locator("[data-sots-frenzy=yield]").click();
    await expect(chat(player).last()).toContainText("is possessed by");
    expect((await now()).morale).toEqual([7, 9]);

    // the scene is over: it may hurt them again
    await gm.evaluate(async () => (await import(new URL("/modules/sots-extras/scripts/rules/refresh.mjs", location.href).href)).endScene(true));
    await expect.poll(hurt).toBe(0);

    // half dark, by Foundry's own darkness: a click asks first
    await gm.evaluate((scene) => /** @type {any} */ (game).scenes.get(scene).update({ "flags.sots-extras.scar": 3, "environment.darknessLevel": 0.4 }), ids.scene);
    await expect(dash.locator("[name=scar]")).toHaveValue("3");
    await enter.click();
    await expect(dialog.locator("[name=dark]")).toBeChecked();
    await dialog.locator("[data-action=close]").click();
    await expect(dialog).toHaveCount(0);
    // the quick reference keeps to the words
    const control = (/** @type {string} */ name) => gm.locator(`#scene-controls [data-control="${name}"]`);
    await control("sotsReferences").click();
    await gm.locator('#scene-controls-tools [data-tool="corruptionStages"]').click();
    const panel = gm.locator("#sots-extras-reference-corruptionStages");
    await expect(panel.locator("thead th")).toHaveCount(4);
    await panel.screenshot({ path: "aia-tmp/shots/area/scar-reference.png" });
    await gm.evaluate(() => /** @type {any} */ (foundry.applications.instances.get("sots-extras-reference-corruptionStages")).close());
    await control("sotsScreen").click();
    await notesOpen();
    await expect(cleanse).toBeVisible();

    // cleansing: 5 points between them, 2 at a time, from one ability, whatever a hero calls it
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Forgotten Lore").update({ name: "Old Lore" }), ids.actors.friend);
    await gm.evaluate((scene) => /** @type {any} */ (game).scenes.get(scene).setFlag("sots-extras", "scar", 3), ids.scene);
    await cleanse.click();
    const card = chat(player).filter({ hasText: "To cleanse" }).filter({ has: player.locator("[data-sots-charge]") });
    const pay = card.locator("[data-sots-charge]");
    await expect(pay).toHaveText("Spend 2 (5 left)");
    await expect(card).toContainText("It takes 5 points of Forgotten Lore");
    await player.evaluate((id) => /** @type {any} */ (game).user.update({ character: id }), ids.actors.hero);
    await pay.click();
    await expect.poll(async () => (await now()).lore).toEqual([3, 4]);
    await expect(pay).toHaveText("Spend 2 (3 left)");
    // the second hero gives the rest from the window, and the place is a stage better
    await player.evaluate((id) => /** @type {any} */ (game).user.update({ character: id }), ids.actors.friend);
    await pay.click({ button: "right" });
    const board = player.locator(".sots-roll-dialog");
    await expect(board.locator("[name=n]")).toHaveValue("2");
    await board.locator("[data-stack='1']").click();
    await board.screenshot({ path: "aia-tmp/shots/area/scar-pay.png" });
    await board.locator("button[data-action=ok]").click();
    await expect.poll(now).toEqual({ stage: 2, morale: [7, 9], lore: [3, 1] });
    await expect(pay).toBeDisabled();
    await player.screenshot({ path: "aia-tmp/shots/area/scar-cleansed.png" });
    // one Undo gives back the last points, the stage and what the card says is owed
    await chat(gm).filter({ hasText: "is cleaner" }).locator("button", { hasText: "Undo" }).click();
    await expect.poll(now).toEqual({ stage: 3, morale: [7, 9], lore: [3, 4] });
    await expect(pay).toHaveText("Spend 2 (3 left)");
    await expect(card).toContainText("what it did is undone");
    await expect(board).toHaveCount(0);
    // paid again, and the first payment undone: the stage goes back up with it, and only once
    await pay.click({ button: "right" });
    await board.locator("[data-stack='1']").click();
    await board.locator("button[data-action=ok]").click();
    await expect.poll(now).toEqual({ stage: 2, morale: [7, 9], lore: [3, 1] });
    await expect(card).not.toContainText("what it did is undone");
    const paid = chat(gm).filter({ hasText: "spends" }).filter({ has: gm.locator("button", { hasText: "Undo" }) });
    // what else was spent before has an Undo too: the last two are these
    await paid.nth(-2).locator("button", { hasText: "Undo" }).click();
    await expect.poll(now).toEqual({ stage: 3, morale: [7, 9], lore: [5, 1] });
    await expect(pay).toHaveText("Spend 2 (2 left)");
    await player.screenshot({ path: "aia-tmp/shots/area/scar-back.png" });
    await paid.last().locator("button", { hasText: "Undo" }).click();
    await expect.poll(now).toEqual({ stage: 3, morale: [7, 9], lore: [5, 4] });
    await expect(pay).toHaveText("Spend 2 (5 left)");
  } finally {
    await player.evaluate(() => /** @type {any} */ (game).user.update({ character: null }));
    await strikeFight(gm, player, ids);
  }
});
