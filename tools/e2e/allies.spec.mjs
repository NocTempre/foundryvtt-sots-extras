/**
 * Someone who is not a hero but whose token is Friendly: they stand with the
 * heroes on the fight screen of both seats, count as an ally for teamwork and
 * never as one more foe to strike, and give no Refresh tokens when they fall.
 * Turned Hostile, they are a foe again. All it made is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";

const NAME = "sots-extras allies check";
const tracks = { resources: { health: { min: -12, value: 5, max: 5 }, morale: { min: -12, value: 5, max: 5 } } };
const flags = { "sots-extras": { foe: { refresh: 3 } } };

test("a Friendly token fights on the heroes' side", async ({ gm, player }) => {
  fs.mkdirSync("aia-tmp/shots/allies", { recursive: true });
  const pools = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "partyPools"));
  const ids = await stageFight(gm, player, NAME, [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Warfare: 8 } },
    { key: "ally", name: "Ally", type: "npc", system: tracks, flags },
    { key: "foe", name: "Foe", type: "npc", system: tracks, flags },
    { key: "other", name: "Other foe", type: "npc", system: tracks, flags },
  ]);
  const turn = (/** @type {import("@playwright/test").Page} */ page, /** @type {string} */ key) => page.locator(`#sots-extras-carousel [data-combatant-id="${ids.turns[key]}"]`);
  const side = (/** @type {number} */ n) => (/** @type {any} */ (gm)).locator("#sots-extras-carousel .sots-carousel-side").nth(n);
  const disposition = (/** @type {string} */ key, /** @type {"FRIENDLY"|"HOSTILE"} */ to) => gm.evaluate(([uuid, name]) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).update({ disposition: /** @type {any} */ (CONST.TOKEN_DISPOSITIONS)[name] }), /** @type {const} */ ([ids.tokens[key], to]));
  const said = () => gm.evaluate(async ([hero, ally, foe]) => {
    const { alliesOf, alsoNear } = await import(new URL("/modules/sots-extras/scripts/rules/teamwork.mjs", location.href).href);
    const g = /** @type {any} */ (game);
    const F = /** @type {any} */ (foundry).utils;
    const names = (/** @type {any[]} */ list) => list.map((x) => x.name).sort((x, y) => (x < y ? -1 : Number(x > y)));
    const shot = { ability: "warfare", reach: [] };
    return { helps: names(alliesOf(g.actors.get(hero))), helpsAlly: names(alliesOf(F.fromUuidSync(ally).actor)), swept: names(alsoNear(g.actors.get(hero), "health", shot, { actor: F.fromUuidSync(foe).actor, threshold: 99 }, [foe])), foeSweeps: names(alsoNear(F.fromUuidSync(foe).actor, "health", shot, { actor: g.actors.get(hero), threshold: 99 }, [])) };
  }, /** @type {const} */ ([ids.actors.hero, ids.tokens.ally, ids.tokens.foe]));
  const tokens = () => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "partyPools")[0].value);
  const falls = (/** @type {string} */ key) => gm.evaluate(([combat, id]) => /** @type {any} */ (game).combats.get(combat).combatants.get(id).update({ defeated: true }), /** @type {const} */ ([ids.combat, ids.turns[key]]));
  try {
    await gm.evaluate(async () => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "rules", { teamDice: 1 });
      await g.settings.set("sots-extras", "partyPools", [{ id: "party", name: "", value: 0, max: 0 }]);
    });
    for (const key of ["ally", "foe", "other"]) await disposition(key, "HOSTILE");
    await expect(side(1).locator("[data-combatant-id]")).toHaveCount(3);
    await disposition("ally", "FRIENDLY");
    // the fight screen draws itself again: no click, no reload
    for (const page of [gm, player]) await expect(turn(page, "ally")).not.toHaveClass(/is-foe/u);
    await expect(side(0).locator(`[data-combatant-id="${ids.turns.ally}"]`)).toHaveCount(1);
    await expect(side(1).locator("[data-combatant-id]")).toHaveCount(2);
    for (const page of [gm, player]) await expect(turn(page, "foe")).toHaveClass(/is-foe/u);
    await gm.screenshot({ path: "aia-tmp/shots/allies/gm.png" });
    await player.screenshot({ path: "aia-tmp/shots/allies/player.png" });
    expect(await said()).toEqual({ helps: ["Ally"], helpsAlly: ["Hero"], swept: ["Other foe"], foeSweeps: ["Ally", "Hero"] });
    await falls("ally");
    await falls("foe");
    await expect.poll(tokens).toBe(3);
    await disposition("other", "FRIENDLY");
    await disposition("other", "HOSTILE");
    await expect(turn(gm, "other")).toHaveClass(/is-foe/u);
  } finally {
    await strikeFight(gm, player, ids);
    await gm.evaluate((was) => /** @type {any} */ (game).settings.set("sots-extras", "partyPools", was), pools);
  }
});
