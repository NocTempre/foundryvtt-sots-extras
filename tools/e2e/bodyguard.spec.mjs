/**
 * A point that changes whose wound or whose turn it is, with made-up values: a
 * player's hero takes a hit meant for a friend, which is worked out again and
 * may miss (core p. 24), and acts a second time in the round (core p. 30, 32).
 * The GM's Undo takes each back. All it made is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { aimAt, stageFight, strikeFight } from "./fight-stage.mjs";

const SHOTS = "aia-tmp/shots/bodyguard";
const RULES = { guardRange: 1, tables: { ranges: [{ name: "Nose", distance: 2 }, { name: "Room", distance: 10 }, { name: "Street", distance: 40 }] } };

test("a point takes a friend's hit, and another gives a second turn", { tag: ["@core.24.10", "@core.30.9", "@core.32.4", "@lf.5.45"] }, async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const track = { min: -12, value: 30, max: 30 };
  const ids = await stageFight(gm, player, "sots-extras guard check", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { "Felonious Intent": 2, "Tactics of Death": 2, "Skulduggery": 2 }, system: { stats: { hitThreshold: 4, armor: 2 } } },
    { key: "friend", name: "Friend", type: "pc", system: { stats: { hitThreshold: 3 } } },
    { key: "passerby", name: "Passerby", type: "npc", system: { resources: { health: track, morale: track } } },
    { key: "brute", name: "brute", type: "npc", system: { resources: { health: track, morale: track } } },
  ]);
  const dialog = player.locator(".sots-roll-dialog");
  const pool = (/** @type {string} */ name) => gm.evaluate(([id, n]) => /** @type {any} */ (game).actors.get(id).items.getName(n).system.pool, [ids.actors.hero, name]);
  const spend = (/** @type {string} */ name, page = player) => page.evaluate(async ([id, name]) => {
    const { spendInvestigative } = await import(new URL("/modules/sots-extras/scripts/sheet/spend-board.mjs", location.href).href);
    void spendInvestigative(/** @type {any} */ (game).actors.get(id).items.getName(name), { board: true });
  }, [ids.actors.hero, name]);
  const go = async () => {
    await dialog.locator("button[data-action=ok]").click();
    await expect(dialog).toHaveCount(0);
  };
  /** The brute hits the friend, and the card that says so. */
  const strike = async (whom = "friend", says = /Friend\s*hits/u) => {
    await aimAt(gm, ids.tokens[whom]);
    await gm.evaluate(async (uuid) => {
      const { rollFoeAttack } = await import(new URL("/modules/sots-extras/scripts/sheet/foe-rolls.mjs", location.href).href);
      await rollFoeAttack({ actor: /** @type {any} */ (foundry).utils.fromUuidSync(uuid).actor, name: "Club", ability: "warfare", bonus: 5, tracks: ["health"], dodgeable: false });
    }, ids.tokens.brute);
    const id = await gm.evaluate(() => /** @type {any} */ (game).messages.contents.findLast((/** @type {any} */ m) => m.getFlag("sots-extras", "card"))?.id);
    const card = player.locator(`#sidebar .chat-message[data-message-id="${id}"]`);
    await expect(card).toContainText(says);
    return card;
  };
  const line = (/** @type {string} */ text) => gm.locator("#sidebar .chat-message", { hasText: text }).last();
  try {
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), RULES);
    await expect.poll(() => player.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules").guardRange)).toBe(1);
    const card = await strike();
    await spend("Felonious Intent");
    await expect(dialog.locator("[name=blow]")).toBeHidden();
    await dialog.locator("[name=boost][value=bodyguard]").check();
    await expect(dialog.locator("[name=blow] option")).toHaveText([/On Friend, by brute/iu]);
    await dialog.screenshot({ path: `${SHOTS}/spend.png` });
    await go();
    await expect(card).toContainText(/Hero \(in place of Friend\)\s*hits \(Health Threshold 4\).*Armor 2/su);
    await expect(card).not.toContainText(/Friend\s*hits/u);
    expect(await pool("Felonious Intent")).toBe(1);
    await card.screenshot({ path: `${SHOTS}/taken.png` });
    // the GM takes it back, and the friend is hit as before
    await line("takes the attack meant for Friend").locator("button", { hasText: "Undo" }).click();
    await expect(card).toContainText(/Friend\s*hits \(Health Threshold 3\)/u);

    // one who is harder to hit than the roll is missed; one who stands too far off is said to
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).update({ "system.stats.hitThreshold": 20 }), ids.actors.hero);
    await gm.evaluate(async ([combat, a, b]) => {
      const { pairKey } = await import(new URL("/modules/sots-extras/scripts/rules/fight-math.mjs", location.href).href);
      await /** @type {any} */ (game).combats.get(combat).setFlag("sots-extras", "field", { ranges: { [pairKey(a, b)]: 3 } });
    }, [ids.combat, ids.turns.hero, ids.turns.friend]);
    await spend("Felonious Intent");
    await dialog.locator("[name=boost][value=bodyguard]").check();
    await expect(dialog.locator("[name=blow]")).toContainText("too far off, unless the GM allows it");
    await go();
    await expect(card).toContainText(/Hero.*(?<verb>misses|missed)/iu);
    await expect(card.locator("[data-sots-apply]")).toHaveCount(0);
    await card.screenshot({ path: `${SHOTS}/missed.png` });

    // a bystander on nobody's side may be stood in for too; the GM spends, and one Undo gives back the hit and the point
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).update({ "system.stats.hitThreshold": 4 }), ids.actors.hero);
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Felonious Intent").update({ "system.pool": 2 }), ids.actors.hero);
    const other = await strike("passerby", /Passerby\s*hits/u);
    const board = gm.locator(".sots-roll-dialog");
    await spend("Felonious Intent", gm);
    await board.locator("[name=boost][value=bodyguard]").check();
    await board.locator("[name=blow]").selectOption({ label: "On Passerby, by brute" });
    await board.locator("button[data-action=ok]").click();
    await expect(other).toContainText(/in place of Passerby/u);
    await expect.poll(() => pool("Felonious Intent")).toBe(1);
    await line("Made-up shield bearer").locator("button", { hasText: "Undo" }).click();
    await expect(other).toContainText(/Passerby\s*hits/u);
    await expect.poll(() => pool("Felonious Intent")).toBe(2);

    // a second turn, for the hero alone, and its Undo
    const turns = () => gm.evaluate(([combat, id]) => /** @type {any} */ (game).combats.get(combat).combatants.get(id).system.passingTurnsRemaining, [ids.combat, ids.turns.hero]);
    const before = await turns();
    // one of the two to attack, or one of the two to hide
    for (const [name, buys] of [["Tactics of Death", "strikeToo"], ["Skulduggery", "hideToo"]]) {
      await spend(name);
      await dialog.locator(`[name=boost][value=${buys}]`).check();
      await dialog.screenshot({ path: `${SHOTS}/again-${buys}.png` });
      await go();
      await expect.poll(turns).toBe(before + 1);
      expect(await pool(name)).toBe(1);
      await line("acts again this round").screenshot({ path: `${SHOTS}/again-line-${buys}.png` });
      await line("acts again this round").locator("button", { hasText: "Undo" }).click();
      await expect.poll(turns).toBe(before);
    }
  } finally {
    await gm.evaluate(() => {
      for (const x of [.../** @type {any} */ (game).user.targets]) x.setTarget(false, { releaseOthers: false });
    });
    await strikeFight(gm, player, ids);
  }
});
