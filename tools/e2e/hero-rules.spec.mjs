/**
 * What a hero's ranks still do once the points are gone, and what a point of
 * one ability does for another: a test and a Talent with an empty pool, tokens
 * that refill no Health, help with hiding and with noticing, the worse of two
 * wounds, and the points of one ability alone in an attack. Invented numbers;
 * all it made is deleted.
 */
import { aimAt, stageFight, strikeFight } from "./fight-stage.mjs";
import { bring, expect, test, toTab } from "./fixtures.mjs";

const bands = (/** @type {number[]} */ rises) => [{ name: "Fine" }, { name: "Sore", edge: 1, penalty: rises[0] }, { name: "Bad", edge: 6, penalty: rises[1] }, { name: "Gone", edge: 11 }];
const RULES = {
  attackSpendBonus: 4, generalSpendBonus: 4, spendDice: 1, spendAlert: 5, alertRank: 2, cleaveRank: 7, cleaveStep: 2, critMargin: 50, refreshRate: 1,
  tables: { healthBands: bands([2, 6]), moraleBands: bands([4, 8]) },
};

test("ranks count with an empty pool, and points help where the book says", { tag: ["@core.25.9", "@core.30.10", "@core.35.11", "@core.51.19", "@core.56.11", "@core.78.5", "@core.80.4", "@core.95.10", "@core.98.1", "@lf.3.16"] }, async ({ gm, player }) => {
  const ids = await stageFight(gm, player, "sots-extras hero rules check", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Warfare: 7, Athletics: 5, Stealth: 6, Burglary: 3, Charm: 2, Skulduggery: 2, Servility: 1, Vigilance: 2, Health: 9, Morale: 9 } },
    { key: "foe", name: "brute", type: "npc", system: { stats: { hitThreshold: 1, armor: 0, alertness: 3 }, resources: { health: { min: -12, value: 30, max: 30 } } } },
    { key: "thug", name: "thug", type: "npc", system: { stats: { hitThreshold: 1, armor: 0 }, resources: { health: { min: -12, value: 30, max: 30 } } } },
  ]);
  const pools = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "partyPools"));
  const set = (/** @type {Record<string, number>} */ to) => gm.evaluate(async ([id, list]) => {
    const a = /** @type {any} */ (game).actors.get(id);
    await a.updateEmbeddedDocuments("Item", Object.entries(list).map(([k, n]) => ({ "_id": a.items.getName(k).id, "system.pool": n })));
  }, /** @type {const} */ ([ids.actors.hero, to]));
  const pool = (/** @type {string} */ name) => player.evaluate(([id, n]) => /** @type {any} */ (game).actors.get(id).items.getName(n).system.pool, /** @type {const} */ ([ids.actors.hero, name]));
  const dialog = player.locator(".sots-roll-dialog").last();
  const ask = async (/** @type {string} */ ability) => {
    void player.evaluate(async ([id, name]) => {
      const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
      void rollTest(/** @type {any} */ (game).actors.get(id).items.getName(name), { board: true });
    }, /** @type {const} */ ([ids.actors.hero, ability]));
    await expect(dialog.locator("[name=final]")).toBeVisible();
  };
  const gone = () => expect(player.locator(".sots-roll-dialog")).toHaveCount(0);
  const close = async () => {
    await dialog.locator("[data-action=close]").first().click();
    await gone();
  };
  const go = async () => {
    await dialog.locator("button[data-action=ok]").click();
    await gone();
  };
  const last = () => player.evaluate(() => {
    const m = /** @type {any} */ (game).messages.contents.at(-1);
    return { id: m.id, dice: m.rolls[0]?.formula ?? "" };
  });
  // the points spent get a card of their own after the attack's
  const damage = () => player.evaluate(() => {
    const m = /** @type {any} */ (game).messages.contents.findLast((/** @type {any} */ x) => x.getFlag("sots-extras", "card")?.damage);
    return String(m?.getFlag("sots-extras", "card").damage.formula ?? "");
  });
  try {
    await gm.evaluate(async (rules) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "rules", rules);
      await g.settings.set("sots-extras", "partyPools", [{ id: "party", name: "Tokens", value: 4, max: 0 }]);
    }, RULES);

    // a rank with nothing left in the pool still rolls its die
    await set({ Athletics: 0 });
    await ask("Athletics");
    await expect(dialog.locator("[name=spend]")).toHaveValue("0");
    let was = (await last()).id;
    await dialog.locator("[name=difficulty]").fill("3");
    await go();
    await expect.poll(async () => (await last()).id).not.toBe(was);
    expect((await last()).dice).toMatch(/^1d6/u);

    // a hero short of Health, Morale and Athletics: the party's tokens are offered for Athletics alone, one point each
    await set({ Health: 3, Morale: 4 });
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 900 } }), ids.actors.hero);
    const sheet = player.locator(".sots-hero:not(.sots-foe)");
    await expect(sheet.locator(".sots-grow-row", { hasText: "Athletics" }).locator("[data-action=takeToken]")).toHaveCount(1);
    await expect(sheet.locator("[data-action=takeToken]")).toHaveCount(1);
    await toTab(sheet, "general");
    await sheet.locator("[data-action=takeToken]").click();
    await expect.poll(() => pool("Athletics")).toBe(1);
    expect([await pool("Health"), await pool("Morale")]).toEqual([3, 4]);

    // hurt and shaken at once: the worse of the two, never both
    await set({ Health: -1, Morale: 4 });
    await ask("Burglary");
    await expect(dialog.locator("[name='on.band'] option:checked")).toHaveText("Sore (+2)");
    await close();
    await set({ Morale: -1 });
    await ask("Burglary");
    await expect(dialog.locator("[name='on.band'] option:checked")).toHaveText("Sore (+4)");
    await dialog.locator("[name=difficulty]").fill("6");
    await expect(dialog.locator("[name=final]")).toHaveValue("10");
    await close();
    await set({ Health: 9, Morale: 9 });

    // hiding from sharp eyes: a point of Skulduggery takes off what the rules say
    await aimAt(player, ids.tokens.foe);
    await ask("Stealth");
    await dialog.locator("[name=difficulty]").fill("9");
    const plain = Number(await dialog.locator("[name=final]").inputValue());
    const pick = await bring(dialog, "point");
    await pick.selectOption({ label: "Skulduggery (2)" });
    await expect(dialog.locator("[name=final]")).toHaveValue(String(plain - 4));
    await go();
    await expect.poll(() => pool("Skulduggery")).toBe(1);
    // and so does a point of Servility, where being overlooked would do it
    await ask("Stealth");
    await dialog.locator("[name=difficulty]").fill("9");
    const seen = Number(await dialog.locator("[name=final]").inputValue());
    await (await bring(dialog, "point")).selectOption({ label: "Servility (1)" });
    await expect(dialog.locator("[name=final]")).toHaveValue(String(seen - 4));
    await go();
    await expect.poll(() => pool("Servility")).toBe(0);

    // noticing: two ranks of Vigilance at two each, and five more for a point of it
    await ask("Burglary");
    await expect(dialog.locator(".form-group", { has: player.locator("[name=notice]") }).locator("label")).toHaveText("Noticing something (+4 Alertness)");
    await close();
    void player.evaluate(async (id) => {
      const { spendInvestigative } = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
      void spendInvestigative(/** @type {any} */ (game).actors.get(id).items.getName("Vigilance"), { board: true });
    }, ids.actors.hero);
    await dialog.locator(".sots-buys label", { hasText: "Made-up keen ears" }).click();
    await expect(dialog.locator("[name=n]")).toHaveValue("5");
    await go();
    await expect.poll(() => pool("Vigilance")).toBe(1);
    await ask("Burglary");
    await expect(dialog.locator(".form-group", { has: player.locator("[name=notice]") }).locator("label")).toHaveText("Noticing something (+9 Alertness)");
    await close();

    // an attack with nothing left in the pool: the Talent strikes another foe all the same, and a point gives a die of damage
    await set({ Warfare: 0 });
    await ask("Warfare");
    await dialog.locator("[name=difficulty]").fill("1");
    await (await bring(dialog, "point")).selectOption({ label: "Charm (2)" });
    await (await bring(dialog, "boost")).selectOption({ label: "Charm (2)" });
    await dialog.locator("[name=boostPoints]").fill("1");
    was = (await last()).id;
    await go();
    await expect.poll(damage).toMatch(/^1d6(?:min\d)? \+ 1d6$/u);
    expect((await last()).id).not.toBe(was);
    await expect.poll(() => pool("Charm")).toBe(0);
    await expect(player.locator("#sidebar .chat-message", { has: player.locator("[data-sots-also]") }).last().locator("[data-sots-also]")).toHaveText(["Also strike thug"]);

    // the points in one attack are one ability's: another picked in one place is picked in the other, and the player may still mix them
    await set({ Charm: 2, Skulduggery: 2 });
    await ask("Warfare");
    const roll = await bring(dialog, "point");
    const boost = await bring(dialog, "boost");
    const note = dialog.locator(".sots-roll-one-ability");
    await roll.selectOption({ label: "Charm (2)" });
    await expect(boost, "nothing is spent on damage unasked").toHaveValue("");
    await boost.selectOption({ label: "Skulduggery (2)" });
    await expect(roll.locator("option:checked")).toHaveText("Skulduggery (2)");
    await expect(note).toBeHidden();
    await roll.selectOption({ label: "Charm (2)" });
    await expect(boost.locator("option:checked")).toHaveText("Skulduggery (2)");
    await expect(note).toContainText("only one Investigative ability");
    await boost.selectOption({ label: "Charm (2)" });
    await expect(note).toBeHidden();
    await close();

    // the same where another General ability stands in as the attack
    void player.evaluate(async (id) => {
      const { useAny } = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
      const a = /** @type {any} */ (game).actors.get(id);
      void useAny(a, "generalAbility", a.items.getName("Athletics").id, true);
    }, ids.actors.hero);
    await expect(dialog.locator("[name=damageDice]")).toBeVisible();
    await (await bring(dialog, "point")).selectOption({ label: "Charm (2)" });
    await (await bring(dialog, "boost")).selectOption({ label: "Skulduggery (2)" });
    await expect(roll.locator("option:checked")).toHaveText("Skulduggery (2)");
    await expect(note).toBeHidden();
    await close();
  } finally {
    await gm.evaluate((v) => /** @type {any} */ (game).settings.set("sots-extras", "partyPools", v), pools);
    await strikeFight(gm, player, ids);
  }
});
