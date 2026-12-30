/**
 * Undoing a hit puts Health back to where it stood before the hit, whatever
 * came since: healed meanwhile, two hits undone newest first. A card from
 * before the card kept where it stood has no Undo. The turn card's minus moves the hero's
 * own sheet. Made-up numbers; what it made is deleted after.
 */
import { expect, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";

/** @typedef {import("@playwright/test").Page} Page */

test("a hit undone leaves Health as it was before it", async ({ gm, player }) => {
  test.setTimeout(180_000);
  const got = await stageFight(gm, player, "sots-extras track undo", [
    { key: "hero", name: "Made-up hero", type: "pc", own: true, abilities: { Health: 10, Morale: 8 }, system: { stats: { hitThreshold: 3 } } },
    { key: "foe", name: "Made-up guard", type: "npc", system: { stats: { hitThreshold: 3, armor: 0 }, resources: { health: { min: -12, value: 10, max: 10 } } } },
  ]);
  const { hero } = got.actors;
  try {
    const health = () => gm.evaluate(([h, f]) => {
      const { current } = /** @type {any} */ (globalThis).sotsTracks;
      return [current(/** @type {any} */ (game).actors.get(h), "health").value, current(/** @type {any} */ (foundry).utils.fromUuidSync(f).actor, "health").value];
    }, /** @type {const} */ ([hero, got.tokens.foe]));
    await gm.evaluate(async () => {
      /** @type {any} */ (globalThis).sotsTracks = await import(new URL("/modules/sots-extras/scripts/sheet/tracks.mjs", location.href).href);
    });
    /** Posts a damage card of a set number and returns it on the GM's seat. */
    const strike = async (/** @type {string} */ uuid, /** @type {number} */ n) => {
      const id = await gm.evaluate(async ([target, total]) => {
        const roll = await new /** @type {any} */ (foundry).dice.Roll(String(total)).evaluate();
        const card = { kind: "damage", ability: "", tracks: ["health"], targets: [{ uuid: target, name: "Made-up" }] };
        return (await roll.toMessage({ flavor: "Made-up blow", flags: { "sots-extras": { card } } })).id;
      }, /** @type {const} */ ([uuid, n]));
      return gm.locator(`#sidebar #chat .chat-message[data-message-id="${id}"]`);
    };
    const apply = (/** @type {import("@playwright/test").Locator} */ card) => card.locator("[data-sots-apply=health]").click();
    const undo = (/** @type {import("@playwright/test").Locator} */ card) => card.locator("[data-sots-undo=health]").click();
    const heal = (/** @type {number} */ n) => gm.evaluate(([id, by]) => /** @type {any} */ (globalThis).sotsTracks.heal(/** @type {any} */ (game).actors.get(id), "health", by), /** @type {const} */ ([hero, n]));

    // hit, healed, the hit undone: at the rating, not over it
    const one = await strike(got.tokens.hero, 4);
    await apply(one);
    await expect.poll(health).toEqual([6, 10]);
    await heal(4);
    await expect.poll(health).toEqual([10, 10]);
    await undo(one);
    await expect(one.locator("[data-sots-apply=health]")).toBeVisible();
    expect(await health()).toEqual([10, 10]);

    // two hits, undone newest first
    const [first, second] = [await strike(got.tokens.hero, 3), await strike(got.tokens.hero, 2)];
    await apply(first);
    await expect.poll(health).toEqual([7, 10]);
    await apply(second);
    await expect.poll(health).toEqual([5, 10]);
    await undo(second);
    await expect.poll(health).toEqual([7, 10]);
    await undo(first);
    await expect.poll(health).toEqual([10, 10]);

    // a foe's as well; a card of an earlier version, which kept no values, writes nothing wrong: it has no Undo
    const theirs = await strike(got.tokens.foe, 6);
    await apply(theirs);
    await expect.poll(health).toEqual([10, 4]);
    await undo(theirs);
    await expect.poll(health).toEqual([10, 10]);
    const old = await strike(got.tokens.foe, 6);
    await apply(old);
    await expect.poll(health).toEqual([10, 4]);
    await gm.evaluate(async (id) => {
      const m = /** @type {any} */ (game).messages.get(id);
      const { undo: kept } = m.getFlag("sots-extras", "card");
      const [key] = Object.keys(kept);
      await m.update({ [`flags.sots-extras.card.undo.${key}.changes`]: new (/** @type {any} */ (foundry).data.operators.ForcedDeletion)() });
    }, await old.getAttribute("data-message-id"));
    await expect(old.locator("[data-sots-undo=health]")).toHaveCount(0);
    expect(await health()).toEqual([10, 4]);

    // the turn card and the hero's own ability are one number
    await player.locator("#sots-extras-carousel [data-action=pip][data-track=health][data-step='-1']").first().click();
    await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Health").system.pool, hero)).toBe(9);
  } finally {
    await strikeFight(gm, player, got);
  }
});
