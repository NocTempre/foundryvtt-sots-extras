/**
 * What a maneuver leaves its target with, from the pick on the board to the
 * test that ends it, and what a point does to the rolls after it: foes put
 * off their aim, the party's next Stealth test, a patient's next test to
 * resist, and the damage of an attack from hiding. Invented names and numbers;
 * all it made is deleted.
 */
import fs from "node:fs";
import { bring, expect, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";
import { asParty } from "./made.mjs";

const SHOTS = "aia-tmp/shots/maneuver";
const RULES = { maneuverLoss: 2, maneuverDaze: 4, hiddenDamage: 3, spendStealth: 5, spendCure: 4, tacticsLoss: 2 };

test("a maneuver leaves something behind, and points change the rolls after them", { tag: ["@core.28.7", "@core.30.7", "@core.32.5", "@core.73.3", "@core.74.1", "@core.74.3", "@core.74.10", "@lf.5.36"] }, async ({ gm, player }) => {
  test.setTimeout(240_000);
  fs.mkdirSync(SHOTS, { recursive: true });
  const ids = await stageFight(gm, player, "sots-extras maneuver check", [
    { key: "hero", name: "Mira", type: "pc", own: true, abilities: { "Warfare": 8, "Athletics": 12, "Stealth": 6, "Skulduggery": 2, "Prophecy": 2, "Leechcraft": 2, "Tactics of Death": 2, "Health": 12 } },
    { key: "pal", name: "Oren", type: "pc", own: true, abilities: { Stealth: 6, Health: 12 } },
    { key: "foe", name: "Bruiser", type: "npc", system: { stats: { hitThreshold: 3 }, resources: { health: { min: -12, value: 30, max: 30 } } } },
  ]);
  let leave = () => Promise.resolve();
  try {
    leave = await asParty(gm, [ids.actors.hero, ids.actors.pal]);
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), RULES);
    const dialog = player.locator(".sots-roll-dialog");
    const on = (/** @type {string} */ who) => gm.evaluate((uuid) => {
      const d = /** @type {any} */ (foundry).utils.fromUuidSync(uuid);
      return [...(d.actor ?? d).effects].map((e) => String(e.getFlag("sots-extras", "effect") ?? "")).filter(Boolean).sort((x, y) => (x < y ? -1 : Number(x > y)));
    }, who === "foe" ? ids.tokens.foe : `Actor.${ids.actors[who]}`);
    const go = async () => {
      await dialog.locator("button[data-action=ok]").click();
      await expect(dialog).toHaveCount(0);
    };
    const nextRound = () => gm.evaluate((id) => /** @type {any} */ (game).combats.get(id).nextRound(), ids.combat);

    /** the foe's maneuver at the hero, accepted from its card */
    const leaves = async (/** @type {string} */ what, bonus = 10) => {
      await gm.evaluate(async ([id, uuid, bonus]) => {
        const { rollFoeAttack } = await import(new URL("/modules/sots-extras/scripts/sheet/foe-rolls.mjs", location.href).href);
        for (const x of /** @type {any} */ (globalThis).canvas.tokens.placeables) x.setTarget(x.document.uuid === uuid, { releaseOthers: false });
        void rollFoeAttack({ board: true, actor: /** @type {any} */ (game).actors.get(id), name: "Grab", ability: "warfare", bonus, tracks: ["health"], dodgeable: false });
      }, /** @type {const} */ ([ids.actors.foe, ids.tokens.hero, bonus]));
      const board = gm.locator(".sots-roll-dialog");
      await (await bring(board, "puts")).selectOption(what);
      await board.screenshot({ path: `${SHOTS}/board-${what}.png` });
      await board.locator("button[data-action=ok]").click();
      await expect(board).toHaveCount(0);
      const card = player.locator("#sidebar .chat-message", { has: player.locator("[data-sots-maneuver=accept]") }).last();
      const id = await card.getAttribute("data-message-id");
      await card.locator("[data-sots-maneuver=accept]").click();
      await expect.poll(() => on("hero")).toContain(what);
      return player.locator(`#sidebar .chat-message[data-message-id="${id}"]`);
    };

    // an effect of one's own is reminded of the limit; the book's own needs no reminder
    await gm.evaluate(async (id) => {
      const { rollFoeAttack } = await import(new URL("/modules/sots-extras/scripts/sheet/foe-rolls.mjs", location.href).href);
      void rollFoeAttack({ board: true, actor: /** @type {any} */ (game).actors.get(id), name: "Grab", ability: "warfare", bonus: 1, tracks: ["health"], dodgeable: false });
    }, ids.actors.foe);
    const board = gm.locator(".sots-roll-dialog");
    await (await bring(board, "maneuver")).fill("knocked out cold");
    await expect(board.locator("[data-limits=maneuver]").first()).toContainText("SotS p. 74");
    await board.screenshot({ path: `${SHOTS}/limit.png` });
    await (await bring(board, "maneuver")).fill("");
    await board.locator("[name=puts]").selectOption("prone");
    await expect(board.locator("[data-limits=maneuver]").first()).toBeHidden();
    await board.locator("[data-action=close]").click();
    await expect(board).toHaveCount(0);

    // held until an Athletics test against the maneuver's own Difficulty
    const card = await leaves("held", 6);
    // the card is drawn again once the answer is on it
    await expect(() => card.screenshot({ path: `${SHOTS}/held.png` })).toPass();
    await card.locator("[data-sots-free]").click({ button: "right" });
    await dialog.locator("[name=spend]").fill("12");
    await go();
    // six and a die are at most twelve, and twelve and a die more than that
    await expect.poll(() => on("hero")).not.toContain("held");

    // stunned until the round after this one is over
    await leaves("stunned");
    await nextRound();
    expect(await on("hero")).toContain("stunned");
    await nextRound();
    await expect.poll(() => on("hero")).not.toContain("stunned");

    // a hold on the throat goes when whoever keeps it is hurt
    await leaves("strangled");
    await gm.evaluate(async (uuid) => {
      const { wasHurt } = await import(new URL("/modules/sots-extras/scripts/sheet/maneuver-effects.mjs", location.href).href);
      await wasHurt(/** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor);
    }, ids.tokens.foe);
    await expect.poll(() => on("hero")).not.toContain("strangled");

    const buy = async (/** @type {string} */ name, /** @type {string} */ key, /** @type {(() => Promise<unknown>)|null} */ more = null) => {
      await player.evaluate(async ([id, n]) => {
        const rolls = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
        void rolls.spendInvestigative(/** @type {any} */ (game).actors.get(id).items.getName(n), { board: true });
      }, [ids.actors.hero, name]);
      await dialog.locator(`[name=boost][value=${key}]`).check();
      await more?.();
      await go();
    };
    const tests = (/** @type {string} */ who, /** @type {string} */ name) => player.evaluate(async ([id, n]) => {
      const rolls = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
      void rolls.rollTest(/** @type {any} */ (game).actors.get(id).items.getName(n), { board: true, difficulty: 4 });
    }, [ids.actors[who], name]);

    // two points take twice as much off every foe
    await buy("Tactics of Death", "tactics", async () => {
      await dialog.locator("[name=of]").selectOption({ label: "Warfare" });
      await dialog.locator("[name=spend]").fill("2");
      await expect(dialog.locator("[name=n]")).toHaveValue("4");
    });
    await expect.poll(() => gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.flags["sots-extras"]?.now?.harderFor?.warfare, ids.tokens.foe)).toBe(4);

    // the whole party's next Stealth test, once each
    await buy("Prophecy", "unseen");
    await expect.poll(async () => [(await on("hero")).includes("unseen"), (await on("pal")).includes("unseen")]).toEqual([true, true]);
    await tests("pal", "Stealth");
    await expect(dialog.locator("[name=next]")).toBeChecked();
    await dialog.screenshot({ path: `${SHOTS}/stealth.png` });
    await go();
    await expect.poll(async () => [(await on("hero")).includes("unseen"), (await on("pal")).includes("unseen")]).toEqual([true, false]);

    // an attack from hiding hurts more for each rank
    await gm.evaluate(async (id) => {
      const m = await import(new URL("/modules/sots-extras/scripts/rules/effects.mjs", location.href).href);
      await m.putOn(/** @type {any} */ (game).actors.get(id), m.readyOf("hidden"));
    }, ids.actors.hero);
    await player.evaluate((uuid) => {
      for (const x of /** @type {any} */ (globalThis).canvas.tokens.placeables) x.setTarget(x.document.uuid === uuid, { releaseOthers: false });
    }, ids.tokens.foe);
    await tests("hero", "Warfare");
    await expect(dialog.locator("[name=hiding]")).toBeChecked();
    await expect(dialog.locator("[name=damageModifier]")).toHaveValue("6");
    await dialog.screenshot({ path: `${SHOTS}/hidden.png` });
    await dialog.locator("[data-action=close]").click();
  } finally {
    await leave();
    await strikeFight(gm, player, ids);
  }
  // what the foe had in effect went with its scene: nothing still waits to end it
  expect(await gm.evaluate(() => [.../** @type {any} */ (foundry).documents.ActiveEffect.registry].filter((e) => e.actor?.token).length)).toBe(0);
});
