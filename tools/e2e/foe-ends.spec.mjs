/**
 * What ends a foe besides its Health and Morale, typed by hand on its card to
 * what an import writes: players read of it once it is found, a hit that does
 * enough lets the GM break it, and the foe is then out of the fight. And a
 * hero who knows a foe meets lower Thresholds on it, and nobody else does.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";

const SHOTS = "aia-tmp/shots/foe-ends";
const WHAT = "made-up tether";
const HIT = 9;
const resources = { health: { min: 0, value: 40, max: 40 }, morale: { min: 0, value: 40, max: 40 } };
const stats = { hitThreshold: 5, armor: 0, moraleThreshold: 5, grit: 0, alertness: 0, stealth: 0 };

test("a foe has a thing that ends it, and is easier for a hero who knows it", { tag: ["@pbos.11.14", "@pbos.84.23", "@pbos.158.10"] }, async ({ gm, player, steps }) => {
  test.setTimeout(180_000);
  fs.mkdirSync(SHOTS, { recursive: true });
  const got = await stageFight(gm, player, "sots-extras foe ends", [
    { key: "hero", name: "Made-up hero", type: "pc", own: true, abilities: { Warfare: 6, Health: 12, Morale: 8 } },
    { key: "foe", name: "Made-up puppet", type: "npc", system: { stats, resources }, flags: { "sots-extras": { foe: { locked: false } } } },
    { key: "other", name: "Made-up guard", type: "npc", system: { stats, resources } },
  ]);
  try {
    const ends = () => gm.evaluate((u) => /** @type {any} */ (globalThis).fromUuidSync(u).actor.getFlag("sots-extras", "foe").ends, got.tokens.foe);
    const out = () => gm.evaluate(([combat, turn]) => Boolean(/** @type {any} */ (game).combats.get(combat).combatants.get(turn).isDefeated), /** @type {const} */ ([got.combat, got.turns.foe]));
    await gm.evaluate((u) => /** @type {any} */ (globalThis).fromUuidSync(u).actor.sheet.render({ force: true }), got.tokens.foe);
    const sheet = gm.locator(".sots-foe-card").filter({ has: gm.locator("[name='flags.sots-extras.foe.ends.name']") });
    const field = (/** @type {string} */ name) => sheet.locator(`[name="flags.sots-extras.foe.ends.${name}"]`);
    await field("name").fill(WHAT);
    await field("name").press("Tab");
    await field("hit").fill(String(HIT));
    await field("hit").press("Tab");
    await field("maneuver").check();
    // what an import of the same writes
    await expect.poll(ends).toEqual({ name: WHAT, hit: HIT, maneuver: true });
    await sheet.screenshot({ path: `${SHOTS}/edit.png` });
    await gm.evaluate((u) => /** @type {any} */ (globalThis).fromUuidSync(u).actor.update({ "flags.sots-extras.foe.locked": true }), got.tokens.foe);
    const row = gm.locator(".application .sots-foe-ends").first();
    await expect(row).toContainText(WHAT);

    const strike = (/** @type {string} */ uuid, /** @type {number} */ total) => player.evaluate(async ([target, n, hero]) => {
      const F = /** @type {any} */ (foundry);
      const roll = await new F.dice.Roll("4").evaluate();
      const card = { kind: "attack", ability: "warfare", tracks: ["health"], rating: 0, targets: [{ uuid: target, name: "it" }], damage: { formula: String(n), total: n } };
      return (await roll.toMessage({ speaker: F.documents.ChatMessage.getSpeaker({ actor: /** @type {any} */ (game).actors.get(hero) }), flavor: "Blow", flags: { "sots-extras": { card } } })).id;
    }, /** @type {const} */ ([uuid, total, got.actors.hero]));
    const cardOf = (/** @type {string} */ id) => gm.locator(`#sidebar #chat .chat-message[data-message-id="${id}"]`);

    await strike(got.tokens.foe, HIT);
    await expect(gm.locator("[data-sots-ends]"), "not before it is found").toHaveCount(0);
    await row.locator("[data-ends=found]").click();
    await expect.poll(async () => (await ends()).found).toBe(true);
    await expect(cardOf(await strike(got.tokens.foe, HIT - 1)).locator("[data-sots-ends]")).toHaveCount(0);

    steps.step("a hero who knows the foe meets lower Thresholds on it alone", async () => {
      const met = async (/** @type {string} */ id) => {
        await expect(cardOf(id)).toHaveCount(1);
        return gm.evaluate((m) => /** @type {any} */ (game).messages.get(m).getFlag("sots-extras", "card").thresholds[0].health, id);
      };
      expect(await met(await strike(got.tokens.foe, 1))).toBe(5);
      // the sheet's own + and its Custom row
      await gm.evaluate(async (hero) => {
        const { addEffect } = await import(new URL("/modules/sots-extras/scripts/rules/effect-form.mjs", location.href).href);
        void addEffect(/** @type {any} */ (game).actors.get(hero), "custom");
      }, got.actors.hero);
      const form = gm.locator(".sots-roll-dialog");
      await form.locator("[name=label]").fill("Made-up vision");
      await form.locator("[name=stat]").selectOption("opensFoe");
      await form.locator("[name=foe]").selectOption({ label: "Made-up puppet" });
      await form.locator("[name=n]").fill("2");
      await form.locator("[name=lasts]").selectOption("adventure");
      await form.screenshot({ path: `${SHOTS}/vision.png` });
      await form.locator("button[data-action=ok]").click();
      await expect.poll(() => player.evaluate((hero) => /** @type {any} */ (game).actors.get(hero).effects.size, got.actors.hero)).toBe(1);
      const easy = await strike(got.tokens.foe, 1);
      expect([await met(easy), await met(await strike(got.tokens.other, 1))]).toEqual([3, 5]);
      await expect(cardOf(easy)).toContainText("knows this foe -2");
    });

    steps.step("one hit big enough is the end of it, and an Undo makes it whole", async () => {
      const big = cardOf(await strike(got.tokens.foe, HIT));
      await expect(big.locator("[data-sots-ends]")).toContainText(WHAT);
      await big.screenshot({ path: `${SHOTS}/card.png` });
      await big.locator("[data-sots-ends]").click();
      await expect.poll(ends).toEqual({ name: WHAT, hit: HIT, maneuver: true, found: true, broken: true });
      await expect.poll(out).toBe(true);
      await expect(big.locator("[data-sots-ends]")).toHaveCount(0);
      // taken back, it is whole again, and the hit can still break it
      await gm.locator("#sidebar #chat .chat-message", { hasText: "that is the end of" }).last().getByRole("button", { name: "Undo" }).click();
      await expect.poll(async () => Boolean((await ends()).broken)).toBe(false);
      await expect.poll(out).toBe(false);
      await expect(big.locator("[data-sots-ends]")).toHaveCount(1);
      await big.locator("[data-sots-ends]").click();
      await expect.poll(out).toBe(true);
      await gm.screenshot({ path: `${SHOTS}/gm.png` });
    });
    await steps.play();
  } finally {
    await gm.evaluate((u) => /** @type {any} */ (globalThis).fromUuidSync(u)?.actor?.sheet.close(), got.tokens.foe);
    await strikeFight(gm, player, got);
  }
});
