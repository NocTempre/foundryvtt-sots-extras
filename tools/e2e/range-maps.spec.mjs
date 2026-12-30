/**
 * The range maps of the fight screen: where the foes start, a coin dragged and
 * moved with the keys, what a move does to the others, foes linked and let go,
 * whose maps show, and what a player may move. Invented names; all it made is
 * deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { aimAt, dragCoin, stageFight, strikeFight } from "./fight-stage.mjs";
import { onFaces } from "./layout.mjs";

const NAME = "sots-extras range maps check";
const RULES = { rangeRaise: 2, handRange: 2, swayRange: 2, moveRanges: 1, moveFar: 2, tables: { ranges: [["Nose", 2], ["Room", 10], ["Street", 40], ["Field", 100], ["Horizon", null]].map(([name, distance]) => ({ name, distance })) } };
const tracks = { resources: { health: { min: -12, value: 5, max: 5 }, morale: { min: -12, value: 5, max: 5 } } };
const SHOTS = "aia-tmp/shots/range-maps";

test("everyone's range from each hero is seen and moved on the maps", { tag: ["@core.29.4", "@core.32.13", "@core.63.5", "@core.63.22"] }, async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const ids = await stageFight(gm, player, NAME, [
    { key: "hero", name: "Bram", type: "pc", own: true, abilities: { "Warfare": 8, "Burglary": 6, "City’s Secrets": 1 }, system: tracks },
    { key: "second", name: "Isolde", type: "pc", abilities: { Warfare: 4 }, system: tracks },
    { key: "ally", name: "Ferryman", type: "npc", system: tracks },
    { key: "one", name: "Cutpurse", type: "npc", system: tracks },
    { key: "two", name: "Bruiser", type: "npc", system: tracks },
    { key: "three", name: "Lookout", type: "npc", system: tracks },
  ]);
  const { turns } = ids;
  const map = (/** @type {import("@playwright/test").Page} */ page, /** @type {string} */ of) => page.locator(`#sots-extras-carousel [data-map="${turns[of]}"]`);
  const coin = (/** @type {import("@playwright/test").Page} */ page, /** @type {string} */ of, /** @type {string} */ who) => map(page, of).locator(`[data-map-coin][data-combatant-id="${turns[who]}"]`);
  const at = (/** @type {string} */ of, /** @type {string} */ who, /** @type {number} */ n) => expect(coin(gm, of, who)).toHaveAttribute("data-at", String(n));
  const step = (/** @type {string|null} */ key) => gm.evaluate(async ([combat, id]) => {
    const c = /** @type {any} */ (game).combats.get(combat);
    // as Foundry's own tracker sets it: a staged turn costs none of the round's
    await c.update({ turn: id ? c.turns.findIndex((/** @type {any} */ x) => x.id === id) : null });
  }, /** @type {const} */ ([ids.combat, key && turns[key]]));
  try {
    await gm.evaluate(([uuid, name]) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).update({ disposition: /** @type {any} */ (CONST.TOKEN_DISPOSITIONS)[name] }), /** @type {const} */ ([ids.tokens.ally, "FRIENDLY"]));
    // without names for the ranges the fight is drawn as two sides
    await expect(gm.locator(".sots-range-maps")).toHaveCount(0);
    await step(null);
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), RULES);

    // before the first turn: every map shows, and one click says where the foes start
    await expect(map(gm, "hero")).toBeVisible();
    await expect(map(gm, "second")).toBeVisible();
    await expect(coin(gm, "hero", "one")).toHaveAttribute("data-at", "0");
    await gm.locator("[data-range-do=apart]", { hasText: "Street" }).click();
    for (const who of ["one", "two", "three"]) await at("hero", who, 3);
    // no book says how far apart heroes start: the player says it for their own
    await at("hero", "second", 0);
    await gm.screenshot({ path: `${SHOTS}/start.png` });
    await dragCoin(player, coin(player, "hero", "second"), map(player, "hero").locator("[data-map-zone][data-n='2']"));
    await at("hero", "second", 2);
    await at("second", "hero", 2);
    await at("hero", "one", 3);

    // one foe dropped on another: they stand together, and move together
    await dragCoin(gm, coin(gm, "hero", "two"), coin(gm, "hero", "one"));
    await expect(map(gm, "hero").locator(".sots-range-unit.is-locked .sots-range-coin")).toHaveCount(2);
    // the crosshairs and the link stand under the coins
    expect(await onFaces(gm)).toEqual([]);
    await step("hero");
    await expect(map(gm, "hero")).toHaveClass(/is-big/u);
    await dragCoin(player, coin(player, "hero", "one"), map(player, "hero").locator("[data-map-zone][data-n='2']"));
    await at("hero", "one", 2);
    await at("hero", "two", 2);
    await at("hero", "three", 3);
    await expect(player.locator(".sots-range-said")).toContainText("Bram moves toward");
    await gm.screenshot({ path: `${SHOTS}/moved.png` });
    await player.screenshot({ path: `${SHOTS}/player.png` });

    // the keys do the same, and Undo takes it back
    await coin(gm, "hero", "three").focus();
    await gm.keyboard.press("ArrowRight");
    await at("hero", "three", 4);
    await expect(gm.locator(".sots-range-said .is-warn").first()).toContainText("Ranges moved this turn: 2");
    // a point of the ability that buys twice the move covers it
    await player.evaluate(async (id) => {
      const { spendInvestigative } = await import(new URL("/modules/sots-extras/scripts/sheet/spend-board.mjs", location.href).href);
      void spendInvestigative(/** @type {any} */ (game).actors.get(id).items.getName("City’s Secrets"), { board: true });
    }, ids.actors.hero);
    const asked = player.locator(".sots-roll-dialog");
    await asked.locator("[name=boost][value=swift]").check();
    await asked.screenshot({ path: `${SHOTS}/swift.png` });
    await asked.locator("button[data-action=ok]").click();
    await expect(asked).toHaveCount(0);
    await expect(gm.locator(".sots-range-said")).not.toContainText("Ranges moved this turn");
    // the spend's own Undo gives the point back, and the move is what it was
    await gm.locator("#sidebar .chat-message").last().locator("button", { hasText: "Undo" }).click();
    await expect(gm.locator(".sots-range-said")).toContainText("Ranges moved this turn: 2");
    await gm.locator("[data-range-do=undo]").click();
    await at("hero", "three", 3);

    // Fast Hands reaches the nearest range alone: the window opens and says so
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), { ...RULES, pocketTest: 4, pocketRange: 1 });
    await expect.poll(() => player.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules").pocketRange)).toBe(1);
    await aimAt(player, ids.tokens.three);
    await player.evaluate(async (id) => {
      const { pickPocket } = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
      void pickPocket(/** @type {any} */ (game).actors.get(id).items.getName("Burglary"), "Fast Hands");
    }, ids.actors.hero);
    await expect(asked).toContainText("Lookout is farther off than Fast Hands reaches: Street");
    await asked.screenshot({ path: `${SHOTS}/pocket-far.png` });
    await player.keyboard.press("Escape");
    await expect(asked).toHaveCount(0);

    // one range corrected alone: the two at that range are the only ones it is about
    const ranges = () => gm.evaluate((id) => ({ .../** @type {any} */ (game).combats.get(id).getFlag("sots-extras", "field")?.ranges }), ids.combat);
    const before = await ranges();
    const pair = Object.keys(before).find((k) => k.includes(turns.hero) && k.includes(turns.three)) ?? "";
    expect(before[pair]).toBe(3);
    await gm.locator("[data-range-seat=only]").check();
    await dragCoin(gm, coin(gm, "hero", "three"), map(gm, "hero").locator("[data-map-zone][data-n='4']"));
    await at("hero", "three", 4);
    expect(await ranges()).toEqual({ ...before, [pair]: 4 });
    await expect(gm.locator(".sots-range-said")).toContainText("Lookout");
    await expect(gm.locator(".sots-range-said")).not.toContainText("Ranges moved this turn");
    await gm.locator("[data-range-do=undo]").click();
    await at("hero", "three", 3);
    expect(await ranges()).toEqual(before);
    await gm.locator("[data-range-seat=only]").uncheck();

    // right up to a foe with a loaded bow: the line says who attacks at once
    await gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.createEmbeddedDocuments("Item", [{ name: "Made-up bow", type: "sots-extras.ability", system: { kind: "attack", ability: "warfare", tracks: ["health"], ranges: [2, 3] } }]), ids.tokens.three);
    await dragCoin(gm, coin(gm, "hero", "three"), map(gm, "hero").locator("[data-map-zone][data-n='1']"));
    await at("hero", "three", 1);
    await expect(gm.locator(".sots-range-said")).toContainText("Lookout has a shot ready and attacks at once, out of turn.");
    await gm.locator("[data-range-do=undo]").click();
    await at("hero", "three", 3);

    // the link is opened and one is dragged out
    await map(gm, "hero").locator("[data-range-do=link]").click();
    await expect(map(gm, "hero").locator(".sots-range-unit.is-many:not(.is-locked)")).toHaveCount(1);
    await dragCoin(gm, coin(gm, "hero", "two"), map(gm, "hero").locator("[data-map-zone][data-n='3']"));
    await at("hero", "two", 3);
    await at("hero", "one", 2);

    // each seat picks whose maps it sees; whoever is up is always there. A player moves only their own.
    await expect(map(gm, "second")).toHaveCount(0);
    const pick = gm.locator(`[data-range-do=show][data-id="${turns.second}"]`);
    await pick.click();
    await expect(map(gm, "second")).toBeVisible();
    await expect(map(player, "second")).toHaveCount(0);
    await player.locator(`[data-range-do=show][data-id="${turns.second}"]`).click();
    await expect(coin(player, "second", "one")).not.toHaveClass(/is-movable/u);
    await expect(coin(player, "second", "hero")).toHaveClass(/is-movable/u);

    // a small laptop's window
    for (const [page, name] of /** @type {const} */ ([[gm, "gm"], [player, "player"]])) {
      const was = page.viewportSize();
      await page.setViewportSize({ width: 1366, height: 768 });
      await page.waitForTimeout(700);
      await page.screenshot({ path: `${SHOTS}/${name}-1366.png` });
      if (was) await page.setViewportSize(was);
    }
    await step("three");
    await expect(gm.locator(".sots-range-map").first()).toHaveClass(/is-big/u);
    await gm.screenshot({ path: `${SHOTS}/foe.png` });
  } finally {
    await strikeFight(gm, player, ids);
  }
});
