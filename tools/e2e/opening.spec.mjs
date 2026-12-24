/**
 * The steps before a fight's first turn: a player buys the first turn with a
 * point, the heroes are nearly ambushed, then ambush the foes themselves, and
 * the GM starts the first turn. Invented names; all it made is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";

const NAME = "sots-extras opening check";
const RULES = { rangeRaise: 2, surpriseRaise: 3, surpriseTest: 5, surpriseSpend: 2, alertRank: 1, moveRanges: 1, tables: { ranges: ["Nose", "Room", "Street"].map((name) => ({ name, distance: null })) } };
const SHOTS = "aia-tmp/shots/opening";
const foe = (/** @type {number} */ alertness, /** @type {number} */ stealth) => ({ stats: { alertness, stealth }, resources: { health: { min: -12, value: 5, max: 5 } } });

test("a fight opens with its ranges, who goes first and who was surprised", { tag: ["@core.25.9.2", "@core.63.10", "@core.64.12", "@core.77.5", "@core.77.7", "@core.77.8", "@lf.5.28"] }, async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const ids = await stageFight(gm, player, NAME, [
    { key: "one", name: "Cutpurse", type: "npc", system: foe(0, 3) },
    { key: "hero", name: "Bram", type: "pc", own: true, abilities: { "Stealth": 6, "Forgotten Lore": 2, "Vigilance": 1 } },
    { key: "second", name: "Isolde", type: "pc", abilities: { Stealth: 3 } },
    { key: "two", name: "Lookout", type: "npc", system: foe(9, 0) },
  ]);
  const { turns } = ids;
  const steps = (/** @type {import("@playwright/test").Page} */ page) => page.locator("#sots-extras-carousel .sots-opening");
  const surprised = (/** @type {string} */ key) => gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.flags["sots-extras"]?.now?.surprised ?? 0, ids.tokens[key]);
  const pool = (/** @type {string} */ name) => gm.evaluate(([id, name]) => /** @type {any} */ (game).actors.get(id).items.find((/** @type {any} */ i) => i.name === name && i.type.endsWith("Ability")).system.pool, /** @type {const} */ ([ids.actors.hero, name]));
  const rolls = async (/** @type {import("@playwright/test").Page} */ page) => {
    await steps(page).locator(`.sots-opening-who > [data-open-do=roll][data-id="${turns.hero}"]`).click();
  };
  try {
    await gm.evaluate((id) => /** @type {any} */ (game).combats.get(id).update({ turn: null }), ids.combat);
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), RULES);
    await expect(steps(gm)).toBeVisible();
    await gm.locator("[data-range-do=apart]", { hasText: "Street" }).click();
    // three of the ranges have names, so the maps have three columns
    await expect(gm.locator(`#sots-extras-carousel [data-map="${turns.hero}"] [data-map-zone]`)).toHaveCount(3);
    await gm.screenshot({ path: `${SHOTS}/ranges.png` });

    // who goes first: the player's point buys it, once
    await steps(gm).locator(".sots-opening-next").click();
    await expect(steps(player).locator("[data-open-do=pay]")).toBeVisible();
    await steps(player).locator("select[data-pay]").selectOption({ label: "Forgotten Lore (2 left)" });
    await player.screenshot({ path: `${SHOTS}/first-player.png` });
    await steps(player).locator("[data-open-do=pay]").click();
    await expect(steps(gm)).toContainText("Bram goes first, for a point.");
    await expect.poll(() => pool("Forgotten Lore")).toBe(1);
    await expect(steps(gm).locator("[data-open-do=pay]")).toHaveCount(0);
    await gm.screenshot({ path: `${SHOTS}/first-gm.png` });

    // the heroes might be caught: the best-hidden foe raises the Difficulty, a Vigilance point avoids it
    await steps(gm).locator(".sots-opening-next").click();
    await steps(gm).locator("[data-open-do=side][data-id=heroes]").click();
    await expect(steps(player).locator(".sots-opening-who > [data-open-do=roll]")).toHaveText("Roll Stealth, Difficulty 7");
    // what is free stands in a frame, what costs a point has its token
    await expect(steps(player).locator(".sots-opening-passive")).toHaveText("Vigilance ranks: Difficulty −1");
    await expect(steps(player).locator("[data-open-do=see] .sots-coin")).toBeVisible();
    await expect(steps(player).locator(".sots-stack [data-open-do=roll]")).toBeVisible();
    await rolls(player);
    await expect.poll(() => surprised("hero")).toBe(3);
    await expect(steps(player)).toContainText("Surprised.");
    await gm.screenshot({ path: `${SHOTS}/heroes-gm.png` });
    await player.screenshot({ path: `${SHOTS}/heroes-player.png` });
    await steps(player).locator("[data-open-do=see]").click();
    await expect.poll(() => surprised("hero")).toBe(0);
    await expect.poll(() => pool("Vigilance")).toBe(0);
    // well hidden, the point makes the roll easier
    await gm.evaluate((id) => {
      const i = /** @type {any} */ (game).actors.get(id).items.find((/** @type {any} */ x) => x.name === "Vigilance");
      return i.update({ "system.pool": 1 });
    }, ids.actors.hero);
    await steps(gm).locator("[data-strong]").check();
    await steps(player).locator("[data-open-do=ease]").click();
    await expect(steps(player).locator(".sots-opening-who > [data-open-do=roll]")).toHaveText("Roll Stealth, Difficulty 5");

    // the heroes sneak up: one rolls, and each foe has its own Alertness
    await steps(gm).locator("[data-open-do=side][data-id=foes]").click();
    await steps(gm).locator("[data-lead]").selectOption({ label: "Bram" });
    // six points on the stack: past the Cutpurse whatever the die says, never past the Lookout
    const stack = steps(gm).locator(".sots-stack-n");
    await stack.fill("6");
    await stack.press("Tab");
    await expect(steps(gm).locator(".sots-pile .sots-coin")).toHaveCount(6);
    await rolls(gm);
    await expect.poll(() => pool("Stealth")).toBe(0);
    await expect.poll(() => surprised("one")).toBe(3);
    expect(await surprised("two")).toBe(0);
    await gm.screenshot({ path: `${SHOTS}/foes-gm.png` });

    await steps(gm).locator("[data-open-do=start]").click();
    await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).combats.get(id).combatant?.id, ids.combat)).toBe(turns.hero);
    for (const page of [gm, player]) await expect(steps(page)).toHaveCount(0);
    await expect(gm.locator(`#sots-extras-carousel [data-map="${turns.hero}"]`)).toHaveClass(/is-big/u);
  } finally {
    await strikeFight(gm, player, ids);
  }
});

test("a fight not begun yet says how far off its foes start, and Begin puts them there", async ({ gm, player }) => {
  const ids = await stageFight(gm, player, NAME, [{ key: "one", name: "Cutpurse", type: "npc", system: foe(0, 0) }, { key: "hero", name: "Bram", type: "pc", own: true }]);
  let next = "";
  try {
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), RULES);
    next = await gm.evaluate(async ([scene, tokens, over]) => {
      // the fight that is on is over, so the tracker shows the next
      await /** @type {any} */ (game).combats.get(over).delete();
      const combat = await /** @type {any} */ (globalThis).CONFIG.Combat.documentClass.create({ scene, active: true });
      await combat.createEmbeddedDocuments("Combatant", tokens.map((uuid) => {
        const x = /** @type {any} */ (foundry).utils.fromUuidSync(uuid);
        return { tokenId: x.id, sceneId: scene, actorId: x.actorId };
      }));
      await combat.activate();
      /** @type {any} */ (globalThis).ui.sidebar.changeTab("combat", "primary");
      return combat.id;
    }, /** @type {const} */ ([ids.scene, Object.values(ids.tokens), ids.combat]));
    const starts = gm.locator("#sidebar .sots-fight-range select");
    await starts.selectOption({ label: "Street" });
    await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).combats.get(id).getFlag("sots-extras", "startsAt"), next)).toBe(3);
    await gm.screenshot({ path: `${SHOTS}/starts.png` });
    const cards = () => gm.evaluate(() => /** @type {any} */ (game).messages.filter((/** @type {any} */ m) => m.getFlag("sots-extras", "pass")).length);
    const had = await cards();
    await gm.locator("#sidebar #combat").getByRole("button", { name: "Start Combat" }).click();
    await expect(gm.locator("#sots-extras-carousel [data-map-zone][data-n='3'] [data-map-coin]", { hasText: "Cutpurse" })).toBeVisible();
    await expect(starts).toHaveCount(0);
    // the first turn is given in the steps, so no card in the chat offers it as well
    await expect(gm.locator("#sots-extras-carousel .sots-opening-go")).toBeVisible();
    expect(await cards()).toBe(had);
    // off Foundry's own tracker, whose rows look for their fight as it goes
    await gm.mouse.move(700, 4);
    // the pointer on the row while the tracker looks at another fight: nothing to find there, and no error
    await gm.evaluate(async (scene) => {
      const other = await /** @type {any} */ (globalThis).CONFIG.Combat.documentClass.create({ scene });
      /** @type {any} */ (globalThis).ui.combat.viewed = other;
      const at = document.querySelector("#sots-extras-carousel [data-combatant-id]");
      at?.dispatchEvent(new PointerEvent("pointerover", { bubbles: true }));
      await other.delete();
    }, ids.scene);
  } finally {
    if (next) await gm.evaluate((id) => /** @type {any} */ (game).combats.get(id)?.delete(), next);
    await strikeFight(gm, player, ids);
  }
});
