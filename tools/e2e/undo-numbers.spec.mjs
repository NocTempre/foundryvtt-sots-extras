/**
 * A foe that shares its sheet gets numbers of its own in a fight, by a track
 * given per Hero or by coming as two, takes cover, and the GM undoes the
 * numbers: it is on its sheet again as it stood, with the cover it had before,
 * and the fight's end leaves nothing in the console. The buttons are the GM's
 * own. Invented names and numbers; all it made is deleted.
 */
import { stageFight, strikeFight } from "./fight-stage.mjs";
import { expect, test } from "./fixtures.mjs";
import { sidebar } from "./play.mjs";

const NAME = "sots-extras numbers undone";

for (const [how, n] of /** @type {const} */ ([["a track per Hero", 1], ["coming as two", 2]])) {
  test(`a foe's numbers undone, then the fight ended: ${how}`, async ({ gm, player }) => {
    test.setTimeout(180_000);
    const ids = await stageFight(gm, player, NAME, [
      { key: "hero", name: "Hero", type: "pc", own: true },
      { key: "other", name: "Other", type: "npc" },
    ]);
    try {
      const { foe, uuid, turn } = await gm.evaluate(async ([name, many, scene, combat]) => {
        const g = /** @type {any} */ (game);
        const { setCover } = await import(new URL("/modules/sots-extras/scripts/rules/field.mjs", location.href).href);
        await g.settings.set("sots-extras", "rules", { coverMost: 3, coverExposed: 1 });
        const track = { min: 0, value: 7, max: 7 };
        const actor = await /** @type {any} */ (foundry).documents.Actor.create({ name: `${name} late`, type: "npc", system: { resources: { health: track, morale: track } }, flags: { "sots-extras": { foe: { perHero: { health: many === 1 } } } } });
        // in cover before it has numbers of its own
        await setCover(actor, "health", 1);
        const [token] = await g.scenes.get(scene).createEmbeddedDocuments("Token", [{ actorId: actor.id, actorLink: true, name: "Late", x: 600, y: 400, flags: { "sots-extras": { many: { n: many } } } }]);
        const [c] = await g.combats.get(combat).createEmbeddedDocuments("Combatant", [{ actorId: actor.id, tokenId: token.id, sceneId: scene }]);
        return { foe: actor.id, uuid: token.uuid, turn: c.id };
      }, /** @type {const} */ ([NAME, n, ids.scene, ids.combat]));
      ids.actors.late = foe;
      const stands = () => gm.evaluate(([id, at]) => {
        const token = /** @type {any} */ (foundry).utils.fromUuidSync(at);
        const says = (/** @type {any} */ a) => [a.system.resources.health.value, a.system.resources.health.max, a.flags["sots-extras"]?.now?.cover?.health ?? 0];
        return { linked: token.actorLink, sheet: says(/** @type {any} */ (game).actors.get(id)), token: says(token.actor) };
      }, [foe, uuid]);

      if (n === 1) {
        const offer = gm.locator(".sots-roll-dialog", { hasText: "In this fight" });
        await offer.locator("input[type=number]").fill("14");
        await offer.locator("button[data-action=ok]").click();
      }
      const most = n === 1 ? 14 : 7;
      await expect.poll(stands).toEqual({ linked: false, sheet: [7, 7, 1], token: [most, most, 1] });

      // everyone who came stands in the row, and the hero is still up: whoever is up changing closes a card
      await expect(gm.locator("#sots-extras-carousel .sots-carousel-turn")).toHaveCount(2 + n);
      if (n === 2) for (const nth of ["1", "2"]) await expect(gm.locator("#sots-extras-carousel .sots-carousel-turn", { hasText: new RegExp(`Late\\s*${nth}`, "u") })).toBeVisible();
      await expect(gm.locator(`#sots-extras-carousel .is-card[data-combatant-id="${ids.turns.hero}"]`)).toBeVisible();

      // the GM opens the foe's card by its picture, as the middle of a small portrait may be a button of its own, and picks its cover there
      await gm.locator(`#sots-extras-carousel .sots-carousel-turn[data-combatant-id="${turn}"] .sots-carousel-face`).click();
      await gm.locator(`#sots-extras-carousel .is-card[data-combatant-id="${turn}"] [data-field=cover][data-track=health]`).selectOption("3");
      await expect.poll(stands).toEqual({ linked: false, sheet: [7, 7, 1], token: [most, most, 3] });

      const line = await gm.evaluate(() => /** @type {any} */ (game).messages.contents.findLast((/** @type {any} */ m) => m.getFlag("sots-extras", "undo")?.changes.some((/** @type {any} */ c) => c.path === "actorLink"))?.id);
      await sidebar(gm, "chat");
      await gm.locator(`#sidebar .chat-message[data-message-id="${line}"]`).getByRole("button", { name: "Undo" }).click();
      await expect.poll(stands).toEqual({ linked: true, sheet: [7, 7, 1], token: [7, 7, 1] });
      await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).messages.get(id).getFlag("sots-extras", "undo").done, line)).toBe(true);
      expect(await gm.evaluate((id) => /** @type {any} */ (game).messages.get(id).getFlag("sots-extras", "undo").left, line)).toEqual([]);
      // no seat waits for the end of anything on the actor the token had to itself, a copy of the sheet's cover included
      for (const page of [gm, player]) {
        await expect.poll(() => page.evaluate((id) => [.../** @type {any} */ (foundry).documents.ActiveEffect.registry].filter((e) => e.parent?.id === id && e.parent !== /** @type {any} */ (game).actors.get(id)).map((e) => e.name), foe)).toEqual([]);
      }

      await sidebar(gm, "combat");
      await gm.locator('#sidebar #combat button[title="End Combat"]').click();
      await gm.locator("dialog.application button[data-action=yes]").click();
      await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).combats.has(id), ids.combat)).toBe(false);
      // the cover from before was for the fight too, and goes with it
      await expect.poll(stands).toEqual({ linked: true, sheet: [7, 7, 0], token: [7, 7, 0] });
      // Foundry writes to what waits for a fight's end a moment later; what breaks then fails the test by the console
      await gm.waitForTimeout(1500);
    } finally {
      await strikeFight(gm, player, ids);
    }
  });
}
