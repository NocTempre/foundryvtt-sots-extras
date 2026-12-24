/**
 * The foe's card, on its sheet and in the fight, at the smallest screen
 * Foundry allows: what the GM plays from it, what Edit turns into fields, and
 * what a player sees of it under each choice of the GM's setting. What it made
 * is deleted after.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";

const SHOTS = "aia-tmp/shots/foe-card";
const attack = (/** @type {string} */ name) => ({ name, type: "sots-extras.ability", system: { kind: "attack", ability: "warfare", bonus: 2, tracks: ["health"], damage: { modifier: 1, fixed: 0 }, note: "a made-up blade" } });
const special = (/** @type {string} */ name, /** @type {number} */ cost) => ({ name, type: "sots-extras.ability", system: { kind: "special", cost, pool: "m", note: `what ${name} does` } });

test("one card plays a foe, edits it, and shows players only what the GM allows", { tag: ["@core.66.1", "@core.158.20", "@lf.3.21"] }, async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const sizes = [gm, player].map((p) => p.viewportSize());
  const was = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "foeSeen"));
  const rules = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"));
  for (const page of [gm, player]) await page.setViewportSize({ width: 1024, height: 768 });
  const got = await stageFight(gm, player, "sots-extras foe card", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Warfare: 6, Health: 10, Morale: 8 } },
    { key: "foe", name: "Dock captain", type: "npc", system: { notes: "A made-up note", stats: { hitThreshold: 4, armor: 2, moraleThreshold: 4, grit: 1, alertness: 1, stealth: -1 }, resources: { health: { min: -5, value: 11, max: 14 }, morale: { min: 0, value: 14, max: 14 } } },
      flags: { "sots-extras": { foe: { locked: true, tagline: "Runs a made-up gang", refresh: 5, pools: [{ id: "m", name: "Dread", value: 17, max: 20 }] } } },
      items: [attack("Cutlass"), attack("Threaten"), special("Call the gang", 3), special("Vanish", 2)] },
  ]);
  const foe = () => gm.evaluate((u) => {
    const a = /** @type {any} */ (globalThis).fromUuidSync(u).actor;
    const f = a.getFlag("sots-extras", "foe");
    return { health: a.system.resources.health.value, dread: f.pools[0].value, given: Boolean(f.refreshed), locked: Boolean(f.locked), hit: a.system.stats.hitThreshold };
  }, got.tokens.foe);
  const fits = (/** @type {import("@playwright/test").Locator} */ card) => card.evaluate((el) => {
    const edge = el.getBoundingClientRect().right;
    return [...el.querySelectorAll("*")].filter((x) => x.getBoundingClientRect().right > edge + 1).map((x) => x.className || x.localName);
  });
  try {
    await gm.evaluate(([combat, turn]) => import(new URL("/modules/sots-extras/scripts/rules/initiative.mjs", location.href).href).then(({ giveTurn }) => giveTurn(/** @type {any} */ (game).combats.get(combat), turn)), /** @type {const} */ ([got.combat, got.turns.foe]));
    const live = gm.locator("#sots-extras-carousel .is-card .sots-foe-card");
    await expect(live.locator(".sots-foe-live.is-up")).toBeVisible();
    await expect(live.locator("[data-stat=armor]")).toHaveText("2");
    // the foot stays on one line
    expect(await live.locator(".sots-foe-foot").evaluate((el) => el.scrollHeight)).toBeLessThan(50);
    await gm.screenshot({ path: `${SHOTS}/gm-turn.png` });
    expect(await fits(live)).toEqual([]);

    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "foeSeen", "tracks"));
    // played from the fight's card: a pip, a number typed, a special paid from the foe's own points
    await live.locator("[data-what=health] [data-action=track][data-n='9']").click();
    await expect.poll(async () => (await foe()).health).toBe(9);
    await live.locator("[data-what=health] [data-track-value]").fill("-2");
    await live.locator("[data-what=health] [data-track-value]").press("Tab");
    await expect.poll(async () => (await foe()).health).toBe(-2);
    await expect(live.locator("[data-what=health] .sots-bubble")).toHaveCount(2);
    await live.locator("[data-action=special]", { hasText: "Call the gang" }).click();
    await expect.poll(async () => (await foe()).dread).toBe(14);
    // players hear its name; its cost, its pool and what it does are the GM's
    await expect(gm.locator("#chat .chat-message").last()).toContainText("Call the gang: 3 from Dread");
    await expect(player.locator("#chat .chat-message").last()).toContainText("uses Call the gang.");
    await expect(player.locator("#chat .chat-message", { hasText: /Dread|what Call the gang does/u })).toHaveCount(0);

    // one that takes a set number of points offers it on each hero in the fight, less their Grit; the GM's click says who loses them
    const takes = (/** @type {any} */ system) => gm.evaluate(([u, s]) => /** @type {any} */ (globalThis).fromUuidSync(u).actor.items.getName("Vanish").update({ system: s }), /** @type {const} */ ([got.tokens.foe, system]));
    await takes({ cost: 0, tracks: ["morale"], damage: { fixed: 3 } });
    await live.locator("[data-action=special]", { hasText: "Vanish" }).click();
    const lost = gm.locator("#chat .chat-message").last();
    await expect(lost).toContainText("Damage: Vanish");
    await expect(lost.locator(".sots-card-target")).toHaveCount(1);
    await lost.locator(".sots-card-target button").first().click();
    await expect.poll(() => gm.evaluate((u) => /** @type {any} */ (globalThis).fromUuidSync(u).actor.system.resources.morale.value, got.tokens.hero)).toBe(5);
    await gm.screenshot({ path: `${SHOTS}/special-takes.png` });
    await takes({ cost: 2, tracks: [], damage: { fixed: 0 } });

    // its own points spend as an Investigative Ability's: a click for one, a right click for the window
    const row = live.locator("[data-action=spend]");
    const [general, investigative] = [1, 2];
    await gm.evaluate(([g, i]) => {
      const s = /** @type {any} */ (game).settings;
      return s.set("sots-extras", "rules", { ...s.get("sots-extras", "rules"), malusGeneral: g, malusInvestigative: i });
    }, /** @type {const} */ ([general, investigative]));
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "foeSeen", "tracks"));
    await row.click();
    await expect.poll(async () => (await foe()).dread).toBe(13);
    const line = gm.locator("#chat .chat-message").last();
    await expect(line).toContainText("spends 1 Dread for 1 General point");
    // the GM alone is told, while players may not see the points
    await expect(player.locator("#chat .chat-message", { hasText: "1 General point" })).toHaveCount(0);
    await line.locator(".sots-band-card button").click();
    await expect.poll(async () => (await foe()).dread).toBe(14);
    await row.click({ button: "right" });
    const board = gm.locator(".sots-roll-dialog");
    await board.locator("[name=spend]").fill("7");
    await expect(board.locator("[value=general] + .sots-buys-name")).toContainText(String(Math.floor(7 / general)));
    await expect(board.locator("[value=investigative] + .sots-buys-name")).toContainText(String(Math.floor(7 / investigative)));
    await board.locator("[name=buys][value=investigative]").check({ force: true });
    await board.screenshot({ path: `${SHOTS}/gm-spend.png` });
    await board.locator("[data-action=ok]").click();
    // six of the seven buy something, and the odd one stays in the pool
    await expect.poll(async () => (await foe()).dread).toBe(8);
    await expect(board).toHaveCount(0);
    await row.click({ button: "right" });
    await board.locator("[name=buys][value=investigative]").check({ force: true });
    await board.locator("[data-action=ok]").click();
    await expect(gm.locator("#notifications", { hasText: "1 Dread buys nothing of that" })).toBeVisible();
    expect((await foe()).dread).toBe(8);

    // the eye goes through what players see
    const seen = () => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "foeSeen"));
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "foeSeen", "tracks"));
    for (const next of ["all", "none", "tracks"]) {
      await live.locator("[data-action=seen]").click();
      await expect.poll(seen).toBe(next);
    }
    // its hint does not stay behind on the card
    await gm.mouse.move(2, 2);
    await expect(gm.locator("#tooltip.active")).toHaveCount(0);

    // Edit opens the foe's window with its fields; let go, the same places play
    await live.locator("[data-action=toggleLock]").click();
    const sheet = gm.locator(".sots-foe");
    await expect(sheet.locator("[name='system.stats.hitThreshold']")).toHaveValue("4");
    await gm.mouse.move(2, 2);
    await sheet.screenshot({ path: `${SHOTS}/gm-edit.png` });
    expect(await fits(sheet.locator(".sots-foe-card"))).toEqual([]);
    await sheet.locator("[name='system.stats.hitThreshold']").fill("5");
    await sheet.locator("[name='system.stats.hitThreshold']").press("Tab");
    await expect.poll(async () => (await foe()).hit).toBe(5);
    await sheet.locator("[data-action=toggleLock]").click();
    await expect(sheet.locator("[data-stat=hitThreshold]")).toHaveText("5");
    await expect(sheet.locator("[name^='system.']")).toHaveCount(0);
    await sheet.screenshot({ path: `${SHOTS}/gm-sheet.png` });
    expect(await fits(sheet.locator(".sots-foe-card"))).toEqual([]);
    // the notes open under it
    await sheet.locator("[data-action=notes]").click();
    await expect(sheet.locator("[name='system.notes']")).toHaveValue("A made-up note");
    // Defeat gives its tokens, once, and takes them back
    await sheet.locator(".sots-foe-defeat").click();
    await expect.poll(async () => (await foe()).given).toBe(true);
    await sheet.locator(".sots-foe-defeat.is-given").click();
    await expect.poll(async () => (await foe()).given).toBe(false);
    await gm.evaluate((u) => /** @type {any} */ (globalThis).fromUuidSync(u).actor.sheet.close(), got.tokens.foe);

    // the player's seat: Health and Morale, then everything, then nothing but who it is
    const theirs = player.locator("#sots-extras-carousel .is-card .sots-foe-card");
    const see = (/** @type {string} */ v) => gm.evaluate((x) => /** @type {any} */ (game).settings.set("sots-extras", "foeSeen", x), v);
    const rows = theirs.locator(".sots-foe-row");
    for (const [v, n, more] of /** @type {const} */ ([["tracks", 2, false], ["all", 3, true], ["none", 0, false]])) {
      await see(v);
      await expect(rows).toHaveCount(n);
      await expect(theirs.locator(".sots-statbox")).toHaveCount(more ? 1 : 0);
      await expect(theirs.locator("[data-action=special]")).toHaveCount(more ? 2 : 0);
      await expect(theirs.locator("button:enabled, input:enabled, select:enabled").filter({ visible: true })).toHaveCount(0);
      if (!more) expect(await theirs.innerHTML()).not.toMatch(/Dread|Cutlass|Vanish|made-up/u);
      await player.screenshot({ path: `${SHOTS}/player-${v}.png` });
    }

    // on the hero's turn the foe is a small card: a numbered token for each pool, the box, and the GM's skull
    await gm.evaluate(([combat, turn]) => import(new URL("/modules/sots-extras/scripts/rules/initiative.mjs", location.href).href).then(({ giveTurn }) => giveTurn(/** @type {any} */ (game).combats.get(combat), turn, true)), /** @type {const} */ ([got.combat, got.turns.hero]));
    const small = (/** @type {import("@playwright/test").Page} */ p) => p.locator("#sots-extras-carousel .is-foe:not(.is-card)");
    for (const [v, tokens] of /** @type {const} */ ([["none", []], ["tracks", ["-2", "14"]]])) {
      await see(v);
      await expect(small(player).locator(".sots-marks .sots-coin")).toHaveText([...tokens]);
      await expect(small(player).locator(".sots-marks-box, .sots-foe-defeat")).toHaveCount(0);
    }
    await expect(small(gm).locator(".sots-marks .sots-coin")).toHaveText(["-2", "14", "8"]);
    await expect(small(gm).locator(".sots-marks-box output")).toHaveText(["5", "2", "4", "1"]);
    await expect(small(gm).locator(".sots-foe-defeat")).toBeVisible();
    // it stands on the screen whole, clear of Foundry's own tabs
    for (const page of [gm, player]) {
      expect(await page.evaluate(() => {
        const right = (/** @type {string} */ q) => /** @type {Element} */ (document.querySelector(q)).getBoundingClientRect();
        return right("#sots-extras-carousel .is-foe:not(.is-card)").right <= right("#sidebar").left;
      })).toBe(true);
    }
    await gm.screenshot({ path: `${SHOTS}/gm-small.png` });
    await player.screenshot({ path: `${SHOTS}/player-small.png` });
  } finally {
    await gm.evaluate((v) => /** @type {any} */ (game).settings.set("sots-extras", "rules", v), rules);
    await gm.evaluate((v) => /** @type {any} */ (game).settings.set("sots-extras", "foeSeen", v), was);
    await gm.evaluate((u) => /** @type {any} */ (globalThis).fromUuidSync(u)?.actor?.sheet?.close(), got.tokens.foe);
    await strikeFight(gm, player, got);
    for (const [i, page] of [gm, player].entries()) if (sizes[i]) await page.setViewportSize(/** @type {any} */ (sizes[i]));
  }
});
