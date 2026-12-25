/**
 * What the antagonist found in the adventures of Brought to Light that no
 * import is needed to show: a chase set up from one token that stands for
 * three. Made-up people and values; all it made is deleted.
 */
import { expect, test } from "./fixtures.mjs";
import { asParty } from "./made.mjs";

const RULES = { chaseTest: 4, chaseAction: 2 };

test("a token that stands for three is three in a chase, each with a token of their own", { tag: "@antagonist.adv-btl.3" }, async ({ gm }) => {
  const made = await gm.evaluate(async (rules) => {
    const F = /** @type {any} */ (foundry);
    const g = /** @type {any} */ (game);
    const was = { rules: g.settings.get("sots-extras", "rules"), scene: g.scenes.active?.id ?? null };
    await g.settings.set("sots-extras", "rules", rules);
    const hero = await F.documents.Actor.create({ name: "Ada", type: "pc" });
    const guard = await F.documents.Actor.create({ name: "Lamplighter", type: "npc", system: { resources: { health: { min: -5, value: 6, max: 6 } } } });
    const scene = await F.documents.Scene.create({ name: "sots-extras chase of three", width: 1200, height: 800, tokenVision: false });
    const [token] = await scene.createEmbeddedDocuments("Token", [{ actorId: guard.id, actorLink: true, name: "Lamplighter", x: 100, y: 100, disposition: -1, flags: { "sots-extras": { many: { n: 3 } } } }]);
    const fight = await /** @type {any} */ (CONFIG).Combat.documentClass.create({ scene: scene.id });
    await fight.createEmbeddedDocuments("Combatant", [{ actorId: guard.id, tokenId: token.id, sceneId: scene.id }]);
    await scene.activate();
    return { was, scene: scene.id, fight: fight.id, token: token.id, actors: [hero.id, guard.id] };
  }, RULES);
  const party = await asParty(gm, [made.actors[0]]);
  try {
    await gm.waitForFunction((id) => /** @type {any} */ (globalThis).canvas.ready && /** @type {any} */ (globalThis).canvas.scene?.id === id, made.scene);
    await gm.evaluate(async (id) => {
      const { openPursuit } = await import(new URL("/modules/sots-extras/scripts/rules/chase-app.mjs", location.href).href);
      // the ones selected run
      /** @type {any} */ (globalThis).canvas.tokens.get(id).control();
      await openPursuit("chase");
    }, made.token);
    const chase = gm.locator("#sots-extras-chase");
    const guards = chase.locator(".sots-pursuit-name", { hasText: "Lamplighter" });
    await expect(guards).toHaveText(["Lamplighter 1", "Lamplighter 2", "Lamplighter 3"]);
    await chase.locator("[data-action=begin]").click();
    const now = () => gm.evaluate((got) => {
      const g = /** @type {any} */ (game);
      const { rows = [] } = g.settings.get("sots-extras", "contest");
      const tokens = g.scenes.get(got.scene).tokens.contents;
      return { rows: rows.length, own: new Set(rows.map((/** @type {any} */ r) => r.uuid)).size, tokens: tokens.map((/** @type {any} */ x) => x.name).sort(), left: tokens.map((/** @type {any} */ x) => x.getFlag("sots-extras", "many")?.n ?? 0), fight: g.combats.get(got.fight).combatants.size };
    }, made);
    // the fight saved with them has all three as well, and none brings more
    await expect.poll(now).toEqual({ rows: 4, own: 4, tokens: ["Lamplighter 1", "Lamplighter 2", "Lamplighter 3"], left: [0, 0, 0], fight: 3 });

    // a blow to one is not one to the others
    const health = await gm.evaluate(async (got) => {
      const tokens = /** @type {any} */ (game).scenes.get(got.scene).tokens.contents;
      await tokens[0].actor.update({ "system.resources.health.value": 2 });
      return tokens.map((/** @type {any} */ x) => x.actor.system.resources.health.value);
    }, made);
    expect(health).toEqual([2, 6, 6]);
  } finally {
    await party();
    await gm.evaluate(async (got) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "contest", {});
      await g.settings.set("sots-extras", "rules", got.was.rules);
      await /** @type {any} */ (foundry).applications.instances.get("sots-extras-chase")?.close();
      for (const c of g.combats.filter((/** @type {any} */ x) => x.scene?.id === got.scene)) await c.delete();
      if (got.was.scene) await g.scenes.get(got.was.scene)?.activate();
      else await g.scenes.active?.update({ active: false });
      await g.scenes.get(got.scene)?.delete();
      for (const id of got.actors) await g.actors.get(id)?.delete();
      const { messages } = g;
      for (const m of messages.filter((/** @type {any} */ x) => x.content.includes("Lamplighter"))) await m.delete();
    }, made);
  }
});
