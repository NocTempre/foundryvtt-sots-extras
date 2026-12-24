/**
 * What each kind of attack reaches and what one past its range costs, and what
 * cover does to the one behind it: a point-blank shot, words, sorcery and
 * things thrown; a shield up and down, standing in the open, and stopped ears.
 * Invented names and numbers; all it made is deleted.
 */
import { aimAt, stageFight, strikeFight } from "./fight-stage.mjs";
import { bring, expect, test } from "./fixtures.mjs";

const RULES = {
  rangeRaise: 3, handRange: 2, swayRange: 2, sorceryRange: 3, coverExposed: 1, coverMost: 3, spendDice: 1,
  tables: { ranges: ["Nose", "Room", "Street", "Field", "Horizon"].map((name) => ({ name, distance: null })) },
};
const NAMES = ["Nose", "Room", "Street", "Field", "Horizon"];
const weapon = (/** @type {string} */ name, /** @type {number[]} */ ranges, /** @type {string[]} */ tags = []) => ({ name, type: "sots-extras.ability", system: { kind: "attack", ability: "warfare", tracks: ["health"], damage: { modifier: 0, fixed: 0 }, ranges, tags } });

test("each attack has its range and its cost past it, and cover helps and hinders alike", { tag: ["@core.27.2", "@core.63.21", "@core.63.26", "@core.63.27", "@core.64.1", "@core.74.13", "@core.74.16", "@core.74.18", "@core.74.21"] }, async ({ gm, player }) => {
  const ids = await stageFight(gm, player, "sots-extras range check", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { "Warfare": 12, "Sway": 12, "Sorcery": 12, "Corruption": 2, "Forgotten Lore": 3 }, items: [weapon("Bolt thrower", [4]), weapon("Barrel", [2], ["Thrown 2"]), weapon("Bottle", [3], ["Thrown 3"])] },
    { key: "foe", name: "Foe", type: "npc", system: { stats: { hitThreshold: 4, moraleThreshold: 5 }, resources: { health: { min: -12, value: 40, max: 40 }, morale: { value: 40, max: 40 } } } },
  ]);
  try {
    await gm.evaluate(async ([rules, id]) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "rules", rules);
      await g.actors.get(id).update({ "flags.sots-extras.sheet.spheres": [{ id: "ash", name: "Ash", health: true }] });
    }, /** @type {const} */ ([RULES, ids.actors.hero]));
    await expect.poll(() => player.evaluate((id) => /** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "sheet")?.spheres?.length, ids.actors.hero)).toBe(1);
    await aimAt(player, ids.tokens.foe);
    const dialog = player.locator(".sots-roll-dialog").last();
    const stand = async (/** @type {number} */ n) => {
      await gm.evaluate(async ([a, b, at]) => {
        const { setRange } = await import(new URL("/modules/sots-extras/scripts/rules/field.mjs", location.href).href);
        await setRange({ a, b, n: at });
      }, /** @type {const} */ ([ids.turns.hero, ids.turns.foe, n]));
      await expect.poll(() => player.evaluate((id) => Object.values(/** @type {any} */ (game).combats.get(id).getFlag("sots-extras", "field")?.ranges ?? {})[0], ids.combat)).toBe(n);
    };
    const ask = async (/** @type {string} */ ability) => {
      void player.evaluate(async ([id, name]) => {
        const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
        void rollTest(/** @type {any} */ (game).actors.get(id).items.getName(name), { board: true });
      }, /** @type {const} */ ([ids.actors.hero, ability]));
      await expect(dialog.locator("[name=final]")).toBeVisible();
    };
    const close = async () => {
      await dialog.locator("[data-action=close]").first().click();
      await expect(player.locator(".sots-roll-dialog")).toHaveCount(0);
    };
    /** What an attack meets in the band, and whether it reaches at all. */
    const meets = async (/** @type {string} */ ability, /** @type {number} */ at, /** @type {string} */ held = "") => {
      await stand(at);
      await ask(ability);
      if (held) await dialog.locator("[name=weapon]").selectOption({ label: held });
      const got = [Number(await dialog.locator("[name=final]").inputValue()), !(await dialog.locator(".sots-roll-met").first().innerText()).includes("out of reach")];
      await close();
      return got;
    };

    // a weapon that shoots: harder nose to nose, plain up to its range, harder one past it
    expect.soft(await meets("Warfare", 1, "Bolt thrower"), "a shot at Nose").toEqual([7, true]);
    expect.soft(await meets("Warfare", 4, "Bolt thrower"), "a shot at Field").toEqual([4, true]);
    // things thrown: no farther than their range
    expect.soft(await meets("Warfare", 2, "Barrel"), "a barrel at Room").toEqual([4, true]);
    expect.soft((await meets("Warfare", 3, "Barrel"))[1], "a barrel at Street").toBe(false);
    expect.soft(await meets("Warfare", 3, "Bottle"), "a bottle at Street").toEqual([4, true]);
    expect.soft((await meets("Warfare", 4, "Bottle"))[1], "a bottle at Field").toBe(false);
    // words: as near as may be, harder one past the room, and no farther
    for (const n of [1, 2]) expect.soft(await meets("Sway", n), `words at ${NAMES[n - 1]}`).toEqual([5, true]);
    expect.soft(await meets("Sway", 3), "words at Street").toEqual([8, true]);
    expect.soft((await meets("Sway", 4))[1], "words at Field").toBe(false);
    // sorcery: a street away, harder one past it, and no farther
    for (const n of [1, 3]) expect.soft(await meets("Sorcery", n), `sorcery at ${NAMES[n - 1]}`).toEqual([4, true]);
    expect.soft(await meets("Sorcery", 4), "sorcery at Field").toEqual([7, true]);
    expect.soft((await meets("Sorcery", 5))[1], "sorcery at Horizon").toBe(false);

    // the foe stands in the open, then hunkers down, then stops its ears
    const cover = async (/** @type {string} */ who, /** @type {string} */ track, /** @type {number} */ n) => {
      await gm.evaluate(async ([uuid, t, x]) => {
        const { setCover } = await import(new URL("/modules/sots-extras/scripts/rules/field.mjs", location.href).href);
        await setCover(/** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor, t, x);
      }, /** @type {const} */ ([who, track, n]));
      await expect.poll(() => player.evaluate(([uuid, t]) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.flags["sots-extras"]?.now?.cover?.[String(t)] ?? 0, /** @type {const} */ ([who, track]))).toBe(n);
    };
    const { hero, foe } = ids.tokens;
    await cover(foe, "health", -1);
    expect.soft((await meets("Warfare", 2, "Barrel"))[0], "a foe in the open").toBe(3);
    expect.soft((await meets("Sway", 2))[0], "in the open is not all ears").toBe(5);
    await cover(foe, "health", 2);
    expect.soft((await meets("Warfare", 2, "Barrel"))[0], "a foe behind a wall").toBe(6);
    expect.soft((await meets("Sorcery", 2))[0], "a wall against sorcery").toBe(6);
    expect.soft((await meets("Sway", 2))[0], "a wall does not stop words").toBe(5);
    await cover(foe, "health", 0);
    await cover(foe, "morale", 3);
    expect.soft((await meets("Sway", 2))[0], "stopped ears").toBe(8);
    expect.soft((await meets("Warfare", 2, "Barrel"))[0], "stopped ears against a barrel").toBe(4);
    await cover(foe, "morale", 0);

    // the hero's shield is the player's to raise, on their own card: it hinders each kind of attack as much as it helps
    const mine = player.locator("#sots-extras-carousel .is-card [data-field=cover][data-track=health]");
    await mine.selectOption("2");
    await expect.poll(() => player.evaluate((u) => /** @type {any} */ (foundry).utils.fromUuidSync(u).actor.flags["sots-extras"]?.now?.cover?.health ?? 0, hero)).toBe(2);
    for (const [ability, own] of /** @type {const} */ ([["Warfare", 4], ["Sway", 5], ["Sorcery", 4]])) expect.soft((await meets(ability, 2, ability === "Warfare" ? "Barrel" : ""))[0], `${ability} from behind a shield`).toBe(own + 2);
    const against = () => gm.evaluate(async ([h, f]) => {
      const { thresholdAgainst } = await import(new URL("/modules/sots-extras/scripts/rules/field.mjs", location.href).href);
      const of = (/** @type {string} */ u) => /** @type {any} */ (foundry).utils.fromUuidSync(u).actor;
      const got = thresholdAgainst(of(h), "health", of(f), { ability: "warfare", reach: [2] });
      return got.total - got.own;
    }, /** @type {const} */ ([hero, foe]));
    expect.soft(await against(), "the shield up").toBe(2);
    await mine.selectOption("0");
    await expect.poll(against, "the shield down").toBe(0);
    expect.soft((await meets("Warfare", 2, "Barrel"))[0], "from no cover").toBe(4);

    // old secrets: each point of them a die more for a sorcerer's hit
    await stand(2);
    await ask("Sorcery");
    await dialog.locator("[name=spend]").fill("12");
    await (await bring(dialog, "boost")).selectOption({ label: "Forgotten Lore (3)" });
    await dialog.locator("[name=boostPoints]").fill("2");
    await dialog.locator("button[data-action=ok]").click();
    await expect(player.locator(".sots-roll-dialog")).toHaveCount(0);
    await expect.poll(() => gm.evaluate(() => String(/** @type {any} */ (game).messages.contents.findLast((/** @type {any} */ m) => m.getFlag("sots-extras", "card")?.damage)?.getFlag("sots-extras", "card").damage.formula ?? ""))).toMatch(/^1d6min6.* \+ 2d6/u);
    await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Forgotten Lore").system.pool, ids.actors.hero)).toBe(1);
  } finally {
    await strikeFight(gm, player, ids);
  }
});
