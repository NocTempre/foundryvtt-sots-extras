/**
 * One-of-a-kind gear: Spheres an item opens, a book that possesses, tokens and
 * runes that run out, and what a weapon's tags do on its card. Made-up items
 * and values; all it made is deleted.
 */
import fs from "node:fs";
import { bring, expect, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";

/** @typedef {import("@playwright/test").Page} Page */
const SHOTS = "aia-tmp/shots/powers";
const on = { "sots-extras": { worn: true } };
const gear = (/** @type {string} */ name, /** @type {any} */ fields) => ({ name, type: "equipment", system: { categoryId: "sorcerous", fields }, flags: on });
const blade = (/** @type {string} */ name, /** @type {string[]} */ tags, flags = {}) => ({ name, type: "sots-extras.ability", system: { kind: "attack", ability: "warfare", tracks: ["health"], tags }, flags });
const foe = { key: "foe", name: "foe", type: /** @type {const} */ ("npc"), system: { stats: { hitThreshold: 2, moraleThreshold: 3 }, resources: { health: { min: -60, value: 60, max: 60 }, morale: { min: -60, value: 60, max: 60 } } } };

/**
 * What both tests do with a hero's items and cards.
 * @param {Page} gm
 * @param {Page} player
 * @param {Awaited<ReturnType<typeof stageFight>>} ids
 */
function hands(gm, player, ids) {
  const roll = player.locator(".sots-roll-dialog");
  const flag = (/** @type {string} */ name, /** @type {string} */ key) => gm.evaluate(([id, n, k]) => /** @type {any} */ (game).actors.get(id).items.getName(n).getFlag("sots-extras", k), /** @type {const} */ ([ids.actors.hero, name, key]));
  return {
    roll,
    flag,
    pool: (/** @type {string} */ name) => gm.evaluate(([id, n]) => /** @type {any} */ (game).actors.get(id).items.find((/** @type {any} */ i) => i.name === n && /Ability$/.test(i.type)).system.pool, /** @type {const} */ ([ids.actors.hero, name])),
    foeTrack: (/** @type {string} */ track) => gm.evaluate(([uuid, k]) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.system.resources[k].value, /** @type {const} */ ([ids.tokens.foe, track])),
    /** What was done on the last card, taken back by the GM: no player has the button. */
    async takeBack(/** @type {string} */ key) {
      await expect(player.locator("[data-sots-unpower]")).toHaveCount(0);
      await gm.locator(`#sidebar [data-sots-unpower="${key}"]`).last().click();
    },
    /** the last attack card, as the GM's client has it */
    card: () => gm.evaluate(() => /** @type {any} */ (game).messages.contents.findLast((/** @type {any} */ m) => m.getFlag("sots-extras", "card")?.kind === "attack")?.getFlag("sots-extras", "card")),
    last: (/** @type {Page} */ page, /** @type {string} */ selector) => page.locator("#sidebar .chat-message", { has: page.locator(selector) }).last().locator(selector).first(),
    async test(/** @type {string} */ name) {
      await expect(roll).toHaveCount(0);
      await player.evaluate(async ([id, n, uuid]) => {
        for (const t of /** @type {any} */ (globalThis).canvas.tokens.placeables) t.setTarget(t.document.uuid === uuid, { releaseOthers: false });
        const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
        void rollTest(/** @type {any} */ (game).actors.get(id).items.find((/** @type {any} */ i) => i.name === n && /Ability$/.test(i.type)), { board: true });
      }, /** @type {const} */ ([ids.actors.hero, name, ids.tokens.foe]));
      await expect(roll).toBeVisible();
    },
    async go() {
      const before = await player.evaluate(() => /** @type {any} */ (game).messages.size);
      await roll.locator("button[data-action=ok]").click();
      await expect(roll).toHaveCount(0);
      await expect.poll(() => player.evaluate(() => /** @type {any} */ (game).messages.size)).toBeGreaterThan(before);
    },
  };
}

const rules = { halfDivisor: 2, attackSpendBonus: 2, generalSpendBonus: 2, maneuverLoss: 1, critMargin: 5, critStep: 5 };

test("an item's Spheres, the book that possesses, and tokens and runes that run out", { tag: ["@core.141.4", "@core.142.14", "@core.145.11", "@core.146.18", "@core.150.10", "@core.151.5"] }, async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const ids = await stageFight(gm, player, "sots-extras powers", [
    {
      key: "hero", name: "Hero", type: "pc", own: true, abilities: { Sorcery: 20, Sway: 20, Health: 10, Morale: 10, Corruption: 2 }, system: { stats: { hitThreshold: 2, moraleThreshold: 2 } },
      items: [
        gear("Crooked branch", { spheres: "Fog and Moss", hurts: "Morale", modifier: 2 }),
        gear("Chalk ledger", { spheres: "Chalk", hurts: "Health", corruption: 2, possession: 9, possessionLoss: 3 }),
        gear("Tin whistle", { maneuver: 4, eases: 3, uses: 5, scene: true }),
        gear("Blue pebble", { sway: true, uses: 5, scene: true }),
        gear("Wax seal", { half: true, uses: 1 }),
        gear("Old tooth", { cures: "7, 5" }),
        gear("Deep jar", { pool: 6 }),
      ],
    },
    foe,
  ]);
  const { roll, flag, pool, card, last, takeBack, test: ask, go } = hands(gm, player, ids);
  try {
    await gm.evaluate((r) => /** @type {any} */ (game).settings.set("sots-extras", "rules", r), rules);
    // the sheet: the Spheres the gear opens, and the uses left
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render({ force: true, position: { left: 320, top: 10, width: 900, height: 900 } }), ids.actors.hero);
    const sheet = player.locator(".sots-hero").first();
    await sheet.locator("[data-action=tab][data-tab=inventory]").first().click();
    const line = (/** @type {string} */ name) => sheet.locator("[data-gear]", { has: player.locator(`input[value="${name}"]`) });
    await expect(sheet.locator(".sots-lent-sphere")).toHaveCount(3);
    const uses = line("Tin whistle").locator("[data-action=use]");
    await expect(uses.locator(".sots-pip:not(.is-used)")).toHaveCount(5);
    await uses.click();
    await expect.poll(() => flag("Tin whistle", "used")).toBe(1);
    await expect(uses.locator(".sots-pip:not(.is-used)")).toHaveCount(4);
    await expect(uses).toHaveClass(/is-resting/);
    await player.screenshot({ path: `${SHOTS}/sheet.png` });
    // the line gives the use back, and what waits for the next scene is ready again
    await gm.locator("#sidebar .chat-message", { hasText: "Tin whistle" }).last().getByRole("button", { name: "Undo" }).click();
    await expect.poll(() => flag("Tin whistle", "used")).toBe(0);
    await expect(uses).not.toHaveClass(/is-resting/);
    await uses.click();
    await expect.poll(() => flag("Tin whistle", "used")).toBe(1);
    await uses.click({ button: "right" });
    await expect(uses.locator(".sots-pip:not(.is-used)")).toHaveCount(5);
    await expect(uses).not.toHaveClass(/is-resting/);
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.close(), ids.actors.hero);

    // the branch's Sphere meets the Morale Threshold and hurts Morale, whatever the hero's own Sorcery hurts
    await ask("Sorcery");
    await roll.locator("[name=sphere]").selectOption({ label: "Fog, from Crooked branch (Morale)" });
    await expect(roll.locator("[name=difficulty]")).toHaveValue("3");
    await roll.locator("[name=spend]").fill("5");
    await roll.locator("[name=well]").fill("2");
    await player.screenshot({ path: `${SHOTS}/sphere.png` });
    await go();
    await expect.poll(async () => (await card())?.sphere).toBe("Fog (Crooked branch)");
    const fog = await card();
    expect([fog.tracks, fog.modifier, fog.lent]).toEqual([["morale"], 2, 2]);
    expect([await pool("Morale"), await flag("Deep jar", "used")]).toEqual([8, 2]);

    // the ledger's points pick its Sphere and shut out the hero's own Corruption; the book reaches for its reader
    await ask("Sorcery");
    await (await bring(roll, "point")).selectOption({ label: "Chalk ledger ×1 (+2)" });
    await expect(roll.locator("[name=sphere] option:checked")).toHaveText("Chalk, from Chalk ledger (Health)");
    expect(await roll.locator("[name=point] option[data-corruption]").first().isDisabled()).toBe(true);
    await go();
    await expect.poll(() => flag("Chalk ledger", "lent")).toBe(1);
    const take = last(player, "[data-sots-frenzy=take]");
    await expect(take).toHaveText("Lose 3 Morale");
    await player.screenshot({ path: `${SHOTS}/possess.png` });
    await take.click();
    await expect.poll(() => pool("Morale")).toBe(5);
    await expect(take).toBeDisabled();

    // Sway: the whistle helps a Maneuver once a scene, and the pebble triggers on the hit
    await ask("Sway");
    await roll.locator("[name=spend]").fill("5");
    await (await bring(roll, "maneuver")).fill("sits down");
    await (await bring(roll, "aid")).selectOption({ label: "Tin whistle (+4)" });
    await go();
    await expect.poll(() => flag("Tin whistle", "used")).toBe(1);
    const pebble = last(player, "[data-sots-power=rune]");
    await expect(pebble).toHaveText("Trigger Blue pebble");
    await pebble.click();
    await expect.poll(() => flag("Blue pebble", "used")).toBe(1);
    // taken back, the pebble has its use again and its line is gone; then the same again
    const triggered = player.locator("#sidebar .chat-message", { hasText: "uses Blue pebble on foe" });
    await expect(triggered).toHaveCount(1);
    await takeBack(`rune-${await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Blue pebble").id, ids.actors.hero)}`);
    await expect.poll(() => flag("Blue pebble", "used")).toBe(0);
    await expect(triggered).toHaveCount(0);
    await pebble.click();
    await expect.poll(() => flag("Blue pebble", "used")).toBe(1);
    await expect(player.locator("#sidebar .chat-message", { hasText: "Hero uses Blue pebble on foe. Uses left: 4." }).or(player.locator("#sidebar .chat-message", { hasText: "uses Blue pebble on foe. Uses left: 4." })).first()).toBeVisible();
    await ask("Sway");
    await expect(roll.locator("[name=aid]")).toHaveCount(0);
    await roll.locator("[name=spend]").fill("5");
    await go();
    await expect(player.locator("[data-sots-power=rune]")).toHaveCount(0);

    // a foe's Maneuver: the whistle, given back, makes it easier to resist
    await gm.evaluate(([id]) => /** @type {any} */ (game).actors.get(id).items.getName("Tin whistle").update({ "flags.sots-extras": { used: 0, usedScene: false } }), [ids.actors.hero]);
    const strike = async (/** @type {string} */ maneuver, /** @type {number} */ modifier) => {
      const before = await player.evaluate(() => /** @type {any} */ (game).messages.size);
      await gm.evaluate(([hero, from, m, n]) => {
      for (const t of /** @type {any} */ (globalThis).canvas.tokens.placeables) t.setTarget(t.document.uuid === hero, { releaseOthers: false });
      void import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href).then(({ post }) => post(/** @type {any} */ (foundry).utils.fromUuidSync(from).actor, "1d6 + 9", "Shove", { kind: "attack", ability: "warfare", name: "Shove", tracks: ["health"], ...(m ? { maneuver: m } : { modifier: n }) }));
    }, /** @type {const} */ ([ids.tokens.hero, ids.tokens.foe, maneuver, modifier]));
      await expect.poll(() => player.evaluate(() => /** @type {any} */ (game).messages.size)).toBeGreaterThan(before);
    };
    await strike("falls over", 0);
    await expect(last(player, "[data-sots-power=guard]")).toBeVisible();
    const was = Number(/(\d+)/.exec((await last(player, "[data-sots-maneuver=take]").textContent()) ?? "")?.[1]);
    await last(player, "[data-sots-power=guard]").click();
    await expect.poll(async () => (await card())?.guard?.[0]).toBe(3);
    await expect(last(player, "[data-sots-maneuver=take]")).toContainText(String(was - 3));
    // until the hero chooses, the token can be had back
    await takeBack("guard-0");
    await expect(last(player, "[data-sots-maneuver=take]")).toContainText(String(was));
    await last(player, "[data-sots-power=guard]").click();
    await expect(last(player, "[data-sots-maneuver=take]")).toContainText(String(was - 3));

    // a hit: the seal halves it, and the GM's Undo gives the seal back
    await strike("", 5);
    const seal = last(player, "[data-ward]");
    await expect(seal).toContainText("With Wax seal");
    const health = await pool("Health");
    const n = Number(/: (\d+)/.exec((await seal.textContent()) ?? "")?.[1]);
    await player.screenshot({ path: `${SHOTS}/charm.png` });
    await seal.click();
    await expect.poll(() => pool("Health")).toBe(health - n);
    await expect.poll(() => flag("Wax seal", "used")).toBe(1);
    await last(gm, "[data-sots-undo]").click();
    await expect.poll(() => pool("Health")).toBe(health);
    await expect.poll(() => flag("Wax seal", "used")).toBe(0);

    // a disease: the tooth's next bonus
    await player.evaluate(async (id) => {
      const actor = /** @type {any} */ (game).actors.get(id);
      const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
      void rollTest(actor.items.find((/** @type {any} */ i) => i.system.resourceId === "health"), { difficulty: 8, disease: true, board: true });
    }, ids.actors.hero);
    await expect(roll).toContainText("Old tooth (+7)");
    await roll.locator("[name=cure]").check();
    await go();
    await expect.poll(() => flag("Old tooth", "used")).toBe(1);
  } finally {
    await strikeFight(gm, player, ids);
  }
});

test("what a weapon's tags do on its card", { tag: ["@core.88.10", "@core.147.17"] }, async ({ gm, player }) => {
  const held = { "sots-extras": { worn: true } };
  const ids = await stageFight(gm, player, "sots-extras blades", [
    {
      key: "hero", name: "Hero", type: "pc", own: true, abilities: { Warfare: 90, Sorcery: 5, Health: 20, Morale: 30 }, system: { stats: { hitThreshold: 2, moraleThreshold: 2 } },
      items: [blade("Plain spade", []), blade("Loud spade", ["Surge 6", "Recharge 2"]), blade("Thirsty spade", ["Own Health 10", "Heals 2"]), blade("Barbed spade", ["Holds 1", "Strain 7", "Morale test 99", "Loss 4"]), blade("Brittle spade", ["Exposed 1", "Shatters 3"], held), blade("Red spade", ["Berserk 99", "Calms 2"]), blade("Wire spade", ["Chokes"])],
    },
    foe,
  ]);
  const { roll, flag, pool, foeTrack, card, last, takeBack, test: ask, go } = hands(gm, player, ids);
  const swing = async (/** @type {string} */ weapon) => {
    await ask("Warfare");
    await roll.locator("[name=weapon]").selectOption({ label: weapon });
    await roll.locator("[name=spend]").fill("8");
    await go();
    await expect.poll(async () => Boolean((await card())?.damage)).toBe(true);
  };
  const pools = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "partyPools"));
  try {
    await gm.evaluate((r) => /** @type {any} */ (game).settings.set("sots-extras", "rules", r), rules);
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "partyPools", [{ id: "jar", name: "Jar", value: 5 }]));

    // the surge makes the critical harder, once, until tokens recharge it
    await swing("Loud spade");
    const before = (await card()).damage;
    const surge = last(player, "[data-sots-power=surge]");
    await expect(surge).toHaveText("Loud spade: +6 to the attack");
    await player.screenshot({ path: `${SHOTS}/surge.png` });
    await surge.click();
    await expect.poll(async () => (await card()).surge).toBe(6);
    const after = (await card()).damage;
    expect(after.total).toBeGreaterThan(before.total);
    await expect.poll(() => flag("Loud spade", "used")).toBe(1);
    // not while its damage stands; taken back, the hit is what it was, and the same dice fall when it surges again
    await last(gm, "[data-sots-apply=health]").click();
    await expect(last(gm, "[data-sots-unpower=surge]")).toBeDisabled();
    await gm.screenshot({ path: `${SHOTS}/surge-first.png` });
    await last(gm, "[data-sots-undo]").click();
    await expect(last(gm, "[data-sots-unpower=surge]")).toBeEnabled();
    await gm.screenshot({ path: `${SHOTS}/surge-undo.png` });
    await takeBack("surge");
    await expect.poll(async () => { const c = await card(); return [c.damage, c.surge ?? null, await flag("Loud spade", "used")]; }).toEqual([before, null, 0]);
    await surge.click();
    await expect.poll(async () => (await card()).damage).toEqual(after);
    await expect.poll(() => flag("Loud spade", "used")).toBe(1);
    await player.evaluate(async (id) => (await import(new URL("/modules/sots-extras/scripts/rules/uses.mjs", location.href).href)).recharge(/** @type {any} */ (game).actors.get(id).items.getName("Loud spade")), ids.actors.hero);
    await expect.poll(() => flag("Loud spade", "used")).toBe(0);
    const jar = () => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "partyPools")[0].value);
    await expect.poll(jar).toBe(3);
    // Undo puts the tokens back and uses the spade up again
    await gm.locator("#sidebar .chat-message").last().getByRole("button", { name: "Undo" }).click();
    await expect.poll(jar).toBe(5);
    expect(await flag("Loud spade", "used")).toBe(1);

    // Health given is Health taken, past any Armor
    await swing("Thirsty spade");
    const full = await foeTrack("health");
    await last(player, "[data-sots-power=drink]").click();
    await roll.locator("[name=n]").fill("4");
    await roll.locator("button[data-action=ok]").click();
    await expect.poll(() => foeTrack("health")).toBe(full - 4);
    expect(await pool("Health")).toBe(16);
    await expect.poll(async () => (await card()).powers?.drink?.n).toBe(4);
    await takeBack("drink");
    await expect.poll(async () => [await pool("Health"), await foeTrack("health"), await flag("Thirsty spade", "drunk") ?? 0]).toEqual([20, full, 0]);

    // the foe shaken by the GM's roll, and held for points of Sorcery until let go
    await swing("Barbed spade");
    const morale = await foeTrack("morale");
    await last(gm, "[data-sots-power=test]").click();
    await gm.locator(".sots-roll-dialog button[data-action=ok]").click();
    await expect.poll(() => foeTrack("morale")).toBe(morale - 4);
    await last(player, "[data-sots-power=hold]").click();
    const restrained = () => gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.statuses.has("restrain"), ids.tokens.foe);
    await expect.poll(restrained).toBe(true);
    expect(await pool("Sorcery")).toBe(4);
    // taken back, the point is there again and nobody is held; then the same again
    await takeBack("hold");
    await expect.poll(async () => [await pool("Sorcery"), await restrained()]).toEqual([5, false]);
    await last(player, "[data-sots-power=hold]").click();
    await expect.poll(async () => [await pool("Sorcery"), await restrained()]).toEqual([4, true]);
    await gm.evaluate(() => /** @type {any} */ (game).combat.nextRound());
    const pay = last(player, "[data-sots-hold=pay]");
    await expect(pay).toHaveText("Pay 1 Sorcery");
    await player.screenshot({ path: `${SHOTS}/hold.png` });
    await pay.click();
    await expect.poll(() => pool("Sorcery")).toBe(3);
    await expect(pay).toBeDisabled();
    // a round's price given back is asked for again
    await gm.locator("#sidebar .chat-message", { hasText: "of Sorcery" }).last().getByRole("button", { name: "Undo" }).click();
    await expect.poll(() => pool("Sorcery")).toBe(4);
    await expect(pay).toBeEnabled();
    await pay.click();
    await expect.poll(() => pool("Sorcery")).toBe(3);
    await expect(pay).toBeDisabled();
    await gm.evaluate(() => /** @type {any} */ (game).combat.nextRound());
    await expect(player.locator("[data-sots-hold=go]:not([disabled])")).toHaveCount(1);
    await player.locator("[data-sots-hold=go]:not([disabled])").click();
    await expect.poll(restrained).toBe(false);

    // a hit that chokes: its damage as ever, and a button that takes their air
    await gm.evaluate((r) => /** @type {any} */ (game).settings.set("sots-extras", "rules", { ...r, airTest: 3, airHeld: 2 }), rules);
    await swing("Wire spade");
    const choke = last(player, "[data-sots-power=choke]");
    await expect(choke).toHaveText("foe can't breathe");
    await player.screenshot({ path: `${SHOTS}/choke.png` });
    await choke.click();
    await expect(gm.locator("#sidebar .chat-message", { hasText: "foe has no air: round 1." })).toHaveCount(1);
    await expect.poll(async () => (await card()).powers?.["choke-0"]?.say).toBe("choke");
    await gm.locator("#sidebar .chat-message", { hasText: "foe has no air: round 1." }).locator("[data-sots-air=breathe]").click();
    await expect(gm.locator("#sidebar .chat-message", { hasText: "foe breathes again." })).toHaveCount(1);
    await gm.evaluate((r) => /** @type {any} */ (game).settings.set("sots-extras", "rules", r), rules);

    // the foe hits: its weapon shatters, and the red spade calls the wounded hero
    await gm.evaluate(([hero, from]) => {
      for (const t of /** @type {any} */ (globalThis).canvas.tokens.placeables) t.setTarget(t.document.uuid === hero, { releaseOthers: false });
      void import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href).then(({ post }) => post(/** @type {any} */ (foundry).utils.fromUuidSync(from).actor, "1d6 + 9", "Shove", { kind: "attack", ability: "warfare", name: "Shove", tracks: ["health"], fixed: 2 }));
    }, [ids.tokens.hero, ids.tokens.foe]);
    await last(player, "[data-sots-power=shatter]").click();
    await expect.poll(() => flag("Brittle spade", "used")).toBe(3);
    await expect.poll(async () => (await card()).powers?.["shatter-0"]?.item).toBe("Brittle spade");
    await takeBack("shatter-0");
    await expect.poll(() => flag("Brittle spade", "used")).toBe(0);
    await last(player, "[data-sots-power=shatter]").click();
    await expect.poll(() => flag("Brittle spade", "used")).toBe(3);
    await last(gm, "[data-sots-apply=health]").click();
    const calm = last(player, "[data-sots-frenzy=yield]");
    await expect(calm).toHaveText("Go berserk");
    await calm.click();
    await expect(last(player, "[data-sots-frenzy=test]")).toHaveText("Calm down (Morale, Difficulty 2)");
    await player.screenshot({ path: `${SHOTS}/berserk.png` });
    const steady = await pool("Morale");
    await swing("Red spade");
    const raging = await card();
    expect(raging.damage.total).toBe([...raging.damage.formula.matchAll(/(\d+)d6/g)].reduce((sum, m) => sum + 6 * Number(m[1]), 0));
    expect(await pool("Morale")).toBe(steady - raging.fury);
  } finally {
    await gm.evaluate((was) => /** @type {any} */ (game).settings.set("sots-extras", "partyPools", was), pools);
    await strikeFight(gm, player, ids);
  }
});

test("a weapon that lets Social points be spent as another ability's says so on the spend board", async ({ gm, player }) => {
  const ids = await stageFight(gm, player, "sots-extras social", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Charm: 2, Vigilance: 2 }, system: { stats: { hitThreshold: 2, moraleThreshold: 2 } }, items: [blade("Mirror spade", ["Social as Prophecy"], on)] },
    foe,
  ]);
  const { roll, pool, go } = hands(gm, player, ids);
  const ask = (/** @type {string} */ name) =>
    player.evaluate(async ([id, n]) => {
      const { spendInvestigative } = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
      void spendInvestigative(/** @type {any} */ (game).actors.get(id).items.getName(n), { board: true });
    }, /** @type {const} */ ([ids.actors.hero, name]));
  try {
    // only a Social ability is offered it
    await ask("Vigilance");
    await expect(roll).toBeVisible();
    await expect(roll.locator("[name=as]")).toHaveCount(0);
    await roll.locator('[data-action="close"]').click();
    await expect(roll).toHaveCount(0);
    await ask("Charm");
    await expect(roll).toContainText("As Prophecy, through Mirror spade");
    await roll.locator("[name=as]").check();
    await go();
    await expect(player.locator("#sidebar .chat-message .sots-special-card", { hasText: "Mirror spade" })).toContainText("spends 1 of Charm as Prophecy, through Mirror spade.");
    expect(await pool("Charm")).toBe(1);
  } finally {
    await strikeFight(gm, player, ids);
  }
});
