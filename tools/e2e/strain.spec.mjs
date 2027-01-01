/**
 * Points GUMSHOE would refuse, since the pool does not hold them: Health and
 * Morale strained below 0 on their own tests, and a test Wealth pays for. The
 * pool changes once, by its own share, on every seat; the card names the
 * points, whoever pays for all or a part of them; its Undo gives them back; a pool emptied while the window was open
 * costs nothing else, and a roll that is stopped leaves nothing for the next.
 * Invented numbers.
 */
import { expect, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";
import { asParty } from "./made.mjs";
import { undoLine } from "./undo-line.mjs";

const RULES = {
  wealthPoints: 3,
  bestBonus: 1,
  tables: Object.fromEntries(["healthBands", "moraleBands"].map((id) => [id, [{}, { name: "Grazed", edge: 2, penalty: 1 }, { name: "Battered", edge: 5, penalty: 2 }, { name: "Felled", edge: 9 }]])),
};

test("a hero strains a track below 0, and Wealth pays for a test", { tag: ["@core.77.16"] }, async ({ gm, player }) => {
  const ids = await stageFight(gm, player, "sots-extras strain check", [
    { key: "hero", name: "Strained hero", type: "pc", own: true, abilities: { Athletics: 4, Health: 8, Morale: 8 }, flags: { "sots-extras": { sheet: { wealth: 2, best: [{ id: "b1", text: "a made-up delight", mark: false }] } } } },
  ]);
  const id = ids.actors.hero;
  const now = () => gm.evaluate((i) => {
    const a = /** @type {any} */ (game).actors.get(i);
    const pool = (/** @type {string} */ name) => a.items.getName(name).system.pool;
    return { health: pool("Health"), morale: pool("Morale"), athletics: pool("Athletics"), wealth: Number(a.getFlag("sots-extras", "sheet").wealth) };
  }, id);
  const setPool = (/** @type {string} */ name, /** @type {number} */ n) => gm.evaluate(([i, x, to]) => /** @type {any} */ (game).actors.get(i).items.getName(x).update({ "system.pool": to }), /** @type {const} */ ([id, name, n]));
  /** Every pool the other seat is told of, in order. */
  const watch = () => gm.evaluate(() => {
    const w = /** @type {any} */ (globalThis);
    w.sotsSeen = [];
    w.sotsHook ??= Hooks.on("updateItem", (/** @type {any} */ item, /** @type {any} */ change) => {
      if (change.system?.pool !== undefined) w.sotsSeen.push(`${item.name} ${change.system.pool}`);
    });
  });
  const seen = () => gm.evaluate(() => /** @type {string[]} */ (/** @type {any} */ (globalThis).sotsSeen));
  const cards = () => gm.evaluate(() => /** @type {any} */ (game).messages.contents.filter((/** @type {any} */ m) => m.type === "abilityTest").length);
  const spent = () => gm.evaluate(() => /** @type {any} */ (game).messages.contents.findLast((/** @type {any} */ m) => m.type === "abilityTest").system.spend);
  /** Whether the ability still carries what it is marked with while others pay. */
  const marked = () => gm.evaluate((i) => /** @type {any} */ (game).actors.get(i).items.some((/** @type {any} */ x) => x.flags["sots-extras"]?.lent !== undefined), id);
  const open = (/** @type {string} */ name) => player.evaluate(async ([i, x]) => {
    const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href);
    void rollTest(/** @type {any} */ (game).actors.get(i).items.getName(x), { board: true, difficulty: 4 });
  }, /** @type {const} */ ([id, name]));
  const dialog = player.locator(".sots-roll-dialog");
  const spend = (/** @type {number} */ n) => dialog.locator("[name=spend]").fill(String(n));
  const roll = async () => {
    await dialog.locator("button[data-action=ok]").click();
    await expect(dialog).toHaveCount(0);
  };
  try {
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), RULES);
    for (const [name, key] of /** @type {const} */ ([["Health", "health"], ["Morale", "morale"]])) {
      await setPool(name, -1);
      await watch();
      const had = await cards();
      await open(name);
      await spend(2);
      await roll();
      await expect.poll(cards).toBe(had + 1);
      await expect.poll(async () => (await now())[key]).toBe(-3);
      expect(await spent()).toBe(2);
      expect(await seen()).toEqual([`${name} -3`]);
      // the points come back with the Undo of the roll's own card
      const card = await gm.evaluate(() => String(/** @type {any} */ (game).messages.contents.findLast((/** @type {any} */ m) => m.type === "abilityTest").id));
      await undoLine(gm, player.locator(`#sidebar .chat-message[data-message-id="${card}"]`), "Undo the points");
      await expect.poll(async () => (await now())[key]).toBe(-1);
    }

    // Wealth pays for all of it: the ability's own points stay
    let had = await cards();
    await watch();
    await open("Athletics");
    await dialog.locator("[name=wealth]").evaluate((el) => {
      /** @type {HTMLInputElement} */ (el).value = "1";
      el.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await expect(dialog.locator("[name=spend]")).toHaveValue("3");
    await roll();
    await expect.poll(cards).toBe(had + 1);
    await expect.poll(now).toMatchObject({ athletics: 4, wealth: 1 });
    expect(await spent()).toBe(3);
    expect((await seen()).every((x) => x === "Athletics 4")).toBe(true);
    await expect.poll(marked).toBe(false);

    // the pool emptied while the window was open: told so, and the Wealth is kept
    had = await cards();
    await open("Athletics");
    await spend(3);
    await setPool("Athletics", 0);
    await expect.poll(() => player.evaluate((i) => /** @type {any} */ (game).actors.get(i).items.getName("Athletics").system.pool, id)).toBe(0);
    await roll();
    await expect(player.locator("#notifications .notification").last()).toContainText("Athletics");
    expect(await cards()).toBe(had);
    expect(await now()).toMatchObject({ athletics: 0, wealth: 1 });

    // a roll something else stops: every purse as it was, and nothing kept for the next roll
    await setPool("Athletics", 4);
    await expect.poll(() => player.evaluate((i) => /** @type {any} */ (game).actors.get(i).items.getName("Athletics").system.pool, id)).toBe(4);
    const best = () => gm.evaluate((i) => /** @type {any} */ (game).actors.get(i).getFlag("sots-extras", "sheet").best[0].mark, id);
    const pickBest = async () => {
      await dialog.locator("[data-sots-best]").click();
      await player.locator("#context-menu .context-item", { hasText: "a made-up delight" }).click();
    };
    const stop = await player.evaluate(() => Hooks.on("preCreateChatMessage", (/** @type {any} */ m) => m.type !== "abilityTest"));
    try {
      await open("Athletics");
      await dialog.locator("[name=wealth]").evaluate((el) => {
        /** @type {HTMLInputElement} */ (el).value = "1";
        el.dispatchEvent(new Event("input", { bubbles: true }));
      });
      await pickBest();
      await roll();
      // the roll is over once the same ability can be rolled again
      await player.waitForFunction(async (i) => {
        const { isRolling } = await import(new URL("/modules/sots-extras/scripts/sheet/rolling.mjs", location.href).href);
        return !isRolling(/** @type {any} */ (game).actors.get(i).items.getName("Athletics"));
      }, id);
    } finally {
      await player.evaluate((hook) => {
        Hooks.off("preCreateChatMessage", hook);
      }, stop);
    }
    expect(await cards()).toBe(had);
    await expect.poll(now).toMatchObject({ athletics: 4, wealth: 1 });
    expect(await best()).toBe(false);
    await open("Athletics");
    await roll();
    await expect.poll(cards).toBe(had + 1);
    const kept = () => gm.evaluate(() => {
      const m = /** @type {any} */ (game).messages.contents.findLast((/** @type {any} */ x) => x.type === "abilityTest");
      return [m.getFlag("sots-extras", "best") ?? null, m.getFlag("sots-extras", "undo") ?? null];
    });
    expect(await kept()).toEqual([null, null]);
    // the same thing used on a roll that is made is checked off with it
    await open("Athletics");
    await pickBest();
    await roll();
    await expect.poll(best).toBe(true);
    expect((await kept())[0]).toMatchObject({ text: "a made-up delight", n: 1 });
  } finally {
    await gm.evaluate(() => {
      const w = /** @type {any} */ (globalThis);
      if (w.sotsHook) Hooks.off("updateItem", w.sotsHook);
      delete w.sotsHook;
    });
    await strikeFight(gm, player, ids);
  }
});

const HALL = { points: 0, sites: [{ id: "loft", name: "The Lamp Loft" }], abilities: [{ id: "a1", key: "athletics", name: "Athletics", kind: "general", ranks: 4, pool: 4, paid: 4, at: "loft" }] };

test("a sanctum or Wealth pays for all of a test, or shares it with the ability", async ({ gm, player }) => {
  const ids = await stageFight(gm, player, "sots-extras shared pay", [
    { key: "hero", name: "Housed hero", type: "pc", own: true, abilities: { Athletics: 4 }, flags: { "sots-extras": { sheet: { wealth: 3 } } } },
  ]);
  const id = ids.actors.hero;
  const was = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "sanctum"));
  /** @type {(() => Promise<void>)|undefined} */
  let leave;
  const now = () => gm.evaluate((i) => {
    const g = /** @type {any} */ (game);
    const a = g.actors.get(i);
    const item = a.items.getName("Athletics");
    const tests = g.messages.contents.filter((/** @type {any} */ m) => m.type === "abilityTest");
    return {
      pool: item.system.pool,
      wealth: Number(a.getFlag("sots-extras", "sheet").wealth),
      hall: g.actors.get(g.settings.get("sots-extras", "party")).getFlag("sots-extras", "sanctum").abilities[0].pool,
      cards: tests.length,
      spend: tests.at(-1)?.system.spend ?? 0,
      marked: item.flags["sots-extras"]?.lent !== undefined,
    };
  }, id);
  const dialog = player.locator(".sots-roll-dialog");
  /**
   * Rolls Athletics from its window.
   * @param {Record<string, number>} put points of its own, of the sanctum and of Wealth
   * @param {() => Promise<void>} [meanwhile] what happens while the window is open
   */
  const roll = async (put, meanwhile) => {
    await player.evaluate(async (i) => {
      const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href);
      void rollTest(/** @type {any} */ (game).actors.get(i).items.getName("Athletics"), { board: true, difficulty: 4 });
    }, id);
    for (const [name, n] of Object.entries(put)) {
      await dialog.locator(`[name=${name}]`).evaluate((el, v) => {
        /** @type {HTMLInputElement} */ (el).value = String(v);
        el.dispatchEvent(new Event("input", { bubbles: true }));
      }, n);
    }
    await meanwhile?.();
    await dialog.locator("button[data-action=ok]").click();
    await expect(dialog).toHaveCount(0);
  };
  try {
    await gm.evaluate(async (rules) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "rules", rules);
      await g.settings.set("sots-extras", "sanctum", true);
    }, RULES);
    leave = await asParty(gm, [id]);
    await gm.evaluate(async (stored) => {
      const g = /** @type {any} */ (game);
      await g.actors.get(g.settings.get("sots-extras", "party")).setFlag("sots-extras", "sanctum", stored);
    }, { ...HALL, sites: HALL.sites.map((x) => ({ ...x, here: [id] })) });
    await player.waitForFunction(async (i) => {
      const { hallFor } = await import(new URL("/modules/sots-extras/scripts/rules/sanctum.mjs", location.href).href);
      return hallFor(/** @type {any} */ (game).actors.get(i).items.getName("Athletics"))?.n === 4;
    }, id);
    const { cards } = await now();
    await roll({ sanctum: 2 });
    await expect.poll(now, "the sanctum pays for all").toEqual({ pool: 4, wealth: 3, hall: 2, cards: cards + 1, spend: 2, marked: false });
    await roll({ spend: 1, sanctum: 1 });
    await expect.poll(now, "the sanctum pays for a part").toEqual({ pool: 3, wealth: 3, hall: 1, cards: cards + 2, spend: 2, marked: false });
    await roll({ wealth: 1, spend: 4 });
    await expect.poll(now, "Wealth pays for a part").toEqual({ pool: 2, wealth: 2, hall: 1, cards: cards + 3, spend: 4, marked: false });
    // the ability's points go while the window is open: the player is told, and nobody pays
    await roll({ spend: 2, sanctum: 1 }, async () => {
      await gm.evaluate((i) => /** @type {any} */ (game).actors.get(i).items.getName("Athletics").update({ "system.pool": 0 }), id);
      await player.waitForFunction((i) => /** @type {any} */ (game).actors.get(i).items.getName("Athletics").system.pool === 0, id);
    });
    await expect(player.locator("#notifications .notification").last()).toContainText("Athletics has fewer points left");
    expect(await now()).toEqual({ pool: 0, wealth: 2, hall: 1, cards: cards + 3, spend: 4, marked: false });
  } finally {
    await leave?.();
    await gm.evaluate((v) => /** @type {any} */ (game).settings.set("sots-extras", "sanctum", v), was);
    await strikeFight(gm, player, ids);
  }
});
