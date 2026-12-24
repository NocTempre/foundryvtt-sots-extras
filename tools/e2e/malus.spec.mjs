/**
 * A foe's own points on an attack: the pile of tokens a hero's points are
 * spent from, in the foe's colour, each worth what the rules say.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";

const SHOTS = `${process.env.E2E_SHOTS ?? "aia-tmp/shots"}/malus`;

test("a foe spends its own points on an attack from the shared pile, at the rules' rate", { tag: ["@core.158.3"] }, async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const got = await stageFight(gm, player, "sots-extras malus", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Warfare: 6, Health: 10, Morale: 8 } },
    { key: "foe", name: "Dock captain", type: "npc", flags: { "sots-extras": { foe: { pools: [{ id: "m", name: "Dread", value: 5, max: 8 }, { id: "a", name: "Climbing", key: "athletics", value: 3, max: 3 }] } } } },
  ]);
  const left = () => gm.evaluate((u) => /** @type {any} */ (globalThis).fromUuidSync(u).actor.getFlag("sots-extras", "foe").pools.map((/** @type {any} */ p) => p.value), got.tokens.foe);
  try {
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "rules", { malusAttack: 2 }));
    const open = () => gm.evaluate((u) => {
      void import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href).then((m) => m.rollFoeAttack({ actor: /** @type {any} */ (globalThis).fromUuidSync(u).actor, name: "Cutlass", ability: "warfare", bonus: 1, board: true }));
    }, got.tokens.foe);
    const board = gm.locator(".sots-roll-dialog");
    await open();
    const spend = board.locator("[name=spend]");
    await expect(spend).toHaveAttribute("max", "5");
    for (let i = 0; i < 3; i++) await board.locator(".sots-stack [data-stack='1']").click();
    await expect(spend).toHaveValue("3");
    await board.screenshot({ path: `${SHOTS}/attack.png` });
    // another of its pools is a point for a point, and the pile stops at what is in it
    await board.locator("[name=pool]").selectOption("a");
    await expect(spend).toHaveAttribute("max", "3");
    await expect(spend).toHaveAttribute("data-each", "1");
    await board.locator("[name=pool]").selectOption("m");
    await board.locator("button[data-action=ok]").click();
    await expect.poll(left).toEqual([2, 3]);
    const formula = () => gm.evaluate(() => /** @type {any} */ (game).messages.contents.at(-1)?.rolls?.[0]?.formula ?? "");
    await expect.poll(formula).toBe("1d6 + 7");
    // the card's working names the points to the GM alone, until players may see everything
    const working = (/** @type {import("@playwright/test").Page} */ page) => page.locator("#chat .chat-message").last().locator(".sots-card-how li", { hasText: "Dread" });
    const see = (/** @type {string} */ v) => gm.evaluate((x) => /** @type {any} */ (game).settings.set("sots-extras", "foeSeen", x), v);
    await see("tracks");
    await expect(working(gm)).toHaveCount(1);
    await expect(working(player)).toHaveCount(0);
    await see("all");
    await expect(working(player)).toHaveCount(1);
  } finally {
    await strikeFight(gm, player, got);
  }
});
