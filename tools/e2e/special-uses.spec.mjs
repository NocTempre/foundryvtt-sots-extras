/**
 * A foe's specials used: each kind of row of the list on its own window, typed
 * there by hand first, then used from the foe's card. What is paid, used up,
 * put on, healed, asked and rolled is held to the list; a player sees none of
 * it on their screen but that the special is used. What it made is deleted after.
 */
import fs from "node:fs";
import { expect, penOn, test } from "./fixtures.mjs";
import { aimAt, stageFight, strikeFight } from "./fight-stage.mjs";

const SHOTS = "aia-tmp/shots/special-uses";
const special = (/** @type {string} */ name, /** @type {any} */ system) => ({ name, type: "sots-extras.ability", system: { kind: "special", pool: "m", ...system } });
const foe = (/** @type {string} */ key, /** @type {string} */ name, /** @type {any[]} */ items, value = 30) => ({
  key, name, type: /** @type {const} */ ("npc"), items,
  system: { stats: { hitThreshold: 3, armor: 0, moraleThreshold: 3, grit: 0, alertness: 0, stealth: 1 }, resources: { health: { min: -12, value: 6, max: 12 }, morale: { min: -12, value: 6, max: 6 } } },
  flags: { "sots-extras": { foe: { locked: true, refresh: 1, pools: [{ id: "m", name: "Malus", value, max: 30 }] } } },
});

test("a foe's specials do what their lists say", { tag: ["@core.160.6.2", "@core.160.6.4", "@core.161.1.2", "@core.162.1.2", "@core.162.1.3", "@core.163.1.2", "@core.163.1.3", "@core.164.1", "@core.164.1.3"] }, async ({ gm, player }) => {
  test.setTimeout(240_000);
  fs.mkdirSync(SHOTS, { recursive: true });
  const swarm = special("Made-up swarm", { does: [{ stat: "openHealth", lasts: "fight" }] });
  const got = await stageFight(gm, player, "sots-extras special uses", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Warfare: 6, Health: 10, Morale: 8 }, system: { stats: { hitThreshold: 4, moraleThreshold: 3, armor: 0, grit: 0 } } },
    foe("foe", "Haunt", [
      { name: "Claw", type: "sots-extras.ability", system: { kind: "attack", ability: "warfare", bonus: 20, tracks: ["health"], damage: { modifier: 1, fixed: 0 } } },
      { name: "Whisper", type: "sots-extras.ability", system: { kind: "attack", ability: "sway", bonus: 9, tracks: ["morale"], damage: { modifier: 1, fixed: 0 } } },
      special("Made-up mend", { cost: 2, does: [{ stat: "giveHealth", n: 1 }] }),
      special("Made-up fury", { cost: 3, uses: { most: 1, back: "round" }, does: [{ stat: "dice", n: 1 }] }),
      special("Made-up charm", { cost: 3, does: [{ stat: "testMorale", n: 40, lasts: "scene" }] }),
      special("Made-up song", { cost: 1 }),
      special("Made-up hide", { does: [{ stat: "armor", n: 4, lasts: "always" }] }),
      special("Made-up knitting", { does: [{ stat: "healHealth", n: 1, lasts: "each" }] }),
      special("Made-up mask", { cost: 1, orCost: 3, does: [{ stat: "stealthPaid", lasts: "removed" }] }),
      special("Made-up ride", { cost: 3, does: [{ stat: "possess" }] }),
      swarm,
    ]),
    foe("ally", "Captain", [swarm], 1),
    foe("other", "Third", [swarm], 1),
  ]);
  const card = gm.locator("#sots-extras-carousel .is-card .sots-foe-card");
  const act = (/** @type {string} */ name) => card.locator("[data-action=special]", { hasText: name });
  const dialog = gm.locator(".application.sots-roll-dialog").last();
  const last = (/** @type {string} */ text) => gm.locator("#sidebar #chat .chat-message", { hasText: text }).last();
  const at = (/** @type {string} */ key) => gm.evaluate((u) => {
    const a = /** @type {any} */ (globalThis).fromUuidSync(u).actor;
    const foe = a.getFlag("sots-extras", "foe");
    return { health: a.system.resources?.health?.value, malus: foe?.pools?.[0]?.value, fury: a.items.getName("Made-up fury")?.getFlag("sots-extras", "used") ?? 0, now: a.flags["sots-extras"]?.now ?? {}, effects: a.effects.map((/** @type {any} */ e) => e.name) };
  }, got.tokens[key]);
  try {
    await gm.evaluate(([combat, turn]) => import(new URL("/modules/sots-extras/scripts/rules/initiative.mjs", location.href).href).then(({ giveTurn }) => giveTurn(/** @type {any} */ (game).combats.get(combat), turn)), /** @type {const} */ ([got.combat, got.turns.foe]));
    await expect(card.locator(".sots-foe-live.is-up")).toBeVisible();

    // what it always does stands lit and counts, and a click turns it off and on
    await expect(act("Made-up hide")).toHaveAttribute("aria-pressed", "true");
    await expect(card.locator("[data-stat=armor]")).toHaveText("4");
    await gm.screenshot({ path: `${SHOTS}/card.png` });
    await act("Made-up hide").click();
    await expect(card.locator("[data-stat=armor]")).toHaveText("0");
    await expect(act("Made-up hide")).toHaveAttribute("aria-pressed", "false");
    await act("Made-up hide").click();
    await expect(card.locator("[data-stat=armor]")).toHaveText("4");

    // one with nothing on its list is told: a blank on its card, or a field in its window
    const told = (/** @type {string} */ words) => expect(player.locator("#sidebar #chat .chat-message .sots-told", { hasText: words })).toHaveCount(1);
    await act("Made-up song").click();
    const blank = last("Made-up song").locator("input[type=text]");
    await blank.fill("The candles gutter");
    await blank.press("Tab");
    await told("The candles gutter");
    await act("Made-up song").click({ button: "right" });
    await dialog.locator("[name=told]").fill("Every door is shut");
    await dialog.locator("button[data-action=ok]").click();
    await told("Every door is shut");
    await expect.poll(async () => (await at("foe")).malus).toBe(28);
    await gm.evaluate(([u, n]) => /** @type {any} */ (globalThis).fromUuidSync(u).actor.setFlag("sots-extras", "foe", { pools: [{ id: "m", name: "Malus", value: n, max: 30 }] }), /** @type {const} */ ([got.tokens.foe, 30]));

    // a second price asks which; what was paid is its Stealth until it is clicked again. A player not shown Malus is not told it
    const shown = (/** @type {string} */ to) => gm.evaluate((v) => /** @type {any} */ (game).settings.set("sots-extras", "foeSeen", v), to);
    await shown("tracks");
    await act("Made-up mask").click();
    await dialog.locator("[name=cost]").selectOption("3");
    await dialog.locator("button[data-action=ok]").click();
    await expect(card.locator(".sots-foe-foot")).toContainText("Stealth +4");
    await expect.poll(async () => (await at("foe")).malus).toBe(27);
    await shown("all");
    await act("Made-up mask").click();
    await expect(card.locator(".sots-foe-foot")).toContainText("Stealth +1");
    expect((await at("foe")).malus).toBe(27);

    // an ally is healed by the point, and Undo gives all of it back
    await act("Made-up mend").click();
    await expect(dialog.locator("[name=whom]")).toContainText("Captain (Health 6 of 12)");
    await dialog.locator("[name=whom]").selectOption({ label: "Captain (Health 6 of 12)" });
    await dialog.locator("[name=times]").fill("3");
    await expect(dialog.locator(".sots-special-works")).toHaveText("2 Malus each, 6 in all, 21 left");
    await gm.screenshot({ path: `${SHOTS}/mend.png` });
    await dialog.locator("button[data-action=ok]").click();
    await expect.poll(async () => [(await at("ally")).health, (await at("foe")).malus]).toEqual([9, 21]);
    await last("Made-up mend").getByRole("button", { name: "Undo" }).click();
    await expect.poll(async () => [(await at("ally")).health, (await at("foe")).malus]).toEqual([6, 27]);

    // more dice wait for a hit; with one, they go on its damage, and its one use is gone until the next round
    await act("Made-up fury").click();
    await expect(dialog).toHaveCount(0);
    expect((await at("foe")).malus).toBe(27);
    await gm.evaluate((u) => {
      for (const x of [.../** @type {any} */ (game).user.targets]) x.setTarget(false, { releaseOthers: false });
      /** @type {any} */ (globalThis).fromUuidSync(u).object.setTarget(true);
    }, got.tokens.hero);
    await card.locator("[data-action=attack]", { hasText: "Claw" }).click();
    await expect(last("Claw")).toContainText("hits");
    await act("Made-up fury").click();
    await dialog.locator("[name=times]").fill("2");
    await dialog.locator("button[data-action=ok]").click();
    await expect(last("Claw")).toContainText(/\+\d+ with help from Made-up fury/u);
    await expect.poll(async () => {
      const f = await at("foe");
      return [f.malus, f.fury];
    }).toEqual([21, 1]);
    await expect(card.locator(".sots-special", { hasText: "Made-up fury" }).locator(".sots-pip.is-used")).toHaveCount(1);
    await act("Made-up fury").click();
    await expect(dialog).toHaveCount(0);
    expect((await at("foe")).malus).toBe(21);
    await gm.screenshot({ path: `${SHOTS}/fury.png` });

    // a test for the target: the hero's player rolls it, and a failure leaves a reminder on the hero
    await act("Made-up charm").click();
    const asked = last("Morale, Difficulty 40");
    await expect(asked).toContainText("Hero");
    await player.locator("#sidebar #chat .chat-message", { hasText: "Morale, Difficulty 40" }).last().locator("[data-sots-special]").click();
    const theirs = player.locator(".application.sots-roll-dialog").last();
    if (await theirs.isVisible().catch(() => false)) await theirs.locator("button[data-action=ok]").click();
    await expect(asked).toContainText("Fails against Made-up charm");
    await expect.poll(async () => (await at("hero")).effects).toContain("Made-up charm");
    await player.screenshot({ path: `${SHOTS}/player-charm.png` });

    // a hivemind: two more of them stand in the fight, so a hero's Threshold falls by 2, once
    await act("Made-up swarm").click();
    await expect(dialog.locator("[name=n]")).toHaveValue("2");
    await gm.screenshot({ path: `${SHOTS}/swarm.png` });
    await dialog.locator("button[data-action=ok]").click();
    await expect.poll(async () => (await at("hero")).now.hitThreshold).toBe(-2);
    await act("Made-up swarm").click();
    await dialog.locator("button[data-action=ok]").click();
    await gm.waitForTimeout(500);
    expect((await at("hero")).now.hitThreshold).toBe(-2);

    // to possess is a Maneuver with its best attack for it, filled in, where the table plays with Maneuvers
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "rules", { maneuverLoss: 1 }));
    await act("Made-up ride").click();
    await expect(dialog.locator("[name=maneuver]")).toHaveValue("Made-up ride");
    await gm.screenshot({ path: `${SHOTS}/ride.png` });
    await dialog.locator("header [data-action=close]").click();

    // a new round heals what heals by itself, and gives its use back
    const before = (await at("foe")).health;
    await gm.evaluate((id) => /** @type {any} */ (game).combats.get(id).nextRound(), got.combat);
    await expect.poll(async () => {
      const f = await at("foe");
      return [f.health, f.fury];
    }).toEqual([before + 1, 0]);

    // players hear that it is used, and no more
    await expect(player.locator("#sidebar #chat .chat-message", { hasText: "uses Made-up mask." })).toHaveCount(1);
  } finally {
    await strikeFight(gm, player, got);
  }
});

test("a foe acts twice, takes a blow for an ally, strikes both ways at once and pays with others", { tag: ["@core.160.6.3", "@core.161.1.3", "@core.161.1.5", "@core.191.30", "@core.193.20"] }, async ({ gm, player }) => {
  test.setTimeout(240_000);
  fs.mkdirSync(SHOTS, { recursive: true });
  const hum = special("Made-up hum", { cost: 1, together: 3, does: [{ stat: "dazed", lasts: "removed" }] });
  const got = await stageFight(gm, player, "sots-extras special turns", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Warfare: 15, Health: 10, Morale: 8 }, system: { stats: { hitThreshold: 4, moraleThreshold: 3, armor: 0, grit: 0 } } },
    foe("foe", "Haunt", [
      { name: "Claw", type: "sots-extras.ability", system: { kind: "attack", ability: "warfare", bonus: 20, tracks: ["health"], damage: { modifier: 1, fixed: 0 } } },
      { name: "Whisper", type: "sots-extras.ability", system: { kind: "attack", ability: "sway", bonus: 9, tracks: ["morale"], damage: { modifier: 1, fixed: 0 } } },
      special("Made-up haste", { cost: 3, uses: { most: 1, back: "round" }, does: [{ stat: "turn" }] }),
      special("Made-up shield", { cost: 3, does: [{ stat: "guard" }] }),
      special("Made-up blow", { cost: 3, does: [{ stat: "both" }] }),
      special("Coils", { does: [{ stat: "maneuver", n: 2 }] }),
      hum,
    ]),
    foe("ally", "Captain", [hum], 2),
    foe("other", "Third", [], 2),
  ]);
  const card = gm.locator("#sots-extras-carousel .is-card .sots-foe-card");
  const act = (/** @type {string} */ name) => card.locator("[data-action=special]", { hasText: name });
  const dialog = gm.locator(".application.sots-roll-dialog").last();
  const cards = (/** @type {string} */ text) => gm.locator("#sidebar #chat .chat-message", { hasText: text });
  const pass = gm.locator("#sidebar #chat .chat-message .sots-pass-card").last();
  const malus = (/** @type {string} */ key) => gm.evaluate((u) => /** @type {any} */ (globalThis).fromUuidSync(u).actor.getFlag("sots-extras", "foe").pools[0].value, got.tokens[key]);
  const health = (/** @type {string} */ key) => gm.evaluate((u) => /** @type {any} */ (globalThis).fromUuidSync(u).actor.system.resources.health.value, got.tokens[key]);
  const aim = (/** @type {string} */ key) => aimAt(gm, got.tokens[key]);
  try {
    await gm.evaluate(([combat, turn]) => import(new URL("/modules/sots-extras/scripts/rules/initiative.mjs", location.href).href).then(({ giveTurn }) => giveTurn(/** @type {any} */ (game).combats.get(combat), turn)), /** @type {const} */ ([got.combat, got.turns.foe]));
    await expect(card.locator(".sots-foe-live.is-up")).toBeVisible();
    await expect(pass.locator("[data-sots-pass]", { hasText: "Haunt" })).toHaveCount(0);

    // a second turn: the card of this one offers it, Undo takes it back, and it is a turn like any other
    await act("Made-up haste").click();
    await expect(pass.locator("[data-sots-pass]", { hasText: "Haunt" })).toHaveCount(1);
    await cards("has another turn this round").last().getByRole("button", { name: "Undo" }).click();
    await expect(pass.locator("[data-sots-pass]", { hasText: "Haunt" })).toHaveCount(0);
    await expect.poll(() => malus("foe")).toBe(30);
    await act("Made-up haste").click();
    await gm.screenshot({ path: `${SHOTS}/again.png` });
    const had = await gm.locator("#sidebar #chat .sots-pass-card").count();
    await pass.locator("[data-sots-pass]", { hasText: "Haunt" }).click();
    await expect(gm.locator("#sidebar #chat .sots-pass-card")).toHaveCount(had + 1);
    await expect(pass.locator("[data-sots-pass]", { hasText: "Haunt" })).toHaveCount(0);
    await expect(card.locator(".sots-foe-live.is-up")).toBeVisible();

    // a blow for an ally: only a hit nobody has taken yet, and Undo hands it back
    await act("Made-up shield").click();
    await expect(dialog).toHaveCount(0);
    expect(await malus("foe")).toBe(27);
    await gm.evaluate(async ([hero, uuid]) => {
      const g = /** @type {any} */ (game);
      const item = g.actors.get(hero).items.getName("Warfare");
      const roll = await new (/** @type {any} */ (foundry)).dice.Roll("1d6 + 6").evaluate();
      await roll.toMessage({ speaker: { actor: hero }, flavor: "Made-up swing", flags: { "sots-extras": { card: { kind: "attack", ability: "warfare", name: item.name, bonus: 0, rating: 8, modifier: 0, tracks: ["health"], targets: [{ uuid, name: "Captain" }] } } } });
    }, /** @type {const} */ ([got.actors.hero, got.tokens.ally]));
    const swing = cards("Made-up swing").last();
    await expect(swing.locator("[data-sots-apply=health]").first()).toBeVisible();
    await act("Made-up shield").click();
    await expect(dialog.locator("[name=whom] option")).toHaveText(["Captain"]);
    await dialog.locator("button[data-action=ok]").click();
    await expect(swing.locator(".sots-card-target")).toContainText("in place of Captain");
    await gm.screenshot({ path: `${SHOTS}/guard.png` });
    const were = [await health("foe"), await health("ally")];
    await swing.locator("[data-sots-apply=health]").first().click();
    await expect.poll(() => health("foe")).toBeLessThan(were[0]);
    expect(await health("ally")).toBe(were[1]);
    await swing.locator("[data-sots-undo=health]").click();
    await expect.poll(() => health("foe")).toBe(were[0]);
    await cards("Takes the blow for Captain").last().getByRole("button", { name: "Undo" }).click();
    await expect(swing.locator(".sots-card-target")).not.toContainText("in place of");
    await expect(swing.locator(".sots-card-target")).toContainText("Captain");
    await expect.poll(() => malus("foe")).toBe(27);

    // two attacks at once, each on its own card
    await aim("hero");
    await act("Made-up blow").click();
    await expect(cards("Attack: Claw")).toHaveCount(1);
    await expect(cards("Attack: Whisper")).toHaveCount(1);
    await expect.poll(() => malus("foe")).toBe(24);

    // a Maneuver of its own is harder to resist, where the table plays with Maneuvers
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "rules", { maneuverLoss: 1 }));
    await card.locator("[data-action=attack]", { hasText: "Claw" }).click({ button: "right" });
    await expect(dialog.locator("[name=aid] option")).toHaveText(["None", "Coils (+2)"]);
    await dialog.locator("header [data-action=close]").click();

    // three have to pay, and two are here; a third makes it work, each paying their own
    await act("Made-up hum").click();
    await expect(gm.locator("#notifications")).toContainText("takes 3 of them");
    expect(await malus("foe")).toBe(24);
    await gm.evaluate(async ([uuid, item]) => {
      await /** @type {any} */ (globalThis).fromUuidSync(uuid).actor.createEmbeddedDocuments("Item", [item]);
    }, /** @type {const} */ ([got.tokens.other, hum]));
    await act("Made-up hum").click();
    await dialog.locator("button[data-action=ok]").click();
    await expect.poll(async () => [await malus("foe"), await malus("ally"), await malus("other")]).toEqual([23, 1, 1]);
    await expect(cards("With Captain, Third, who paid 1 each")).toHaveCount(1);
    await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).effects.some((/** @type {any} */ e) => e.getFlag("sots-extras", "effect") === "dazed"), got.actors.hero)).toBe(true);
    await gm.screenshot({ path: `${SHOTS}/hum.png` });

    // the next round knows nothing of the second turn, and its use is back
    await gm.evaluate((id) => /** @type {any} */ (game).combats.get(id).nextRound(), got.combat);
    await expect.poll(() => gm.evaluate(([c, id]) => /** @type {any} */ (game).combats.get(c).combatants.get(id).system.passingTurnsRemaining, /** @type {const} */ ([got.combat, got.turns.foe]))).toBe(1);
  } finally {
    await strikeFight(gm, player, got);
  }
});

test("a test made again each round, until a failure knocks out", { tag: ["@core.165.1.2", "@core.189.7"] }, async ({ gm, player }) => {
  test.setTimeout(180_000);
  fs.mkdirSync(SHOTS, { recursive: true });
  const sting = (/** @type {string} */ name, /** @type {number} */ n) => special(name, { cost: 1, does: [{ stat: "testHealth", n, lasts: "once" }, { stat: "testRounds", n: 3 }, { stat: "failOut" }] });
  const got = await stageFight(gm, player, "sots-extras sting", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Warfare: 6, Health: 10, Morale: 8 }, system: { stats: { hitThreshold: 4, moraleThreshold: 3, armor: 0, grit: 0 } } },
    foe("foe", "Haunt", [sting("Made-up nettle", 1), sting("Made-up sting", 40)]),
  ]);
  const act = (/** @type {string} */ name) => gm.locator("#sots-extras-carousel .is-card .sots-foe-card [data-action=special]", { hasText: name });
  const asked = (/** @type {any} */ page, /** @type {string} */ name) => page.locator("#sidebar #chat .chat-message", { has: page.locator(".sots-special-test"), hasText: name });
  const hero = () => gm.evaluate((u) => {
    const a = /** @type {any} */ (globalThis).fromUuidSync(u).actor;
    return { out: a.statuses.has("unconscious"), on: a.effects.map((/** @type {any} */ e) => e.name) };
  }, got.tokens.hero);
  const turn = () => gm.evaluate(([combat, who]) => import(new URL("/modules/sots-extras/scripts/rules/initiative.mjs", location.href).href).then(({ giveTurn }) => giveTurn(/** @type {any} */ (game).combats.get(combat), who)), /** @type {const} */ ([got.combat, got.turns.foe]));
  const next = () => gm.evaluate((id) => /** @type {any} */ (game).combats.get(id).nextRound(), got.combat);
  const answer = async (/** @type {string} */ name) => {
    await asked(player, name).last().locator("[data-sots-special]").click();
  };
  try {
    await turn();
    await act("Made-up nettle").click();
    for (const n of [1, 2, 3]) {
      await expect(asked(player, "Made-up nettle")).toHaveCount(n);
      await answer("Made-up nettle");
      await expect(asked(gm, "Made-up nettle").last()).toContainText("Resists Made-up nettle");
      expect((await hero()).on.includes("Made-up nettle")).toBe(n < 3);
      await next();
    }
    // three in all, and no fourth
    await expect.poll(async () => (await hero()).on).toEqual([]);
    await expect(asked(player, "Made-up nettle")).toHaveCount(3);
    await turn();
    await act("Made-up sting").click();
    await answer("Made-up sting");
    await expect(asked(gm, "Made-up sting").last()).toContainText("drops unconscious");
    await expect.poll(async () => {
      const { out, on } = await hero();
      return [out, on.includes("Made-up sting")];
    }).toEqual([true, false]);
    await gm.screenshot({ path: `${SHOTS}/sting.png` });
    await next();
    await expect(asked(player, "Made-up sting")).toHaveCount(1);
  } finally {
    await strikeFight(gm, player, got);
  }
});

test("every row of a special's list is typed in its own window", async ({ gm }) => {
  const id = await gm.evaluate(async () => {
    const i = await /** @type {any} */ (foundry).documents.Item.create({ name: "Made-up special", type: "sots-extras.ability", system: { kind: "special" } });
    await i.sheet.render({ force: true });
    return i.id;
  });
  const held = () => gm.evaluate((x) => /** @type {any} */ (game).items.get(x).toObject().system, id);
  const win = gm.locator(".sots-ability-sheet");
  try {
    await penOn(win);
    const kinds = await gm.evaluate(async () => (await import(new URL("/modules/sots-extras/scripts/rules/does-math.mjs", location.href).href)).DOES);
    for (const [i, stat] of kinds.entries()) {
      await win.locator("[data-action=addDoes]").click();
      await win.locator(`[data-does="${i}"] [data-does-field=stat]`).selectOption(stat);
      await expect.poll(async () => (await held()).does[i]?.stat).toBe(stat);
      const n = win.locator(`[data-does="${i}"] [data-does-field=n]`);
      if (!(await n.count())) continue;
      await n.fill(String(i + 1));
      await n.press("Tab");
      await expect.poll(async () => (await held()).does[i].n).toBe(i + 1);
    }
    await win.locator("[data-cost]").fill("");
    await win.locator("[data-cost]").press("Tab");
    await expect.poll(async () => (await held()).asks).toBe(true);
    // a cost typed beside the tick is where the asking starts
    await expect(win.locator("[data-asks]")).toBeChecked();
    await win.locator("[data-cost]").fill("3");
    await win.locator("[data-cost]").press("Tab");
    await expect.poll(async () => {
      const s = await held();
      return [s.cost, s.asks];
    }).toEqual([3, true]);
    await expect(win.locator("[data-cost]")).toHaveValue("3");
    await win.locator("[name='system.orCost']").fill("6");
    await win.locator("[name='system.orCost']").press("Tab");
    await win.locator("[data-uses-field=most]").fill("3");
    await win.locator("[data-uses-field=most]").press("Tab");
    await win.locator("[data-uses-field=back]").selectOption("scene");
    await expect.poll(async () => {
      const s = await held();
      return [s.orCost, s.uses];
    }).toEqual([6, { most: 3, back: "scene" }]);
    await win.locator("[data-action=uses]").nth(2).click();
    await expect(win.locator(".sots-use-dots .sots-pip:not(.is-used)")).toHaveCount(2);
    await win.evaluate((el) => {
      el.scrollIntoView();
    });
    await gm.screenshot({ path: `${SHOTS}/window.png` });
    // a row dragged by its handle goes where it is dropped, and one taken out is gone
    await win.locator('[data-does="1"] .sots-does-handle').dragTo(win.locator('[data-does="0"]'));
    await expect.poll(async () => (await held()).does.slice(0, 2).map((/** @type {any} */ d) => d.stat)).toEqual([kinds[1], kinds[0]]);
    for (let n = kinds.length; n > 0; n--) {
      await win.locator("[data-action=removeDoes]").first().click();
      await expect(win.locator(".sots-does-row")).toHaveCount(n - 1);
    }
    expect((await held()).does).toEqual([]);
  } finally {
    await gm.evaluate(async (x) => {
      const i = /** @type {any} */ (game).items.get(x);
      await i.sheet.close();
      await i.delete();
    }, id);
  }
});

test("a foe lends an ally Armor for a while, and a place makes every loss of Morale worse", { tag: ["@btl.73.31", "@btl.100.5"] }, async ({ gm, player }) => {
  test.setTimeout(120_000);
  fs.mkdirSync(SHOTS, { recursive: true });
  const got = await stageFight(gm, player, "sots-extras special lends", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Warfare: 6, Health: 10, Morale: 8 }, system: { stats: { hitThreshold: 4, moraleThreshold: 3, armor: 0, grit: 0 } } },
    foe("foe", "Haunt", [special("Made-up shell", { does: [{ stat: "giveArmor", n: 6, lasts: "next" }] })]),
    foe("ally", "Captain", []),
  ]);
  const card = gm.locator("#sots-extras-carousel .is-card .sots-foe-card");
  const dialog = gm.locator(".application.sots-roll-dialog").last();
  const last = (/** @type {string} */ text) => gm.locator("#sidebar #chat .chat-message", { hasText: text }).last();
  const now = (/** @type {string} */ key) => gm.evaluate((u) => {
    const a = /** @type {any} */ (globalThis).fromUuidSync(u).actor;
    return a.flags["sots-extras"]?.now ?? {};
  }, got.tokens[key]);
  try {
    await gm.evaluate(([combat, turn]) => import(new URL("/modules/sots-extras/scripts/rules/initiative.mjs", location.href).href).then(({ giveTurn }) => giveTurn(/** @type {any} */ (game).combats.get(combat), turn)), /** @type {const} */ ([got.combat, got.turns.foe]));
    await card.locator("[data-action=special]", { hasText: "Made-up shell" }).click();
    await expect(dialog.locator("[name=whom] option")).toHaveText(["Captain"]);
    await dialog.locator("button[data-action=ok]").click();
    await expect.poll(async () => (await now("ally")).armor).toBe(6);
    expect((await now("foe")).armor).toBeUndefined();
    await expect(last("Made-up shell")).toContainText("Captain: Armor of at least 6.");
    await gm.screenshot({ path: `${SHOTS}/lent.png` });
    // it holds through the round after this one
    const round = () => gm.evaluate((id) => /** @type {any} */ (game).combats.get(id).nextRound(), got.combat);
    await round();
    await gm.waitForTimeout(500);
    expect((await now("ally")).armor).toBe(6);
    await round();
    await expect.poll(async () => (await now("ally")).armor).toBeUndefined();

    // the place: 2 more on a loss of Morale, none on a loss of Health
    const morale = () => gm.evaluate((u) => {
      const a = /** @type {any} */ (globalThis).fromUuidSync(u).actor;
      return a.items.getName("Morale").system.pool;
    }, got.tokens.hero);
    const before = await morale();
    await gm.evaluate(async (u) => {
      const load = (/** @type {string} */ path) => import(new URL(`/modules/sots-extras/scripts/${path}`, location.href).href);
      const [{ putOn }, { rollDamage }] = await Promise.all([load("rules/effects.mjs"), load("sheet/rolls.mjs")]);
      const who = /** @type {any} */ (globalThis).fromUuidSync(u);
      await putOn(who.actor, { id: "made-up-place", name: "Made-up place", icon: "", stat: "moreMorale", how: "add", n: 2, lasts: "scene" });
      for (const track of ["morale", "health"]) await rollDamage({ actor: who.actor, name: `Made-up ${track}`, ability: "", fixed: 3, tracks: [track], targets: [{ uuid: u, name: who.name }], board: false });
    }, got.tokens.hero);
    await last("Made-up morale").locator("[data-sots-apply=morale]").click();
    await expect.poll(morale).toBe(before - 5);
    await gm.screenshot({ path: `${SHOTS}/place.png` });
    await last("Made-up health").locator("[data-sots-apply=health]").click();
    await expect(last("Made-up health").locator(".sots-card-done")).toContainText("3");
  } finally {
    await strikeFight(gm, player, got);
  }
});
