/**
 * Harm a rule adds or holds back: dice of damage for points of an
 * Investigative ability, a Difficulty the GM raises for poor sight, cold that
 * costs Health each scene, a hero who turns traitor instead of breaking, and a
 * scarred place that a smaller scar does not change. Invented numbers; all it
 * made is deleted.
 */
import { aimAt, stageFight, strikeFight } from "./fight-stage.mjs";
import { bring, expect, test } from "./fixtures.mjs";

const bands = [{ name: "Fine" }, { name: "Sore", edge: 1, penalty: 7 }, { name: "Bad", edge: 6, penalty: 8 }, { name: "Gone", edge: 11 }];
const RULES = {
  attackSpendBonus: 4, spendDice: 1, critMargin: 50, brokenBonus: 1,
  tables: { healthBands: bands, moraleBands: bands, hazards: [{ kind: "Tumble", each: 4, step: 2 }], corruptionStages: ["1", "2", "3"].map((stage) => ({ stage, effect: `Stage ${stage} hums.`, heals: "a week", cleanse: "some" })) },
};

test("points add dice, cold and poor sight cost, and the larger scar stands", { tag: ["@core.27.11", "@core.31.5", "@core.83.5", "@core.84.12", "@core.89.7", "@core.118.9"] }, async ({ gm, player }) => {
  const ids = await stageFight(gm, player, "sots-extras harm rules check", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { "Warfare": 6, "Burglary": 3, "Leechcraft": 2, "Know Monstrosities": 2, "Health": 10, "Morale": 9 } },
    { key: "foe", name: "brute", type: "npc", system: { stats: { hitThreshold: 1, armor: 0 }, resources: { health: { min: -12, value: 30, max: 30 } } } },
  ]);
  const hero = () => gm.evaluate((id) => {
    const a = /** @type {any} */ (game).actors.get(id);
    const of = (/** @type {string} */ n) => a.items.getName(n).system.pool;
    return { health: of("Health"), leech: of("Leechcraft"), monsters: of("Know Monstrosities"), climate: a.flags["sots-extras"]?.now?.climate ?? 0, broken: a.getFlag("sots-extras", "sheet")?.broken ?? 0 };
  }, ids.actors.hero);
  const dialog = player.locator(".sots-roll-dialog").last();
  const ask = async (/** @type {string} */ ability) => {
    void player.evaluate(async ([id, name]) => {
      const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href);
      void rollTest(/** @type {any} */ (game).actors.get(id).items.getName(name), { board: true });
    }, /** @type {const} */ ([ids.actors.hero, ability]));
    await expect(dialog.locator("[name=final]")).toBeVisible();
  };
  const go = async () => {
    await dialog.locator("button[data-action=ok]").click();
    await expect(player.locator(".sots-roll-dialog")).toHaveCount(0);
  };
  const card = (/** @type {import("@playwright/test").Page} */ page, /** @type {string} */ text) => page.locator("#sidebar .chat-message", { hasText: text }).last();
  const damage = () => player.evaluate(() => {
    const m = /** @type {any} */ (game).messages.contents.findLast((/** @type {any} */ m) => m.getFlag("sots-extras", "card")?.damage);
    return { id: m?.id ?? "", dice: String(m?.getFlag("sots-extras", "card").damage.formula ?? "") };
  });
  try {
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), RULES);

    // poison, and what a monster hunter knows: a die of damage a point, two points two dice
    await aimAt(player, ids.tokens.foe);
    for (const [name, key] of /** @type {const} */ ([["Leechcraft", "leech"], ["Know Monstrosities", "monsters"]])) {
      const was = (await damage()).id;
      await ask("Warfare");
      await dialog.locator("[name=difficulty]").fill("1");
      await (await bring(dialog, "boost")).selectOption({ label: `${name} (2)` });
      await dialog.locator("[name=boostPoints]").fill("2");
      await go();
      await expect.poll(async () => (await damage()).id).not.toBe(was);
      expect.soft((await damage()).dice, name).toMatch(/^1d6(?:min\d)? \+ 2d6$/u);
      await expect.poll(async () => (await hero())[key]).toBe(0);
    }

    // dim light or a long way off: the GM's higher Difficulty is typed over, and the card says so
    await ask("Burglary");
    await dialog.locator("[name=difficulty]").fill("4");
    await dialog.locator("[name=final]").fill("6");
    await go();
    await expect(player.locator("#sidebar .chat-message").last().locator(".sots-card-how")).toContainText("6: typed, was 4");

    // bitter cold: harder tests, and a fixed loss in each scene the GM asks it for
    const board = gm.locator(".sots-hazard-dialog");
    const hazard = async (/** @type {string} */ what, /** @type {() => Promise<void>} */ fill = () => Promise.resolve()) => {
      await expect(board).toHaveCount(0);
      await gm.evaluate(() => {
        /** @type {any} */ (globalThis).ui.controls.controls.sotsScreen.tools.hazards.onChange(new Event("x"));
      });
      await board.locator("[name=what]").selectOption(what);
      await fill();
      const box = board.locator("label.checkbox", { hasText: "Hero" }).locator("input");
      if (!(await box.isChecked())) await box.check();
      await board.locator("button[data-action=ok]").click();
    };
    await hazard("climate");
    await expect.poll(async () => (await hero()).climate).toBe(7);
    for (const left of [8, 6]) {
      await hazard("custom", async () => {
        await board.locator("[name=name]").fill("Bitter cold");
        await board.locator("[name=fixed]").fill("2");
      });
      await card(gm, "Damage: Bitter cold").getByRole("button", { name: /to Health/u }).first().click();
      await expect.poll(async () => (await hero()).health).toBe(left);
    }
    expect((await hero()).climate).toBe(7);

    // Morale past its last band: the player turns traitor, and is not counted as broken
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Morale").update({ "system.pool": -12 }), ids.actors.hero);
    await card(player, "Their player chooses how").locator("[data-sots-broken=no]").click();
    await expect(card(player, "turns traitor. Settle what that means with the GM.")).toBeVisible();
    expect((await hero()).broken).toBe(0);

    // a smaller scar on a scarred place changes nothing; a larger one does
    const stage = () => gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).getFlag("sots-extras", "scar") ?? 0, ids.scene);
    const scar = async (/** @type {number} */ n) => {
      await gm.evaluate(async ([x, id]) => {
        const { scarButton } = await import(new URL("/modules/sots-extras/scripts/rules/scars.mjs", location.href).href);
        await /** @type {any} */ (foundry).documents.ChatMessage.create({ content: `<div class="sots-extras">${scarButton(x)}</div>`, speaker: { actor: id } });
      }, /** @type {const} */ ([n, ids.actors.hero]));
      await gm.locator(`#sidebar [data-sots-scar="${n}"]`).last().click();
    };
    await scar(2);
    await expect.poll(stage).toBe(2);
    await scar(1);
    await expect(gm.locator("#notifications .notification", { hasText: "already stands at stage 2" })).toBeVisible();
    expect(await stage()).toBe(2);
    await scar(3);
    await expect.poll(stage).toBe(3);
  } finally {
    await strikeFight(gm, player, ids);
  }
});
