/**
 * A player applies their damage to a foe they do not own: the button asks,
 * the GM's client makes the write, and the card records it once. What the
 * spec made is deleted after.
 */
import { expect, test } from "./fixtures.mjs";

const FOE = "sots-extras relay foe";
const SCENE = "sots-extras relay scene";

test("a player's damage reaches a foe through the GM", async ({ gm, player }) => {
  const ids = await gm.evaluate(async ([foe, scene]) => {
    const g = /** @type {any} */ (game);
    const F = /** @type {any} */ (foundry);
    for (const a of g.actors.filter((/** @type {any} */ x) => x.name === foe)) await a.delete();
    for (const s of g.scenes.filter((/** @type {any} */ x) => x.name === scene)) await s.delete();
    const npc = await F.documents.Actor.create({ name: foe, type: "npc", system: { stats: { armor: 0 }, resources: { health: { min: -12, value: 10, max: 10 } } } });
    const s = await F.documents.Scene.create({ name: scene, width: 1000, height: 800, tokenVision: false });
    const [token] = await s.createEmbeddedDocuments("Token", [{ actorId: npc.id, name: foe, x: 300, y: 100 }]);
    return { token: token.uuid, scene: s.id };
  }, /** @type {const} */ ([FOE, SCENE]));
  try {
    // the player's own damage card, naming the foe
    await player.evaluate(async ({ token, foe }) => {
      const roll = await new foundry.dice.Roll("3").evaluate();
      await roll.toMessage(/** @type {any} */ ({ flavor: "Damage", flags: { "sots-extras": { card: { kind: "damage", ability: "warfare", targets: [{ uuid: token, name: foe }] } } } }));
      const ui = /** @type {any} */ (globalThis).ui;
      ui.sidebar.expand?.();
      ui.sidebar.changeTab("chat", "primary");
    }, { token: ids.token, foe: FOE });
    const card = player.locator("#sidebar .chat-message").last();
    const button = card.locator("[data-sots-apply=health]");
    await expect(button).toBeEnabled();
    await button.click();
    await expect.poll(() => gm.evaluate((uuid) => /** @type {any} */ (foundry.utils.fromUuidSync(uuid)).actor.system.resources.health.value, ids.token)).toBe(7);
    await expect(card.locator(".sots-card-done")).toHaveText("3 applied to Health");
  } finally {
    // a scene deleted while a seat still draws it breaks Foundry's canvas
    await Promise.all([gm, player].map((page) => page.waitForFunction(() => !(/** @type {any} */ (globalThis).canvas?.loading))));
    await gm.evaluate(async ([foe, sceneId]) => {
      const g = /** @type {any} */ (game);
      await g.scenes.get(sceneId)?.delete();
      for (const a of g.actors.filter((/** @type {any} */ x) => x.name === foe)) await a.delete();
      // a card deleted while another seat still slides it in breaks core's notification
      await new Promise((r) => {
        setTimeout(r, 600);
      });
      for (const m of g.messages.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "card")?.targets?.some((/** @type {any} */ t) => t.name === foe))) await m.delete();
    }, /** @type {const} */ ([FOE, ids.scene]));
  }
});
