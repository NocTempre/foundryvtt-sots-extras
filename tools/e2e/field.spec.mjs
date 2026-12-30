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
import { aimAt, dragCoin, stageFight, strikeFight } from "./fight-stage.mjs";

const NAME = "sots-extras field check";
const RULES = {
  halfDivisor: 2, rangeRaise: 2, handRange: 2, swayRange: 2, coverExposed: 1, coverMost: 2, surpriseRaise: 3, wardDivisor: 2,
  tables: { wards: [1, 2, 3, 4, 5].map((n) => ({ uses: n, band: 1, most: n === 1 ? 1 : null })), ranges: ["Nose", "Room", "Street", "Field", "Horizon"].map((name) => ({ name, distance: null })) },
};

test("range, cover and surprise are set on the fight screen and met by the attack", { tag: ["@core.63.25", "@core.64.6", "@core.75.14", "@core.76.2", "@core.76.7", "@core.77.6", "@core.132.7", "@core.132.12", "@core.161.1", "@core.165.1.3"] }, async ({ gm, player }) => {
  fs.mkdirSync("aia-tmp/shots/field", { recursive: true });
  const weapon = { kind: "attack", ability: "warfare", tracks: ["health"] };
  const got = await stageFight(gm, player, NAME, [
    { key: "hero", name: "Hero", type: "pc", own: true, system: { stats: { armor: 1 } }, abilities: { "Warfare": 12, "Forgotten Lore": 3 }, items: [
      { name: "Bolt thrower", type: "sots-extras.ability", system: { ...weapon, damage: { modifier: 2, fixed: 0 }, ranges: [4], tags: ["Armor-piercing 1", "Reload 2"] } },
      { name: "Letter opener", type: "sots-extras.ability", system: { ...weapon, damage: { modifier: 0, fixed: 0 }, ranges: [1] } },
    ] },
    { key: "foe", name: "Foe", type: "npc", system: { stats: { hitThreshold: 4, armor: 2 }, resources: { health: { min: -12, value: 20, max: 20 } } }, items: [{ name: "Stone skin", type: "sots-extras.ability", system: { kind: "special", round: { threshold: 2, half: true } } }] },
  ]);
  const ids = { ...got, hero: got.actors.hero, foe: got.actors.foe, a: got.turns.hero, b: got.turns.foe };
  try {
    const bar = (/** @type {import("@playwright/test").Page} */ page) => page.locator("#sots-extras-carousel");
    await expect(bar(player).locator(".is-card")).toHaveAttribute("data-combatant-id", ids.a);
    await expect(bar(player).locator("[data-field]")).toHaveCount(0);
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), RULES);

    // the player whose hero is up says how far the foe is; the GM's client makes the write
    const kept = () => gm.evaluate((id) => /** @type {any} */ (game).combats.get(id).getFlag("sots-extras", "field") ?? {}, ids.combat);
    const coin = (/** @type {import("@playwright/test").Page} */ page) => bar(page).locator(`[data-map-coin][data-combatant-id="${ids.b}"]`);
    await dragCoin(player, coin(player), bar(player).locator("[data-map-zone]", { hasText: "Horizon" }));
    await expect.poll(async () => Object.values((await kept()).ranges ?? {})).toEqual([5]);
    await expect(coin(gm)).toHaveAttribute("data-at", "5");
    await bar(player).locator("[data-field=surprised]").check();
    const now = (/** @type {string} */ uuid) => gm.evaluate((u) => /** @type {any} */ (foundry).utils.fromUuidSync(u).actor.flags["sots-extras"]?.now ?? {}, uuid);
    await expect.poll(async () => (await now(ids.tokens.hero)).surprised).toBe(3);
    // the foe's own cover is the GM's to set, on the foe's card
    await bar(gm).locator(`[data-combatant-id="${ids.b}"] .sots-carousel-face`).click();
    await expect(bar(gm).locator(".is-card")).toHaveAttribute("data-combatant-id", ids.b);
    await bar(gm).locator("[data-field=cover][data-track=health]").selectOption("1");
    await expect.poll(async () => (await now(ids.tokens.foe)).cover?.health).toBe(1);
    // standing in the open takes the cover's place, and the other way round
    await bar(gm).locator("[data-field=cover][data-track=health]").selectOption("-1");
    await expect.poll(async () => (await now(ids.tokens.foe)).cover?.health).toBe(-1);
    await expect(bar(gm).locator("[data-field=cover][data-track=health]")).toHaveValue("-1");
    await bar(gm).locator("[data-field=cover][data-track=health]").selectOption("1");
    await expect.poll(async () => (await now(ids.tokens.foe)).cover?.health).toBe(1);
    await bar(gm).screenshot({ path: "aia-tmp/shots/field/gm.png" });
    await bar(player).screenshot({ path: "aia-tmp/shots/field/player.png" });

    // the attack: 4 as the sheet has it, 1 for the cover, 2 for the long shot; and the surprise raises it
    await aimAt(player, ids.tokens.foe);
    const attack = () => bar(player).locator(".is-card [data-action=act]", { hasText: "Warfare" }).click({ button: "right" });
    const dialog = player.locator(".sots-roll-dialog");
    const dismiss = async () => {
      await dialog.locator("[data-action=close]").first().click();
      await expect(dialog).toHaveCount(0);
    };
    await attack();
    const on = (/** @type {string} */ key) => dialog.locator(`[name="on.${key}"] option:checked`);
    await expect(dialog.locator("[name=difficulty]")).toHaveValue("4");
    await expect(on("cover")).toHaveText("Full cover (+1)");
    await expect(on("range")).toHaveText("Horizon range (+2)");
    await expect(on("surprised")).toHaveText("Surprised (+3)");
    await expect(dialog.locator("[name=final]")).toHaveValue("10");
    // the short blade does not reach: only the cover counts, and the line says so
    await dialog.locator("[name=weapon]").selectOption({ label: "Letter opener" });
    await expect(dialog.locator("[name=final]")).toHaveValue("8");
    await expect(dialog.locator(".sots-roll-met")).toContainText("out of reach at Horizon range");
    await dialog.locator("[name=weapon]").selectOption({ label: "Bolt thrower" });
    await expect(dialog.locator("[name=final]")).toHaveValue("10");
    await player.screenshot({ path: "aia-tmp/shots/field/dialog.png" });
    await dialog.locator("[name=spend]").fill("12");
    await dialog.locator("button[data-action=ok]").click();
    // closed before the next attack opens its own
    await expect(dialog).toHaveCount(0);
    // 12 and a die, less 3, always reaches 7; the bolt goes through one of the foe's 2 Armor
    const card = player.locator("#sidebar .chat-message").last();
    await expect(card.locator(".is-hit")).toContainText("Threshold 7");
    await expect(card.locator(".sots-card-tags")).toContainText("Armor-piercing 1; Reload 2");
    await expect(card.locator("[data-sots-apply=health] + .sots-card-sum")).toContainText("Armor 1");
    await card.screenshot({ path: "aia-tmp/shots/field/card.png" });

    // the shot bolt thrower waits to be loaded: the next attack is with the blade, until it is
    await attack();
    await expect(dialog.locator("[name=weapon] option:checked")).toHaveText("Letter opener");
    await expect(dialog.locator("[name=weapon] option:disabled")).toHaveText("Bolt thrower (2 actions to reload)");
    await dismiss();
    const left = () => player.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Bolt thrower").getFlag("sots-extras", "unloaded"), ids.hero);
    await card.locator("[data-sots-reload]").click();
    await expect.poll(left).toBe(1);
    await card.locator("[data-sots-reload]").click();
    await expect.poll(() => player.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Bolt thrower").getFlag("sots-extras", "unloaded"), ids.hero)).toBeUndefined();
    await attack();
    await expect(dialog.locator("[name=weapon] option:checked")).toHaveText("Bolt thrower");
    await dismiss();

    // a ward of two points: over those near enough, so not the foe on the horizon
    await bar(player).locator(".is-card [data-action=weave]").click();
    const weave = player.locator(".sots-ward-dialog");
    const uuids = await gm.evaluate(([combat, a, b]) => {
      const uuid = (/** @type {string} */ id) => String(/** @type {any} */ (game).combats.get(combat).combatants.get(id).actor.uuid);
      return { a: uuid(a), b: uuid(b) };
    }, /** @type {const} */ ([ids.combat, ids.a, ids.b]));
    await weave.locator("[name=points]").selectOption("2");
    await expect(weave.locator(`[name=who][value="${uuids.b}"]`)).toBeDisabled();
    await expect(weave.locator(`[name=who][value="${uuids.a}"]`)).toBeChecked();
    await player.screenshot({ path: "aia-tmp/shots/field/weave.png" });
    await weave.locator("button[data-action=ok]").click();
    await expect(bar(player).locator(".is-card output", { hasText: "2" }).last()).toBeVisible();
    const wards = () => gm.evaluate((id) => Object.values(/** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "wards") ?? {}).map((/** @type {any} */ w) => w.left), ids.hero);
    await expect.poll(wards).toEqual([2]);
    // a blow of 7 at the hero's Armor 1: 6, or 3 with the ward
    const blow = async (/** @type {string} */ from, /** @type {string} */ at) => {
      await gm.evaluate(async ([id, to, scene]) => {
        const { rollDamage } = await import(new URL("/modules/sots-extras/scripts/sheet/damage-roll.mjs", location.href).href);
        const g = /** @type {any} */ (game);
        const token = g.scenes.get(scene).tokens.find((/** @type {any} */ x) => x.actorId === to);
        void rollDamage({ board: true, actor: g.actors.get(id), name: "A blow", ability: "warfare", fixed: 7, tracks: ["health"], targets: [{ uuid: token.uuid, name: token.name }] });
      }, /** @type {const} */ ([from, at, ids.scene]));
      // the fixed damage is offered to change, and left as it is
      const asked = gm.locator(".sots-roll-dialog");
      await expect(asked.locator("[name=fixed]")).toHaveValue("7");
      await asked.locator("button[data-action=ok]").click();
      await expect(asked).toHaveCount(0);
    };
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
    await expect.poll(health).toBe(before - 3);
    // the GM takes it back, and the use with it
    await gm.locator("#sidebar .chat-message").last().locator("[data-sots-undo]").click();
    await expect.poll(wards).toEqual([2]);
    await expect.poll(health).toBe(before);

    // the foe's special holds for the round: its Threshold two higher, the blow's 5 past its Armor halved
    await bar(gm).locator(".is-card [data-action=special]", { hasText: "Stone skin" }).click();
    await expect.poll(() => player.evaluate((uuid) => /** @type {any} */ (globalThis).fromUuidSync(uuid).actor.flags["sots-extras"]?.now?.hitThreshold ?? 0, ids.tokens.foe)).toBe(2);
    await attack();
    await expect(dialog.locator("[name=difficulty]")).toHaveValue("6");
    await dismiss();
    await blow(ids.hero, ids.foe);
    await expect(gm.locator("#sidebar .chat-message").last().locator("[data-sots-apply=health]")).toHaveText("Apply 2 to Health");
  } finally {
    await strikeFight(gm, player, got);
  }
});
