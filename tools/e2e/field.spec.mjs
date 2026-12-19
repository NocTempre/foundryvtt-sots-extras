/**
 * The field of a fight: the range between two, the cover each has and who was
 * surprised, set on the fight screen by the GM and by the player whose hero is
 * up, and read by the attack: the Threshold it meets, the weapon it is made
 * with, what that weapon's tags do, and the shot to load again; then a ward
 * the hero weaves and draws on, and a foe's special that holds for the round. Nothing of it
 * shows while its rules are unset. Invented names; all it made is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";

const NAME = "sots-extras field check";
const RULES = {
  rangeRaise: 2, swayRange: 2, coverExposed: 1, coverMost: 2, surpriseRaise: 3, wardDivisor: 2,
  tables: { wards: [1, 2, 3, 4, 5].map((n) => ({ uses: n, band: 1, most: n === 1 ? 1 : null })), ranges: ["Nose", "Room", "Street", "Field", "Horizon"].map((name) => ({ name, distance: null })) },
};

test("range, cover and surprise are set on the fight screen and met by the attack", async ({ gm, player }) => {
  fs.mkdirSync("aia-tmp/shots/field", { recursive: true });
  const playerId = await player.evaluate(() => /** @type {any} */ (game).user.id);
  const was = await gm.evaluate(() => ({ scene: /** @type {any} */ (game).scenes.active?.id ?? null, settings: Object.fromEntries(["rules", "stage", "dashboard"].map((k) => [k, /** @type {any} */ (game).settings.get("sots-extras", k)])) }));
  const ids = await gm.evaluate(async ([name, user]) => {
    const F = /** @type {any} */ (foundry);
    const g = /** @type {any} */ (game);
    await g.settings.set("sots-extras", "rules", {});
    const hero = await F.documents.Actor.create({ name: `${name} hero`, type: "pc", ownership: { default: 0, [String(user)]: 3 } });
    for (let i = 0; i < 100 && hero.items.size < 35; i++) await new Promise((r) => setTimeout(r, 100));
    const attack = { kind: "attack", ability: "warfare", tracks: ["health"] };
    await hero.createEmbeddedDocuments("Item", [
      { name: "Bolt thrower", type: "sots-extras.ability", system: { ...attack, damage: { modifier: 2, fixed: 0 }, ranges: [4], tags: ["Armor-piercing 1", "Reload"] } },
      { name: "Letter opener", type: "sots-extras.ability", system: { ...attack, damage: { modifier: 0, fixed: 0 }, ranges: [1] } },
    ]);
    const warfare = hero.items.find((/** @type {any} */ i) => i.type === "generalAbility" && i.name === "Warfare");
    await warfare.update({ "system.rating": 12, "system.pool": 12, "system.max": 15 });
    await hero.update({ "system.stats.armor": 1 });
    await hero.items.find((/** @type {any} */ i) => i.type === "investigativeAbility" && i.name === "Forgotten Lore").update({ "system.rating": 3, "system.pool": 3 });
    const foe = await F.documents.Actor.create({ name: `${name} foe`, type: "npc", system: { stats: { hitThreshold: 4, armor: 2 }, resources: { health: { min: -12, value: 20, max: 20 } } }, items: [{ name: "Stone skin", type: "sots-extras.ability", system: { kind: "special", round: { threshold: 2, half: true } } }] });
    // an adventure's scene, so the fight stands over the stage
    const book = await F.documents.JournalEntry.create({ name, flags: { "sots-extras": { adventure: true } } });
    const scene = await F.documents.Scene.create({ name, width: 1000, height: 800, tokenVision: false, flags: { "sots-extras": { adventure: { journal: book.id, book: book.id, n: 1, title: name, kind: "", ins: [], outs: [], cast: [], foes: [], clues: [], lines: [], sections: {} } } } });
    const tokens = await scene.createEmbeddedDocuments("Token", [{ actorId: hero.id, name: "Hero", x: 100, y: 100 }, { actorId: foe.id, name: "Foe", x: 300, y: 100 }]);
    await scene.activate();
    const combat = await /** @type {any} */ (globalThis).CONFIG.Combat.documentClass.create({ scene: scene.id, active: true });
    const [a, b] = await combat.createEmbeddedDocuments("Combatant", tokens.map((/** @type {any} */ t) => ({ tokenId: t.id, sceneId: scene.id, actorId: t.actorId })));
    await combat.startCombat();
    const { giveTurn } = await import(new URL("/modules/sots-extras/scripts/rules/initiative.mjs", location.href).href);
    await giveTurn(combat, a.id);
    return { hero: hero.id, foe: foe.id, scene: scene.id, book: book.id, combat: combat.id, a: a.id, b: b.id, warfare: warfare.uuid };
  }, /** @type {const} */ ([NAME, playerId]));
  try {
    for (const page of [gm, player]) {
      // what Foundry and the system ask of a new world is not over the fight
      await page.evaluate(async () => { const F = /** @type {any} */ (foundry); for (const app of [...F.applications.instances.values()]) if (app instanceof F.applications.api.DocumentSheetV2 || app instanceof F.applications.api.DialogV2) await app.close(); });
      await page.waitForFunction((id) => /** @type {any} */ (globalThis).canvas.ready && /** @type {any} */ (globalThis).canvas.scene?.id === id, ids.scene);
      await expect(page.locator("#sots-extras-carousel .sots-carousel-turn")).toHaveCount(2);
      // the fight as it stands over the stage
      await expect(page.locator("#sots-extras-carousel.is-large")).toBeVisible();
    }
    const bar = (/** @type {import("@playwright/test").Page} */ page) => page.locator("#sots-extras-carousel");
    await expect(bar(player).locator(".is-card")).toHaveAttribute("data-combatant-id", ids.a);
    await expect(bar(player).locator("[data-field]")).toHaveCount(0);
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), RULES);
    await gm.evaluate(() => /** @type {any} */ (foundry.applications.instances.get("sots-extras-carousel")).render());
    await player.evaluate(() => /** @type {any} */ (foundry.applications.instances.get("sots-extras-carousel")).render());

    // the player whose hero is up says how far the foe is; the GM's client makes the write
    const kept = () => gm.evaluate((id) => /** @type {any} */ (game).combats.get(id).getFlag("sots-extras", "field") ?? {}, ids.combat);
    await bar(player).locator(`[data-combatant-id="${ids.b}"] [data-field=range]`).selectOption({ label: "Horizon" });
    await expect.poll(async () => Object.values((await kept()).ranges ?? {})).toEqual([5]);
    await expect(bar(gm).locator(`[data-combatant-id="${ids.b}"] [data-field=range]`)).toHaveValue("5");
    await bar(player).locator("[data-field=surprised]").check();
    await expect.poll(async () => (await kept()).surprised?.[ids.a]).toBe(1);
    // the foe's own cover is the GM's to set, on the foe's card
    await bar(gm).locator(`[data-combatant-id="${ids.b}"] .sots-carousel-face`).click();
    await expect(bar(gm).locator(".is-card")).toHaveAttribute("data-combatant-id", ids.b);
    await bar(gm).locator("[data-field=cover][data-track=health]").selectOption("1");
    await expect.poll(async () => (await kept()).cover?.[ids.b]?.health).toBe(1);
    await bar(gm).screenshot({ path: "aia-tmp/shots/field/gm.png" });
    await bar(player).screenshot({ path: "aia-tmp/shots/field/player.png" });

    // the attack: 4 as the sheet has it, 1 for the cover, 2 for the long shot; and the surprise raises it
    await player.evaluate((id) => {
      const c = /** @type {any} */ (globalThis).canvas;
      for (const x of c.tokens.placeables) x.setTarget(x.document.actorId === id, { releaseOthers: false });
    }, ids.foe);
    await player.evaluate(() => { const ui = /** @type {any} */ (globalThis).ui; ui.sidebar.expand?.(); ui.sidebar.changeTab("chat", "primary"); });
    const attack = () => bar(player).locator(".is-card [data-action=act]", { hasText: "Warfare" }).click();
    await attack();
    const dialog = player.locator(".sots-roll-dialog");
    await expect(dialog.locator("[name=difficulty]")).toHaveValue("7");
    await expect(dialog.locator(".sots-roll-met")).toHaveText("Threshold 7: Full cover +1, Horizon range +2");
    await expect(dialog.locator(".sots-roll-raise")).toContainText("Surprised +3");
    // the short blade does not reach: only the cover counts, and the line says so
    await dialog.locator("[name=weapon]").selectOption({ label: "Letter opener" });
    await expect(dialog.locator("[name=difficulty]")).toHaveValue("5");
    await expect(dialog.locator(".sots-roll-met")).toContainText("out of reach at Horizon range");
    await dialog.locator("[name=weapon]").selectOption({ label: "Bolt thrower" });
    await expect(dialog.locator("[name=difficulty]")).toHaveValue("7");
    await player.screenshot({ path: "aia-tmp/shots/field/dialog.png" });
    await dialog.locator("[name=spend]").fill("12");
    await dialog.locator("button[data-action=ok]").click();
    // 12 and a die, less 3, always reaches 7; the bolt goes through one of the foe's 2 Armor
    const card = player.locator("#sidebar .chat-message").last();
    await expect(card.locator(".is-hit")).toContainText("Threshold 7");
    await expect(card.locator(".sots-card-tags")).toContainText("Armor-piercing 1; Reload");
    await expect(card.locator("[data-sots-apply=health] + .sots-card-sum")).toContainText("Armor 1");
    await card.screenshot({ path: "aia-tmp/shots/field/card.png" });

    // the shot bolt thrower waits to be loaded: the next attack is with the blade, until it is
    await attack();
    await expect(dialog.locator("[name=weapon] option:checked")).toHaveText("Letter opener");
    await expect(dialog.locator("[name=weapon] option:disabled")).toHaveText("Bolt thrower (to reload)");
    await dialog.locator("[data-action=close]").first().click();
    await card.locator("[data-sots-reload]").click();
    await attack();
    await expect(dialog.locator("[name=weapon] option:checked")).toHaveText("Bolt thrower");
    await dialog.locator("[data-action=close]").first().click();

    // a ward of two points: over those near enough, so not the foe on the horizon
    await bar(player).locator(".is-card [data-action=weave]").click();
    const weave = player.locator(".sots-ward-dialog");
    await weave.locator("[name=points]").selectOption("2");
    await expect(weave.locator(`[name=who][value="${ids.b}"]`)).toBeDisabled();
    await expect(weave.locator(`[name=who][value="${ids.a}"]`)).toBeChecked();
    await player.screenshot({ path: "aia-tmp/shots/field/weave.png" });
    await weave.locator("button[data-action=ok]").click();
    await expect(bar(player).locator(".is-card output", { hasText: "2" }).last()).toBeVisible();
    const wards = () => gm.evaluate((id) => Object.values(/** @type {any} */ (game).combats.get(id).getFlag("sots-extras", "wards") ?? {}).map((/** @type {any} */ w) => w.left), ids.combat);
    await expect.poll(wards).toEqual([2]);
    // a blow of 7 at the hero's Armor 1: 6, or 3 with the ward
    const blow = (/** @type {string} */ from, /** @type {string} */ at) => gm.evaluate(async ([id, to, scene]) => {
      const { rollDamage } = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
      const g = /** @type {any} */ (game);
      const token = g.scenes.get(scene).tokens.find((/** @type {any} */ x) => x.actorId === to);
      await rollDamage({ actor: g.actors.get(id), name: "A blow", ability: "warfare", fixed: 7, tracks: ["health"], targets: [{ uuid: token.uuid, name: token.name }] });
    }, /** @type {const} */ ([from, at, ids.scene]));
    await blow(ids.foe, ids.hero);
    const hurt = player.locator("#sidebar .chat-message").last();
    await expect(hurt.locator("[data-sots-apply=health]:not([data-ward])")).toHaveText("Apply 6 to Health");
    await expect(hurt.locator("[data-ward]")).toHaveText("With the ward: 3 to Health");
    await hurt.screenshot({ path: "aia-tmp/shots/field/ward.png" });
    const health = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).system.resources.health.value, ids.hero);
    const before = await health();
    await hurt.locator("[data-ward]").click();
    await expect(hurt.locator(".sots-card-done")).toHaveText("3 applied to Health (ward)");
    await expect.poll(wards).toEqual([1]);
    expect(await health()).toBe(before - 3);
    // the GM takes it back, and the use with it
    await gm.evaluate(() => { const ui = /** @type {any} */ (globalThis).ui; ui.sidebar.expand?.(); ui.sidebar.changeTab("chat", "primary"); });
    await gm.locator("#sidebar .chat-message").last().locator("[data-sots-undo]").click();
    await expect.poll(wards).toEqual([2]);
    expect(await health()).toBe(before);

    // the foe's special holds for the round: its Threshold two higher, the blow's 5 past its Armor halved
    await bar(gm).locator(".is-card [data-action=act]", { hasText: "Stone skin" }).click();
    await attack();
    await expect(dialog.locator("[name=difficulty]")).toHaveValue("9");
    await dialog.locator("[data-action=close]").first().click();
    await blow(ids.hero, ids.foe);
    await expect(gm.locator("#sidebar .chat-message").last().locator("[data-sots-apply=health]")).toHaveText("Apply 2 to Health");
  } finally {
    await player.evaluate(() => { for (const x of [.../** @type {any} */ (game).user.targets]) x.setTarget(false, { releaseOthers: false }); });
    await gm.evaluate(async ([got, before]) => {
      const g = /** @type {any} */ (game);
      for (const [k, v] of Object.entries(before.settings)) await g.settings.set("sots-extras", k, v);
      await g.combats.get(got.combat)?.delete();
      // each seat draws its tokens again without their turn marks: core breaks if the scene goes first
      await new Promise((r) => setTimeout(r, 1000));
      if (before.scene) await g.scenes.get(before.scene)?.activate();
      else await g.scenes.active?.update({ active: false });
    }, /** @type {const} */ ([ids, was]));
    for (const page of [gm, player]) await page.waitForFunction(([id, had]) => { const c = /** @type {any} */ (globalThis).canvas; return had ? c.ready && c.scene?.id !== id : !c.ready && !c.scene; }, [ids.scene, was.scene]);
    await gm.evaluate(async (got) => {
      const g = /** @type {any} */ (game);
      await g.scenes.get(got.scene)?.delete();
      await g.journal.get(got.book)?.delete();
      for (const id of [got.hero, got.foe]) await g.actors.get(id)?.delete();
    }, ids);
  }
});
