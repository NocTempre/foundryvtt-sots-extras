/**
 * A foe whose Armor turns back what it takes off a hit: the attack's card has
 * a line for the attacker, whose own player applies it, and the GM can undo
 * it. A foe without that has no such line. What it made is deleted after.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";

const SHOTS = "aia-tmp/shots/turned-back";

test("what a foe's Armor takes off a hit goes back on the attacker", { tag: ["@btl.87.4"] }, async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const resources = { health: { min: 0, value: 9, max: 9 }, morale: { min: 0, value: 9, max: 9 } };
  const got = await stageFight(gm, player, "sots-extras turned back", [
    { key: "hero", name: "Made-up hero", type: "pc", own: true, abilities: { Warfare: 6, Health: 12, Morale: 8 } },
    { key: "foe", name: "Made-up warden", type: "npc", system: { stats: { hitThreshold: 3, armor: 10, moraleThreshold: 3, grit: 0, alertness: 0, stealth: 0 }, resources },
      items: [{ name: "Made-up ward", type: "sots-extras.ability", system: { kind: "special", does: [{ stat: "turnsArmor", lasts: "always" }] } }] },
    { key: "other", name: "Made-up guard", type: "npc", system: { stats: { hitThreshold: 3, armor: 1, moraleThreshold: 3, grit: 0, alertness: 0, stealth: 0 }, resources } },
  ]);
  try {
    const strike = (/** @type {string} */ uuid, /** @type {string} */ name) => player.evaluate(async ([target, called, hero]) => {
      const F = /** @type {any} */ (foundry);
      const roll = await new F.dice.Roll("4").evaluate();
      const card = { kind: "attack", ability: "warfare", tracks: ["health"], rating: 0, targets: [{ uuid: target, name: called }], damage: { formula: "12", total: 12 } };
      return (await roll.toMessage({ speaker: F.documents.ChatMessage.getSpeaker({ actor: /** @type {any} */ (game).actors.get(hero) }), flavor: `Blow at ${called}`, flags: { "sots-extras": { card } } })).id;
    }, /** @type {const} */ ([uuid, name, got.actors.hero]));
    const cardOf = (/** @type {import("@playwright/test").Page} */ page, /** @type {string} */ id) => page.locator(`#sidebar #chat .chat-message[data-message-id="${id}"]`);
    const health = () => gm.evaluate(([hero, foe]) => ({ hero: /** @type {any} */ (game).actors.get(hero).items.find((/** @type {any} */ i) => i.name === "Health").system.pool, foe: /** @type {any} */ (globalThis).fromUuidSync(foe).actor.system.resources.health.value }), /** @type {const} */ ([got.actors.hero, got.tokens.foe]));

    const id = await strike(got.tokens.foe, "Made-up warden");
    const mine = cardOf(player, id);
    const theirs = cardOf(gm, id);
    await expect(mine.locator(".sots-card-turned")).toContainText("Turned back on");
    await expect(mine.locator(".sots-card-turned")).toContainText("10 Health");
    await theirs.locator("[data-sots-apply=health]").click();
    await expect.poll(health).toEqual({ hero: 12, foe: 7 });
    await mine.scrollIntoViewIfNeeded();
    await gm.screenshot({ path: `${SHOTS}/gm-offered.png` });
    await theirs.screenshot({ path: `${SHOTS}/card-offered.png` });
    await mine.locator("[data-sots-turned=apply]").click();
    await expect.poll(health).toEqual({ hero: 2, foe: 7 });
    await expect(mine.locator("[data-sots-turned]"), "an Undo is the GM's alone").toHaveCount(0);
    await expect(theirs.locator("[data-sots-turned=undo]")).toBeVisible();
    await theirs.screenshot({ path: `${SHOTS}/card-applied.png` });
    await theirs.locator("[data-sots-turned=undo]").click();
    await expect.poll(health).toEqual({ hero: 12, foe: 7 });
    await expect(mine.locator("[data-sots-turned=apply]")).toBeEnabled();

    const plain = cardOf(player, await strike(got.tokens.other, "Made-up guard"));
    await expect(plain.locator("[data-sots-apply=health]")).toBeVisible();
    await expect(plain.locator(".sots-card-turned")).toHaveCount(0);
  } finally {
    await strikeFight(gm, player, got);
  }
});
