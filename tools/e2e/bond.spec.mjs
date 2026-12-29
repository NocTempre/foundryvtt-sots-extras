/**
 * A bonded animal (core p. 32): a point of Wilderness Mastery puts the bond
 * on, its hero's player acts for it on its own turn, its attack spends the
 * hero's Warfare with the bond's Damage Modifier, and the adventure's end
 * takes it all back until the Undo. The GM's hand-made bond is the same one.
 * Invented names and numbers; all it made is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { aimAt, stageFight, strikeFight } from "./fight-stage.mjs";
import { undoLine } from "./undo-line.mjs";

const SHOTS = "aia-tmp/shots/bond";

test("a point bonds an animal that attacks with the hero's Warfare, until the adventure ends", { tag: ["@core.32.15"] }, async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const track = { min: -12, value: 30, max: 30 };
  const ids = await stageFight(gm, player, "sots-extras bond check", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { "Warfare": 8, "Wilderness Mastery": 3 } },
    { key: "wolf", name: "Wolf", type: "npc", system: { resources: { health: track, morale: track } } },
    { key: "brute", name: "brute", type: "npc", system: { stats: { hitThreshold: 3, armor: 0 }, resources: { health: track, morale: track } } },
  ]);
  const pid = await player.evaluate(() => /** @type {any} */ (game).user.id);
  const dialog = player.locator(".sots-roll-dialog");
  const go = async () => {
    await dialog.locator("button[data-action=ok]").click();
    await expect(dialog).toHaveCount(0);
  };
  const pool = (/** @type {string} */ name) => gm.evaluate(([id, n]) => /** @type {any} */ (game).actors.get(id).items.getName(n).system.pool, [ids.actors.hero, name]);
  /** What the bond makes of the animal: its effects, what the player may do, and whose side it is on. */
  const wolf = () => gm.evaluate(async ([id, uuid, user]) => {
    const { isFoe } = await import(new URL("/modules/sots-extras/scripts/rules/sides.mjs", location.href).href);
    const a = /** @type {any} */ (game).actors.get(id);
    return { effects: a.effects.map((/** @type {any} */ e) => e.name), level: a.ownership[user] ?? null, foe: isFoe(/** @type {any} */ (foundry).utils.fromUuidSync(uuid)) };
  }, /** @type {const} */ ([ids.actors.wolf, ids.tokens.wolf, pid]));
  const bonded = { effects: ["Bonded to sots-extras bond check hero +2"], level: 3, foe: false };
  const free = { effects: [], level: 1, foe: true };
  const spend = () => player.evaluate(async (id) => {
    const { spendInvestigative } = await import(new URL("/modules/sots-extras/scripts/sheet/spend-board.mjs", location.href).href);
    void spendInvestigative(/** @type {any} */ (game).actors.get(id).items.getName("Wilderness Mastery"), { board: true });
  }, ids.actors.hero);
  try {
    await gm.evaluate(async ([wolfId, tokens, user]) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "rules", { bondDamage: 2 });
      await g.actors.get(wolfId).update({ ownership: { [user]: 1 } });
      await g.actors.get(wolfId).createEmbeddedDocuments("Item", [{ name: "Bite", type: "sots-extras.ability", system: { kind: "attack", ability: "warfare", tracks: ["health"] } }]);
      for (const uuid of tokens) await /** @type {any} */ (foundry).utils.fromUuidSync(uuid).update({ disposition: CONST.TOKEN_DISPOSITIONS.HOSTILE });
    }, /** @type {const} */ ([ids.actors.wolf, [ids.tokens.wolf, ids.tokens.brute], pid]));
    await expect.poll(wolf).toEqual(free);

    // the point: only the animal the player sees is on offer
    await expect.poll(() => player.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules").bondDamage)).toBe(2);
    await spend();
    await expect(dialog.locator("[name=animal]")).toBeHidden();
    await dialog.locator("[name=boost][value=bond]").check();
    await expect(dialog.locator("[name=animal]")).toBeVisible();
    await expect(dialog.locator("[name=animal] option")).toHaveCount(1);
    await expect(dialog.locator("[name=for]")).toHaveCount(0);
    await expect(dialog.locator("[name=n]")).toHaveValue("2");
    await expect(dialog.locator("[name=lasts]")).toHaveValue("adventure");
    await dialog.screenshot({ path: `${SHOTS}/spend.png` });
    await go();
    await expect.poll(wolf).toEqual(bonded);
    expect(await pool("Wilderness Mastery")).toBe(2);

    // the Undo takes back both, and the animal is a stranger again
    const last = player.locator("#sidebar .chat-message").last();
    await undoLine(gm, last);
    await expect.poll(wolf).toEqual(free);
    await expect.poll(() => pool("Wilderness Mastery")).toBe(3);
    await spend();
    await dialog.locator("[name=boost][value=bond]").check();
    await go();
    await expect.poll(wolf).toEqual(bonded);

    // on its own turn, on the heroes' side, its player attacks with the hero's Warfare
    const bar = player.locator("#sots-extras-carousel");
    await gm.evaluate(async ([combat, turn]) => {
      const { giveTurn } = await import(new URL("/modules/sots-extras/scripts/rules/initiative.mjs", location.href).href);
      await giveTurn(/** @type {any} */ (game).combats.get(combat), turn);
    }, [ids.combat, ids.turns.wolf]);
    const card = bar.locator(`[data-combatant-id="${ids.turns.wolf}"]`);
    await expect(card).not.toHaveClass(/is-foe/u);
    await expect(card).toContainText("Bonded to");
    await player.screenshot({ path: `${SHOTS}/turn.png` });
    await aimAt(player, ids.tokens.brute);
    await card.locator("[data-action=attack]", { hasText: "Bite" }).click({ button: "right" });
    await expect(dialog.locator(".sots-points")).toContainText("Warfare of sots-extras bond check hero");
    await expect(dialog.locator("[name=damageModifier]")).toHaveValue("2");
    await expect(dialog).toContainText("Bonded animal: +2 (SotS p. 32).");
    await dialog.locator("[name=spend]").fill("3");
    await dialog.screenshot({ path: `${SHOTS}/attack.png` });
    await go();
    await expect.poll(() => pool("Warfare")).toBe(5);
    const flag = () => gm.evaluate(() => /** @type {any} */ (game).messages.contents.at(-1).getFlag("sots-extras", "card"));
    await expect.poll(async () => (await flag())?.damage?.formula).toBe("1d6min3 + 2");
    await last.screenshot({ path: `${SHOTS}/hit.png` });

    // the adventure ends, and the Undo brings the bond back
    await gm.evaluate(async () => {
      const { openGrants } = await import(new URL("/modules/sots-extras/scripts/rules/grants.mjs", location.href).href);
      void openGrants();
    });
    const grants = gm.locator(".sots-grants");
    await grants.locator("[name=reason]").selectOption("end");
    await expect(grants.locator('[data-g=pick] option[value="bonds"]:checked')).toHaveCount(1);
    await grants.screenshot({ path: `${SHOTS}/end.png` });
    await grants.locator("button[data-action=ok]").click();
    await expect.poll(wolf).toEqual(free);
    await gm.locator("#sidebar .chat-message").last().locator("button", { hasText: "Undo" }).click();
    await expect.poll(wolf).toEqual(bonded);

    // by hand: ended with its x, and put on again from the +, it is the same bond
    const facts = () => gm.evaluate((id) => {
      const [e] = /** @type {any} */ (game).actors.get(id).effects.contents;
      return e && { name: e.name, changes: e.toObject().system.changes, expiry: e.duration.expiry, from: e.getFlag("sots-extras", "from"), statuses: [...e.statuses] };
    }, ids.actors.wolf);
    const bought = await facts();
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render({ force: true }), ids.actors.wolf);
    const sheet = gm.locator(".sots-foe.application, .application.sots-foe");
    await sheet.locator("[data-action=endEffect]").click();
    await expect.poll(wolf).toEqual(free);
    await sheet.locator("[data-add-effect]").selectOption("bond");
    const asks = gm.locator(".sots-roll-dialog");
    await asks.locator("[name=hero]").selectOption({ label: "sots-extras bond check hero" });
    await asks.locator("button[data-action=ok]").click();
    await expect.poll(wolf).toEqual(bonded);
    expect(await facts()).toEqual(bought);
    await sheet.screenshot({ path: `${SHOTS}/sheet.png` });
  } finally {
    await strikeFight(gm, player, ids);
  }
});
