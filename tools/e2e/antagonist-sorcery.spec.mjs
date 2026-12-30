/**
 * What the antagonist found in sorcery: one spend of Corruption sent two ways,
 * the sorcerer who tests with the allies they frightened, a true name that
 * leaves its bearer possessed, a glyph's numbers with no word on what they are
 * for, and a curse's window in another colour. Made-up names and values; all it
 * made is deleted.
 */
import { cardsIn, expect, test } from "./fixtures.mjs";
import { aimAt, stageFight, strikeFight } from "./fight-stage.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const RULES = {
  internalBase: 1, internalStep: 1, externalBase: 1, externalStep: 1, externalLoss: 2,
  trueNameTokens: 3, glyphLevel: 1, glyphSpot: 3, glyphBypass: 5, glyphDisarm: 9,
  tables: {
    ranges: ["Nose", "Room", "Street", "Field"].map((name) => ({ name, distance: null })),
    curse: [["In the dark", -1], ["A stranger", -1], ["Holds a tooth", 1], ["Knows the name", 1], ["A last breath", 2]].map(([name, points]) => ({ name, points })),
  },
};
const setRules = (/** @type {Page} */ gm) => gm.evaluate((r) => /** @type {any} */ (game).settings.set("sots-extras", "rules", r), RULES);
const playAs = (/** @type {Page} */ page, /** @type {string|null} */ id) => page.evaluate((character) => /** @type {any} */ (game).user.update({ character }).then(() => undefined), id);
const openTab = (/** @type {Page} */ page, /** @type {string} */ id, /** @type {string} */ tab) => page.evaluate(async ([a, t]) => {
  const { sheet } = /** @type {any} */ (game).actors.get(a);
  await sheet.render({ force: true });
  sheet.changeTab(t, "primary");
}, [id, tab]);

test("a spend of Corruption goes one way, and only the allies test", { tag: ["@antagonist.sorcery.5", "@antagonist.sorcery.6"] }, async ({ gm, player }) => {
  const ids = await stageFight(gm, player, "sots-extras one way", [
    { key: "hero", name: "Isolde", type: "pc", own: true, abilities: { Corruption: 4, Health: 9, Morale: 9 } },
    { key: "friend", name: "Bram", type: "pc", own: true, abilities: { Morale: 9 } },
  ]);
  const { hero, friend } = ids.actors;
  const was = await player.evaluate(() => /** @type {any} */ (game).user.character?.id ?? null);
  /** Posts the choice from the GM's seat, as when the GM spends for a player's hero. */
  const address = () => gm.evaluate(async (id) => {
    const { addressCorruption } = await import(new URL("/modules/sots-extras/scripts/rules/corruption-cost.mjs", location.href).href);
    return String(await addressCorruption(/** @type {any} */ (game).actors.get(id), 2)).split(".").at(-1) ?? "";
  }, hero);
  const way = (/** @type {Page} */ page, /** @type {string} */ id, /** @type {string} */ name) => page.locator(`#sidebar .chat-message[data-message-id="${id}"] [data-sots-corruption=${name}]`);
  const press = (/** @type {Page} */ page, /** @type {string} */ id, /** @type {string} */ name, times = 1) => way(page, id, name).evaluate((el, n) => {
    for (let i = 0; i < n; i++) /** @type {HTMLButtonElement} */ (el).click();
  }, times);
  /** what the card says was chosen, how often allies were asked, and how many tests were rolled */
  const came = (/** @type {string} */ id) => gm.evaluate((card) => {
    const all = /** @type {any} */ (game).messages.contents;
    return { chose: all.find((/** @type {any} */ m) => m.id === card)?.getFlag("sots-extras", "corruption")?.chose ?? "", asked: all.filter((/** @type {any} */ m) => String(m.content).includes("data-sots-ally-test")).length, tests: all.filter((/** @type {any} */ m) => m.type === "abilityTest").length };
  }, id);
  const morale = () => gm.evaluate((all) => all.map((id) => /** @type {any} */ (game).actors.get(id).items.getName("Morale").system.pool), [hero, friend]);
  try {
    await setRules(gm);
    const before = await came("");
    // pressed twice at once, on a card the GM posted
    const first = await address();
    await expect(way(player, first, "outward")).toBeEnabled();
    await press(player, first, "outward", 2);
    await expect.poll(() => came(first)).toEqual({ chose: "outward", asked: before.asked + 1, tests: before.tests });
    for (const page of [gm, player]) {
      await expect(way(page, first, "outward")).toHaveAttribute("aria-pressed", "true");
      await expect(way(page, first, "inward")).toHaveAttribute("aria-pressed", "false");
      await expect(way(page, first, "inward")).toBeDisabled();
    }
    for (const page of [gm, player]) await cardsIn(page);
    expect(await came(first)).toEqual({ chose: "outward", asked: before.asked + 1, tests: before.tests });

    // the sorcerer is no ally of their own; a friend is
    const ally = player.locator("#sidebar .chat-message", { has: player.locator("[data-sots-ally-test]") }).last();
    await expect(ally).toContainText("as far as Street");
    const dialog = player.locator(".sots-roll-dialog");
    await playAs(player, hero);
    await ally.locator("[data-sots-ally-test]").click();
    await expect(player.locator("#notifications .notification", { hasText: "only their allies test" })).toBeVisible();
    await expect(dialog).toHaveCount(0);
    await playAs(player, friend);
    await ally.locator("[data-sots-ally-test]").click({ button: "right" });
    await dialog.locator("[name=spend]").fill("0");
    await dialog.locator("[name=difficulty]").fill("20");
    await dialog.locator("button[data-action=ok]").click();
    await expect.poll(morale).toEqual([9, 7]);
    await expect(dialog).toHaveCount(0);

    // one way from each seat at the same moment: one of them counts
    const then = await came("");
    const second = await address();
    await expect(way(player, second, "outward")).toBeEnabled();
    await expect(way(gm, second, "inward")).toBeEnabled();
    await Promise.all([press(gm, second, "inward"), press(player, second, "outward")]);
    const one = async () => {
      const { chose, asked, tests } = await came(second);
      return { chose: Boolean(chose), asked: asked - then.asked - Number(chose === "outward"), tests: tests - then.tests - Number(chose === "inward") };
    };
    await expect.poll(one).toEqual({ chose: true, asked: 0, tests: 0 });
    for (const page of [gm, player]) await cardsIn(page);
    expect(await one()).toEqual({ chose: true, asked: 0, tests: 0 });
  } finally {
    await playAs(player, was);
    await strikeFight(gm, player, ids);
  }
});

test("a true name called for one's own mind ends a possession", { tag: "@antagonist.sorcery.16" }, async ({ gm, player }) => {
  const ids = await stageFight(gm, player, "sots-extras own mind", [{ key: "hero", name: "Isolde", type: "pc", own: true }]);
  const { hero } = ids.actors;
  const state = (/** @type {Page} */ page) => page.evaluate(async (id) => {
    const { nowOf } = await import(new URL("/modules/sots-extras/scripts/rules/effects.mjs", location.href).href);
    const actor = /** @type {any} */ (game).actors.get(id);
    const { used, tokens } = actor.getFlag("sots-extras", "names") ?? {};
    return { possessed: Boolean(nowOf(actor).possessed), used: Boolean(used), tokens: tokens ?? 0 };
  }, hero);
  try {
    await setRules(gm);
    await gm.evaluate(async (id) => {
      const { kindOf, putOn } = await import(new URL("/modules/sots-extras/scripts/rules/effects.mjs", location.href).href);
      const actor = /** @type {any} */ (game).actors.get(id);
      await actor.setFlag("sots-extras", "names", { own: "Ashlar" });
      await putOn(actor, kindOf("possessed"), { item: "A made-up well" });
    }, hero);
    await expect.poll(() => state(player)).toEqual({ possessed: true, used: false, tokens: 0 });
    await openTab(player, hero, "journal");
    const call = player.locator(".sots-hero [data-application-part=names] [data-action=callName]");
    await call.click();
    const dialog = player.locator(".sots-roll-dialog");
    await dialog.locator("[name=what][value=mind]").check();
    await dialog.locator("button[data-action=ok]").click();
    for (const page of [gm, player]) await expect.poll(() => state(page)).toEqual({ possessed: false, used: true, tokens: 0 });
    await expect(call).toBeDisabled();
  } finally {
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id)?.sheet.close(), hero);
    await strikeFight(gm, player, ids);
  }
});

test("a glyph says what its numbers are for, and a curse's window fits and is Corruption's", { tag: ["@antagonist.sorcery.19", "@antagonist.sorcery.20"] }, async ({ gm, player }) => {
  const ids = await stageFight(gm, player, "sots-extras curse window", [
    { key: "hero", name: "Isolde", type: "pc", own: true, abilities: { Corruption: 5 }, items: [{ name: "Hush", type: "equipment", system: { categoryId: "glyph", fields: { trigger: "A whistle", effect: "Silence", power: 2, attack: 0, lasts: false } } }] },
    { key: "foe", name: "The Longnamed Warden of the Wharf Beyond the Old Rope Market", type: "npc" },
  ]);
  const { hero } = ids.actors;
  const screen = player.viewportSize();
  try {
    await setRules(gm);
    await openTab(player, hero, "inventory");
    const glyphs = player.locator(".sots-hero [data-application-part=glyphs]");
    for (const says of ["to spot it: Burglary or Sorcery, Difficulty 3", "to get past it for a scene: Burglary, Difficulty 7", "to disarm it for good: Burglary, Difficulty 11"]) await expect(glyphs).toContainText(says);
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.close(), hero);

    await player.setViewportSize({ width: 1366, height: 768 });
    await aimAt(player, ids.tokens.foe);
    void player.evaluate(async (id) => {
      const { spendInvestigative } = await import(new URL("/modules/sots-extras/scripts/sheet/spend-board.mjs", location.href).href);
      void spendInvestigative(/** @type {any} */ (game).actors.get(id).items.getName("Corruption"));
    }, hero);
    const dialog = player.locator(".sots-roll-dialog");
    const banner = () => dialog.locator(".window-header").evaluate((el) => getComputedStyle(el).borderBottomColor);
    await expect(dialog.locator("button[data-action=curse]")).toBeVisible();
    const purple = await banner();
    await dialog.locator("button[data-action=curse]").click();
    await expect(dialog.locator("[name=when]")).toHaveCount(5);
    // the first dialog has slid out
    await expect(dialog).toHaveCount(1);
    expect(await banner()).toBe(purple);

    // with its reminder out, the button is in sight, and the keys come to it past every field
    await dialog.locator("[name=effect]").fill("Every door sticks.");
    await expect(dialog.locator("[data-limits=effect]")).toBeVisible();
    await expect(dialog.locator("button[data-action=ok]")).toBeInViewport({ ratio: 1 });
    await dialog.locator("[name=victim]").focus();
    const passed = new Set();
    for (let i = 0; i < 40 && !passed.has("ok"); i++) {
      await player.keyboard.press("Tab");
      passed.add(await player.evaluate(() => {
        const el = /** @type {HTMLInputElement|HTMLButtonElement|null} */ (document.activeElement);
        return el?.dataset.action ?? el?.getAttribute("name") ?? "";
      }));
    }
    for (const name of ["when", "power", "effect", "escape", "ok"]) expect(passed).toContain(name);
    await dialog.locator("[data-action=close]").click();
    await expect(dialog).toHaveCount(0);
  } finally {
    if (screen) await player.setViewportSize(screen);
    await strikeFight(gm, player, ids);
  }
});
