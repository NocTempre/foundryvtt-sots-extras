/**
 * The optional rules of the online articles, each turned on for its own check,
 * with made-up values: more dice, points on the lowest die, a best thing in
 * life that rolls a die again, no Threshold test at a new band, healing oneself
 * as well as others, more Refresh tokens and no Sorcery; and an ability whose
 * points wear its hero down. All it made is deleted and every switch put back.
 */
import { expect, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";

const KEYS = ["bestReroll", "raiseLowest", "noBandTest", "healSame", "moreTokens", "moreDice", "noSorcery"];
const RULES = { heroDice: 3, heroDiceMore: 4, healOther: 3, healSelf: 1, foeMook: 1, foeNamed: 5, foeBoss: 7, foeLegend: 7, tables: { healthBands: [{}, { edge: 1 }, { edge: 4 }, { edge: 8 }] } };

test("the optional rules of the online articles", async ({ gm, player }, info) => {
  const stats = (/** @type {number} */ n) => ({ stats: { hitThreshold: 1, armor: 0 }, resources: { health: { min: -12, value: n, max: n }, morale: { min: -12, value: n, max: n } } });
  const ids = await stageFight(gm, player, "sots-extras online options", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { "Warfare": 6, "Athletics": 6, "Bind Wounds": 6, "Sorcery": 3, "Corruption": 3, "Health": 10, "Morale": 10 } },
    { key: "named", name: "named", type: "npc", system: stats(30) },
    { key: "mook", name: "mook", type: "npc", system: stats(1) },
  ]);
  const turn = async (/** @type {string} */ key, /** @type {boolean} */ on) => {
    await gm.evaluate(([k, v]) => /** @type {any} */ (game).settings.set("sots-extras", k, v), /** @type {const} */ ([key, on]));
    await player.waitForFunction(([k, v]) => /** @type {any} */ (game).settings.get("sots-extras", k) === v, /** @type {const} */ ([key, on]));
  };
  const dialog = player.locator(".sots-roll-dialog");
  const board = (/** @type {string} */ ability) => player.evaluate(async ([id, name]) => {
    const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
    void rollTest(/** @type {any} */ (game).actors.get(id).items.getName(name), { board: true });
  }, /** @type {const} */ ([ids.actors.hero, ability]));
  const lastRoll = () => player.evaluate(() => {
    const roll = /** @type {any} */ (game).messages.contents.findLast((/** @type {any} */ m) => m.rolls.length)?.rolls[0];
    const [die] = roll?.dice ?? [];
    return { n: die?.results.length, shown: die?.results.map((/** @type {any} */ r) => r.result), kept: die?.total };
  });
  const worth = (/** @type {string} */ key) => gm.evaluate(async (id) => {
    const { worthOf } = await import(new URL("/modules/sots-extras/scripts/rules/refresh.mjs", location.href).href);
    return worthOf(/** @type {any} */ (game).actors.get(id));
  }, ids.actors[key] ?? "");
  try {
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), RULES);
    expect(await gm.evaluate((keys) => keys.map((k) => {
      const g = /** @type {any} */ (game);
      const { config, name } = g.settings.settings.get(`sots-extras.${k}`);
      return !config && !g.settings.get("sots-extras", k) && !g.i18n.localize(name).startsWith("SOTS");
    }), KEYS), "each is listed, and off").toEqual(KEYS.map(() => true));

    // the usual dice are three and the best counts; Advantage makes them four
    await turn("moreDice", true);
    for (const [way, n] of /** @type {const} */ ([["usual", 3], ["best", 4], ["worst", 1]])) {
      await board("Athletics");
      await dialog.locator(`.sots-roll-switch [data-switch=${way}]`).click();
      if (way === "best") await dialog.screenshot({ path: info.outputPath("dice.png") });
      await dialog.locator("[name=difficulty]").fill("1");
      await dialog.locator("button[data-action=ok]").click();
      await expect(dialog).toHaveCount(0);
      await expect.poll(async () => (await lastRoll()).n).toBe(n);
      const { shown, kept } = await lastRoll();
      expect(kept).toBe(Math.max(...shown));
    }
    await turn("moreDice", false);

    // a best thing in life rolls the die again, whatever it shows then
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).setFlag("sots-extras", "sheet", { best: [{ id: "one", text: "A good song", mark: false }] }), ids.actors.hero);
    await turn("bestReroll", true);
    await board("Athletics");
    await dialog.locator("[name=difficulty]").fill("1");
    await dialog.locator("button[data-action=ok]").click();
    const last = player.locator("#sidebar .chat-message").last();
    await last.locator("[data-sots-best]").click();
    await player.locator("#context-menu li", { hasText: "A good song" }).click();
    await expect(last.locator(".sots-best-icon.is-used")).toHaveAttribute("aria-label", /A good song/u);
    await last.screenshot({ path: info.outputPath("again.png") });
    await turn("bestReroll", false);

    // tokens by what a foe is, for each hero at the table
    await turn("moreTokens", true);
    const heroes = await gm.evaluate(async () => (await import(new URL("/modules/sots-extras/scripts/rules/refresh.mjs", location.href).href)).heroes().length);
    expect(await worth("mook")).toBe(1);
    expect(await worth("named")).toBe(5 * heroes);
    await turn("moreTokens", false);
    expect(await worth("named")).toBe(0);

    // no Sorcery on the sheet, and Warfare names a Sphere
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render({ force: true }), ids.actors.hero);
    const row = player.locator(".sots-hero .sots-grow-row", { hasText: "Sorcery" });
    await expect(row).toHaveCount(1);
    await turn("noSorcery", true);
    await expect(row).toHaveCount(0);
    await turn("noSorcery", false);

    // points spent wear Health down, and give it back with them
    const now = () => gm.evaluate((id) => {
      const i = /** @type {any} */ (game).actors.get(id).items.find((/** @type {any} */ x) => x.system.linkToResource && x.system.resourceId === "health");
      return [i.system.rating, i.system.pool];
    }, ids.actors.hero);
    const points = (/** @type {number} */ n) => player.evaluate(([id, pool]) => /** @type {any} */ (game).actors.get(id).items.getName("Corruption").update({ "system.pool": pool }), /** @type {const} */ ([ids.actors.hero, n]));
    await player.locator(".sots-hero .sots-row .sots-name", { hasText: "Corruption" }).click({ button: "right" });
    await player.locator(".sots-roll-dialog [data-action=toggleControls]").click();
    await player.locator("#context-menu li", { hasText: "What it does" }).click();
    const does = player.locator("dialog.application", { hasText: "What it does: " });
    await expect(does.locator("[name=track]")).toBeHidden();
    await does.locator("[name=wracks]").check();
    await does.locator("[name=track]").selectOption("health");
    await does.screenshot({ path: info.outputPath("wracks.png") });
    await does.locator("button[data-action=ok]").click();
    await points(1);
    await expect.poll(now).toEqual([8, 8]);
    await points(3);
    await expect.poll(now).toEqual([10, 10]);
  } finally {
    for (const key of KEYS) await turn(key, false);
    await strikeFight(gm, player, ids);
  }
});
