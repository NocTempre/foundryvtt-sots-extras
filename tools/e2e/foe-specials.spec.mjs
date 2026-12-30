/**
 * What a foe's special does while it holds, put on by hand from the foe's
 * card: more Stealth, more Armor ignored, more Warfare damage, no Health lost,
 * and one that falls only when both its tracks are out; and a special that has
 * its attack roll for each hero, for the round it is paid for. A player's page is not
 * shown what is in effect on a foe while the GM keeps it back. What it made is deleted after.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { aimAt, stageFight, strikeFight } from "./fight-stage.mjs";

const SHOTS = "aia-tmp/shots/foe-specials";

test("what is in effect on a foe counts where the book says", { tag: ["@core.160.6", "@core.163.1", "@core.164.1.4"] }, async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const got = await stageFight(gm, player, "sots-extras foe specials", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Warfare: 6, Health: 10, Morale: 8 }, system: { stats: { hitThreshold: 3, moraleThreshold: 3, armor: 4, grit: 1 } } },
    { key: "foe", name: "Haunt", type: "npc", system: { stats: { hitThreshold: 3, armor: 0, moraleThreshold: 3, grit: 0, alertness: 0, stealth: 1 }, resources: { health: { min: 0, value: 6, max: 6 }, morale: { min: 0, value: 6, max: 6 } } },
      flags: { "sots-extras": { foe: { locked: true, refresh: 1, pools: [{ id: "m", name: "Malus", value: 9, max: 9 }] } } },
      items: [{ name: "Claw", type: "sots-extras.ability", system: { kind: "attack", ability: "warfare", bonus: 9, tracks: ["health"], damage: { modifier: 1, fixed: 0 } } }] },
  ]);
  try {
    await gm.evaluate(([combat, turn]) => import(new URL("/modules/sots-extras/scripts/rules/initiative.mjs", location.href).href).then(({ giveTurn }) => giveTurn(/** @type {any} */ (game).combats.get(combat), turn)), /** @type {const} */ ([got.combat, got.turns.foe]));
    const card = gm.locator("#sots-extras-carousel .is-card .sots-foe-card");
    await expect(card.locator(".sots-foe-live.is-up")).toBeVisible();
    const put = async (/** @type {string} */ label, /** @type {string} */ stat, /** @type {number|null} */ n, how = "add") => {
      await card.locator("[data-add-effect]").selectOption({ label: "Custom" });
      const form = gm.locator("dialog.sots-roll-dialog, .application.sots-roll-dialog").last();
      await form.locator("[name=label]").fill(label);
      await form.locator("[name=stat]").selectOption(stat);
      if (n !== null) {
        await form.locator("[name=how]").selectOption(how);
        await form.locator("[name=n]").fill(String(n));
      }
      await form.locator("[name=lasts]").selectOption("removed");
      await form.locator("button[data-action=ok]").click();
      await expect(card.locator(".sots-effect", { hasText: label })).toBeVisible();
    };
    const end = (/** @type {string} */ label) => card.locator(".sots-effect", { hasText: label }).locator("[data-action=endEffect]").click();
    const foot = card.locator(".sots-foe-foot");
    await expect(foot).toContainText("Stealth +1");
    await put("Made-up mask", "stealth", 3);
    await expect(foot).toContainText("Stealth +4");
    await put("Made-up hide", "armor", 5, "least");
    await expect(card.locator("[data-stat=armor]")).toHaveText("5");
    await put("Made-up edge", "pierceArmor", 3);
    await put("Made-up strength", "damage", 2);

    // the foe's hit ignores 3 of the hero's 4 Armor, and does 2 more
    await gm.evaluate((u) => {
      for (const x of [.../** @type {any} */ (game).user.targets]) x.setTarget(false, { releaseOthers: false });
      /** @type {any} */ (globalThis).fromUuidSync(u).object.setTarget(true);
    }, got.tokens.hero);
    await card.locator("[data-action=attack]", { hasText: "Claw" }).click();
    const hit = gm.locator("#sidebar #chat .chat-message", { hasText: "Claw" }).last();
    await expect(hit).toContainText(/− Armor 1\)/u);
    const kept = await gm.evaluate(() => {
      const c = /** @type {any} */ (game).messages.contents.findLast((/** @type {any} */ m) => m.getFlag("sots-extras", "card")?.kind === "attack").getFlag("sots-extras", "card");
      return { tags: c.route?.tags, modifier: c.modifier };
    });
    expect(kept).toEqual({ tags: ["Armor-piercing 3"], modifier: 3 });
    // ended before it is applied, the hit still ignores what it did when it was made
    await end("Made-up edge");
    await expect(hit).toContainText(/− Armor 1\)/u);
    await gm.screenshot({ path: `${SHOTS}/gm-hit.png` });

    // nothing takes its Health
    await end("Made-up hide");
    await put("Made-up mist", "untouched", null);
    await player.evaluate(async (u) => {
      const { rollDamage } = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
      const hero = /** @type {any} */ (game).actors.find((/** @type {any} */ a) => a.isOwner && a.type === "pc");
      await rollDamage({ actor: hero, name: "Made-up blow", ability: "warfare", fixed: 4, tracks: ["health"], targets: [{ uuid: u, name: "Haunt" }], board: false });
    }, got.tokens.foe);
    const blow = gm.locator("#sidebar #chat .chat-message", { hasText: "Made-up blow" }).last();
    await expect(blow).toContainText("nothing takes its Health now");
    await blow.locator("[data-sots-apply=health]").click();
    const foe = () => gm.evaluate(([u, c, t]) => {
      const a = /** @type {any} */ (globalThis).fromUuidSync(u).actor;
      return { health: a.system.resources.health.value, out: /** @type {any} */ (game).combats.get(c).combatants.get(t).isDefeated };
    }, /** @type {const} */ ([got.tokens.foe, got.combat, got.turns.foe]));
    await expect(blow.locator(".sots-card-done")).toBeVisible();
    expect(await foe()).toEqual({ health: 6, out: false });

    // one that lingers falls only with both tracks out; without it, one is enough
    await put("Made-up unlife", "linger", null);
    const type = async (/** @type {string} */ track, /** @type {number} */ n) => {
      const f = card.locator(`[data-what=${track}] [data-track-value]`);
      await f.fill(String(n));
      await f.press("Tab");
    };
    await type("health", 0);
    await expect.poll(async () => (await foe()).health).toBe(0);
    await gm.waitForTimeout(800);
    expect((await foe()).out).toBe(false);
    await gm.screenshot({ path: `${SHOTS}/gm-linger.png` });
    // a player is told none of it, as the GM's setting starts out
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "foeSeen", "tracks"));
    await expect(player.locator("#sots-extras-carousel", { hasText: "Made-up" })).toHaveCount(0);
    await expect(player.locator("#sots-extras-carousel .is-card .sots-carousel-effects")).toHaveCount(0);
    await player.screenshot({ path: `${SHOTS}/player.png` });
    await type("morale", 0);
    await expect.poll(async () => (await foe()).out).toBe(true);
    await type("morale", 2);
    await expect.poll(async () => (await foe()).out).toBe(false);
    await end("Made-up unlife");
    await expect.poll(async () => (await foe()).out).toBe(true);
  } finally {
    await strikeFight(gm, player, got);
  }
});

test("a special has the attack roll for each hero, and any other makes one roll", { tag: ["@core.165.1"] }, async ({ gm, player }) => {
  const stats = { hitThreshold: 3, moraleThreshold: 3, armor: 0, grit: 0 };
  const got = await stageFight(gm, player, "sots-extras foe strikes all", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Health: 10, Morale: 8 }, system: { stats } },
    { key: "second", name: "Second", type: "pc", abilities: { Health: 10, Morale: 8 }, system: { stats: { ...stats, hitThreshold: 4 } } },
    { key: "foe", name: "Haunt", type: "npc", system: { stats: { ...stats, alertness: 0, stealth: 0 }, resources: { health: { min: 0, value: 6, max: 6 }, morale: { min: 0, value: 6, max: 6 } } },
      flags: { "sots-extras": { foe: { locked: true, refresh: 1, pools: [{ id: "m", name: "Malus", value: 9, max: 9 }] } } },
      items: [
        { name: "Claw", type: "sots-extras.ability", system: { kind: "attack", ability: "warfare", bonus: 9, tracks: ["health"], damage: { modifier: 0, fixed: 3 } } },
        { name: "Made-up whirl", type: "sots-extras.ability", system: { kind: "special", pool: "m", cost: 6 } },
      ] },
  ]);
  try {
    await gm.evaluate(([combat, turn]) => import(new URL("/modules/sots-extras/scripts/rules/initiative.mjs", location.href).href).then(({ giveTurn }) => giveTurn(/** @type {any} */ (game).combats.get(combat), turn)), /** @type {const} */ ([got.combat, got.turns.foe]));
    const card = gm.locator("#sots-extras-carousel .is-card .sots-foe-card");
    await expect(card.locator(".sots-foe-live.is-up")).toBeVisible();
    const boards = gm.locator(".sots-roll-dialog");
    const claw = card.locator("[data-action=attack]", { hasText: "Claw" });
    const cards = () => gm.evaluate(() => /** @type {any} */ (game).messages.contents.filter((/** @type {any} */ m) => m.getFlag("sots-extras", "card")?.name === "Claw").map((/** @type {any} */ m) => ({ id: m.id, dice: m.rolls[0].dice.length, at: m.getFlag("sots-extras", "card").targets.map((/** @type {any} */ x) => x.name) })));
    const health = () => gm.evaluate((ids) => ids.map((id) => /** @type {any} */ (globalThis).fromUuidSync(id).actor.items.getName("Health").system.pool), [got.tokens.hero, got.tokens.second]);
    const malus = () => gm.evaluate((u) => /** @type {any} */ (globalThis).fromUuidSync(u).actor.getFlag("sots-extras", "foe").pools[0].value, got.tokens.foe);
    const aimBoth = () => gm.evaluate((ids) => {
      for (const x of /** @type {any} */ (globalThis).canvas.tokens.placeables) x.setTarget(ids.includes(x.document.uuid), { releaseOthers: false });
    }, [got.tokens.hero, got.tokens.second]);
    await aimAt(gm, got.tokens.hero);
    await aimBoth();

    // without it, one roll for both
    await claw.click();
    await expect.poll(async () => (await cards()).map((x) => x.at)).toEqual([["Hero", "Second"]]);

    // the GM writes it on the special by hand
    await gm.evaluate((u) => {
      /** @type {any} */ (globalThis).fromUuidSync(u).actor.items.getName("Made-up whirl").sheet.render(true);
    }, got.tokens.foe);
    const sheet = gm.locator(".application", { hasText: "Something it does" }).last();
    await sheet.getByText("Something it does").click();
    const row = sheet.locator("select", { has: gm.locator("option[value=apart]") }).last();
    await row.selectOption("apart");
    await expect.poll(() => gm.evaluate((u) => /** @type {any} */ (globalThis).fromUuidSync(u).actor.items.getName("Made-up whirl").system.does?.map((/** @type {any} */ d) => [d.stat, d.lasts]), got.tokens.foe)).toEqual([["apart", "round"]]);
    await gm.screenshot({ path: `${SHOTS}/apart-sheet.png` });
    await gm.evaluate((u) => /** @type {any} */ (globalThis).fromUuidSync(u).actor.items.getName("Made-up whirl").sheet.close(), got.tokens.foe);

    // used, it costs what it says, and one click rolls for each
    await card.locator("[data-action=special]", { hasText: "Made-up whirl" }).click();
    await expect.poll(malus).toBe(3);
    await claw.click();
    await expect.poll(async () => (await cards()).slice(1).map((x) => [x.dice, x.at])).toEqual([[1, ["Hero"]], [1, ["Second"]]]);
    await gm.screenshot({ path: `${SHOTS}/apart-cards.png` });

    // one hero's damage, and its Undo, leave the other's alone
    const [one, two] = (await cards()).slice(1).map((x) => gm.locator(`#sidebar .chat-message[data-message-id="${x.id}"]`));
    await one.locator("[data-sots-apply=health]").click();
    await expect.poll(health).toEqual([7, 10]);
    await two.locator("[data-sots-apply=health]").click();
    await expect.poll(health).toEqual([7, 7]);
    await one.getByRole("button", { name: "Undo" }).click();
    await expect.poll(health).toEqual([10, 7]);
    await expect(two.locator(".sots-card-done")).toBeVisible();

    // asked for, a board for each with that hero's own Threshold; one closed skips that hero alone
    await claw.click({ button: "right" });
    await expect(boards).toContainText("Hero");
    await expect(boards.locator("[name=difficulty]")).toHaveValue("3");
    await boards.locator("[data-action=close]").click();
    await expect(boards).toContainText("Second");
    await expect(boards.locator("[name=difficulty]")).toHaveValue("4");
    await gm.screenshot({ path: `${SHOTS}/apart-board.png` });
    await boards.locator("button[data-action=ok]").click();
    await expect.poll(async () => (await cards()).slice(3).map((x) => x.at)).toEqual([["Second"]]);

    // over with the round
    await gm.evaluate((id) => /** @type {any} */ (game).combats.get(id).nextRound(), got.combat);
    await expect.poll(() => gm.evaluate((u) => /** @type {any} */ (globalThis).fromUuidSync(u).actor.flags["sots-extras"]?.now?.apart ?? false, got.tokens.foe)).toBe(false);
  } finally {
    await strikeFight(gm, player, got);
  }
});

test("two spends of one pool at once take what is there, and each Undo gives back its own", async ({ gm, player }) => {
  const got = await stageFight(gm, player, "sots-extras foe pool", [
    { key: "foe", name: "Haunt", type: "npc", flags: { "sots-extras": { foe: { locked: true, refresh: 1, pools: [{ id: "m", name: "Malus", value: 9, max: 9 }, { id: "w", name: "Warfare", value: 2, max: 4 }] } } } },
  ]);
  try {
    const out = await gm.evaluate(async (u) => {
      const at = (/** @type {string} */ file) => import(new URL(`/modules/sots-extras/scripts/rules/${file}`, location.href).href);
      const [{ spendMalus, spendPool, fillPool, setPool }, { revert }] = await Promise.all([at("malus.mjs"), at("undo.mjs")]);
      const foe = /** @type {any} */ (globalThis).fromUuidSync(u).actor;
      const now = () => foe.getFlag("sots-extras", "foe").pools.map((/** @type {any} */ p) => p.value);
      const back = (/** @type {any} */ x) => revert({ changes: x.changes, made: [], ended: [], tokens: null });
      const [one, two, other] = await Promise.all([spendMalus(foe, 6), spendMalus(foe, 6), spendPool(foe, "w", 1)]);
      const seen = [[one.n, two.n, other.n], now()];
      await back(two);
      seen.push(now());
      await back(one);
      seen.push(now());
      await fillPool(foe, "w", 9);
      seen.push(now());
      await setPool(foe, "w", 7);
      seen.push(now());
      return [...seen, (await spendPool(foe, "gone", 2)).n];
    }, got.tokens.foe);
    expect(out).toEqual([[6, 3, 1], [0, 1], [3, 1], [9, 1], [9, 4], [9, 7], 0]);
  } finally {
    await strikeFight(gm, player, got);
  }
});
