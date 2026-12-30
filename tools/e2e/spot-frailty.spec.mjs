/**
 * Spot Frailty as the core book plays it (p. 31): the first rank ignores Armor
 * or, where that is picked, Grit; from a higher rank it ignores both; and a
 * point lends it to an ally against one foe for the scene. The damage card
 * shows what is ignored. Invented names and numbers; all it made is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { aimAt, stageFight, strikeFight } from "./fight-stage.mjs";
import { asParty } from "./made.mjs";

const SHOTS = "aia-tmp/shots/frailty";
const RULES = { frailtyRank: 1, frailtyBoth: 3 };
const foe = (/** @type {string} */ key) => ({ key, name: key, type: /** @type {const} */ ("npc"), system: { stats: { hitThreshold: 3, moraleThreshold: 3, armor: 4, grit: 4 }, resources: { health: { min: -12, value: 40, max: 40 }, morale: { min: -12, value: 40, max: 40 } } } });

test("Spot Frailty ignores Armor and Grit by its ranks, and a point lends it against one foe", { tag: ["@core.31.8", "@core.31.11", "@lf.6.4"] }, async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const ids = await stageFight(gm, player, "sots-extras frailty check", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { "Warfare": 8, "Sway": 8, "Spot Frailty": 1 } },
    { key: "friend", name: "Friend", type: "pc", own: true, abilities: { Warfare: 8, Sway: 8 } },
    foe("brute"), foe("thug"),
  ]);
  let leave = () => Promise.resolve();
  try {
    leave = await asParty(gm, [ids.actors.hero, ids.actors.friend]);
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), RULES);
    await player.evaluate(() => {
      const ui = /** @type {any} */ (globalThis).ui;
      ui.sidebar.expand?.();
      ui.sidebar.changeTab("chat", "primary");
    });
    const card = player.locator("#sidebar .chat-message").last();
    const dialog = player.locator(".sots-roll-dialog");
    const rank = (/** @type {Record<string, any>} */ change) => gm.evaluate(([id, c]) => /** @type {any} */ (game).actors.get(id).items.getName("Spot Frailty").update(c), /** @type {const} */ ([ids.actors.hero, change]));
    /** damage of 9 before Armor or Grit, on whoever is targeted */
    const strike = async (/** @type {string} */ who, /** @type {string} */ ability) => {
      const before = await player.evaluate(() => /** @type {any} */ (game).messages.size);
      await player.evaluate(async ([id, name]) => {
        const { rollDamage } = await import(new URL("/modules/sots-extras/scripts/sheet/damage-roll.mjs", location.href).href);
        const actor = /** @type {any} */ (game).actors.get(id);
        void rollDamage({ actor, name, ability: name.toLowerCase(), board: true });
      }, /** @type {const} */ ([ids.actors[who], ability]));
      await dialog.locator("[name=dice]").fill("9");
      await dialog.locator("[name=modifier]").fill("0");
      await dialog.locator("button[data-action=ok]").click();
      await expect(dialog).toHaveCount(0);
      await expect.poll(() => player.evaluate(() => /** @type {any} */ (game).messages.size)).toBe(before + 1);
    };
    const says = async (/** @type {string} */ track, /** @type {number} */ n, /** @type {string|null} */ ignored) => {
      await expect(card.locator(`[data-sots-apply=${track}]`)).toHaveText(`Apply ${n} to ${track === "health" ? "Health" : "Morale"}`);
      if (ignored) await expect(card.locator(".sots-card-sum", { hasText: "ignores" })).toHaveText(`(Spot Frailty ignores ${ignored})`);
      else await expect(card.locator(".sots-card-sum", { hasText: "ignores" })).toHaveCount(0);
    };

    // one rank: 9 less Armor 4, 1 of it ignored; Grit whole
    await aimAt(player, ids.tokens.brute);
    await strike("hero", "Warfare");
    await says("health", 6, "1 Armor");
    await card.screenshot({ path: `${SHOTS}/rank-1.png` });
    await card.locator("[data-sots-apply=health]").click();
    const health = () => gm.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor.system.resources.health.value, ids.tokens.brute);
    await expect.poll(health).toBe(34);
    await strike("hero", "Sway");
    await says("morale", 5, null);

    // Grit picked with the first rank instead
    await rank({ "flags.sots-extras.role.track": "morale" });
    await strike("hero", "Sway");
    await says("morale", 6, "1 Grit");
    await strike("hero", "Warfare");
    await says("health", 5, null);

    // the rank from which it is both
    await rank({ "system.rating": 3, "system.pool": 3 });
    await strike("hero", "Warfare");
    await says("health", 8, "3 Armor");
    await strike("hero", "Sway");
    await says("morale", 8, "3 Grit");
    await card.screenshot({ path: `${SHOTS}/both.png` });

    // a point lends it to the friend, against the thug alone
    await strike("friend", "Warfare");
    await says("health", 5, null);
    await player.evaluate(async (id) => {
      const { spendInvestigative } = await import(new URL("/modules/sots-extras/scripts/sheet/spend-board.mjs", location.href).href);
      void spendInvestigative(/** @type {any} */ (game).actors.get(id).items.getName("Spot Frailty"), { board: true });
    }, ids.actors.hero);
    await expect(dialog.locator("[name=foe]")).toBeHidden();
    await dialog.locator("[name=boost][value=frailty]").check();
    await expect(dialog.locator("[name=n]")).toHaveValue("3");
    await expect(dialog.locator("[name=for] option:checked")).toHaveText(/friend/iu);
    await dialog.locator("[name=foe]").selectOption({ label: "thug" });
    await dialog.screenshot({ path: `${SHOTS}/lend.png` });
    await dialog.locator("button[data-action=ok]").click();
    await expect(dialog).toHaveCount(0);
    await expect(card.locator(".sots-bought")).toContainText("Made-up weak spot: thug");
    await card.screenshot({ path: `${SHOTS}/lent-card.png` });
    const bought = await card.getAttribute("data-message-id");
    await strike("friend", "Warfare");
    await says("health", 5, null);
    await aimAt(player, ids.tokens.thug);
    await strike("friend", "Warfare");
    await says("health", 8, "3 Armor");
    await strike("friend", "Sway");
    await says("morale", 8, "3 Grit");

    // one Undo takes both back
    await gm.locator(`#sidebar .chat-message[data-message-id="${bought}"] button`, { hasText: "Undo" }).click();
    await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).effects.size, ids.actors.friend)).toBe(0);
    await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Spot Frailty").system.pool, ids.actors.hero)).toBe(3);
    await strike("friend", "Warfare");
    await says("health", 5, null);

    // with the values blank nothing is ignored
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "rules", {}));
    await strike("hero", "Warfare");
    await says("health", 5, null);
  } finally {
    await leave();
    await player.evaluate(() => {
      for (const x of [.../** @type {any} */ (game).user.targets]) x.setTarget(false, { releaseOthers: false });
    });
    await strikeFight(gm, player, ids);
  }
});
