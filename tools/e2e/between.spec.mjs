/**
 * The time between, with made-up values: a rest, the end of an adventure and
 * the start of the next, each for the whole party and each undone; then a hero
 * spends Advancement points from the sheet. All it made is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";

const NAME = "sots-extras between check";
const RULES = { restHeals: 3, restClears: 4, restTokens: 2, advancePoints: 5, advanceGeneral: 1, advanceTrack: 2, advanceAlly: 4, advanceEnemy: 90, thresholdRank: 9, thresholdHigh: 6, thresholdLow: 5, tables: { lifestyle: [{ name: "Plain", cost: 2, repute: 0 }, { name: "Grand", cost: 4, repute: 1 }] } };

test("a party rests, ends an adventure and begins the next, and a hero advances", async ({ gm, player }) => {
  fs.mkdirSync("aia-tmp/shots/between", { recursive: true });
  const playerId = await player.evaluate(() => /** @type {any} */ (game).user.id);
  const got = await gm.evaluate(async ([name, user, rules]) => {
    const g = /** @type {any} */ (game);
    const was = { rules: g.settings.get("sots-extras", "rules"), pools: g.settings.get("sots-extras", "partyPools") };
    await g.settings.set("sots-extras", "rules", rules);
    await g.settings.set("sots-extras", "partyPools", [{ id: "party", name: "", value: 0, max: 0 }]);
    const actor = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc", ownership: { default: 0, [String(user)]: 3 } });
    for (let i = 0; i < 100 && actor.items.size < 35; i++) await new Promise((r) => setTimeout(r, 100));
    const set = (/** @type {string} */ n, /** @type {number} */ rating, /** @type {number} */ pool) => actor.items.getName(n).update({ "system.rating": rating, "system.pool": pool });
    await set("Health", 8, 1);
    await set("Morale", 8, 8);
    await set("Burglary", 6, 2);
    await set("Charm", 3, 1);
    await actor.update({ "system.stats.hitThreshold": 5, "flags.sots-extras": { lasting: { health: 1 }, sheet: { wealth: 9, best: [{ id: "b", text: "Rope", mark: true }], allegiances: [{ id: "a", name: "Rope makers", side: "for", rating: 2, pool: 0 }] } } });
    return { id: actor.id, was };
  }, /** @type {const} */ ([NAME, playerId, RULES]));
  const now = () => gm.evaluate((id) => {
    const a = /** @type {any} */ (game).actors.get(id);
    const s = a.getFlag("sots-extras", "sheet");
    const pool = (/** @type {string} */ n) => a.items.getName(n).system.pool;
    return { health: pool("Health"), burglary: pool("Burglary"), charm: pool("Charm"), lasting: a.getFlag("sots-extras", "lasting")?.health, wealth: Number(s.wealth), ally: s.allegiances[0].pool, best: s.best[0].mark, earned: Number(s.advanceEarned ?? 0), level: Number(s.lifestyleLevel ?? 0), tokens: /** @type {any} */ (game).settings.get("sots-extras", "partyPools")[0].value };
  }, got.id);
  const dialog = gm.locator(".sots-between");
  /**
   * @param {string} what
   * @param {(d: typeof dialog) => Promise<void>} [more]
   */
  const pass = async (what, more) => {
    await gm.evaluate(async () => { const { openBetween } = await import(new URL("/modules/sots-extras/scripts/rules/between.mjs", location.href).href); void openBetween(); });
    await dialog.locator("[name=what]").selectOption(what);
    for (const row of await dialog.locator("tbody tr").all()) if (!(await row.innerText()).includes(NAME)) await row.locator("input[type=checkbox]").uncheck();
    await more?.(dialog);
    await dialog.locator("button[data-action=ok]").click();
    await expect(dialog).toHaveCount(0);
  };
  const undo = async () => {
    await gm.locator("#sidebar [data-sots-between-undo]").last().click();
    await expect(gm.locator("#sidebar [data-sots-between-undo]")).toHaveCount(0);
  };
  try {
    for (const page of [gm, player]) await page.evaluate(() => { const ui = /** @type {any} */ (globalThis).ui; ui.sidebar.expand?.(); ui.sidebar.changeTab("chat", "primary"); });
    const before = await now();
    expect(before).toEqual({ health: 1, burglary: 2, charm: 1, lasting: 1, wealth: 9, ally: 0, best: true, earned: 0, level: 0, tokens: 0 });
    await pass("rest", async (d) => { await expect(d.locator(".for-begin").first()).toBeHidden(); await d.locator("[name=days]").fill("2"); await gm.screenshot({ path: "aia-tmp/shots/between/rest.png" }); });
    await expect.poll(now).toEqual({ ...before, health: 7, tokens: 2 });
    await undo();
    await expect.poll(now).toEqual(before);
    await pass("rest", (d) => d.locator("[name=days]").fill("4"));
    await expect.poll(now).toEqual({ ...before, health: 8, lasting: 0, tokens: 2 });
    await undo();
    await expect.poll(now).toEqual(before);
    await pass("end", async (d) => {
      await d.locator("[name=treasure]").selectOption({ index: 2 });
      await expect(d.locator("[name=wealth]")).toHaveValue("4");
      await d.locator("[name=wealth]").fill("6");
      await d.locator("[name=wealth]").blur();
      await expect(d.locator(".sots-treasure")).toHaveText("Wealth in all: 6, for heroes: 1.");
      await gm.screenshot({ path: "aia-tmp/shots/between/end.png" });
    });
    const ended = { ...before, health: 8, burglary: 6, lasting: 0, earned: 5, wealth: 15 };
    await expect.poll(now).toEqual(ended);
    await pass("begin", async (d) => {
      const row = d.locator("tbody tr", { hasText: NAME });
      await row.locator("select").selectOption({ index: 2 });
      await expect(row.locator("input[type=number]")).toHaveValue("4");
      await gm.screenshot({ path: "aia-tmp/shots/between/begin.png" });
    });
    await expect.poll(now).toEqual({ ...ended, charm: 3, ally: 2, best: false, wealth: 11, level: 2 });
    await expect(player.locator("#sidebar [data-sots-between-undo]")).toHaveCount(0);

    // the hero's player spends 2 on Health, which reaches the next Threshold, then 1 on Burglary
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render({ force: true, position: { left: 20, top: 20, width: 900, height: 900 } }), got.id);
    const sheet = player.locator(".sots-hero");
    const spend = async (/** @type {RegExp} */ label) => {
      await sheet.locator("[data-action=spendAdvance]").click();
      const select = player.locator(".sots-roll-dialog [name=rise]");
      await expect(select.locator("optgroup")).toHaveCount(label.source.startsWith("Health") ? 3 : 2);
      await select.selectOption({ label: String(await select.locator("option", { hasText: label }).first().textContent()) });
      await player.screenshot({ path: "aia-tmp/shots/between/spend.png" });
      await player.locator(".sots-roll-dialog button[data-action=ok]").click();
      await expect(player.locator(".sots-roll-dialog")).toHaveCount(0);
    };
    await spend(/Health 8/);
    await expect(sheet.locator(".sots-advance-left")).toHaveText("3");
    expect(await gm.evaluate((id) => { const a = /** @type {any} */ (game).actors.get(id); return [a.items.getName("Health").system.rating, a.items.getName("Health").system.pool, a.system.stats.hitThreshold]; }, got.id)).toEqual([9, 9, 6]);
    await spend(/Burglary 6/);
    await expect(sheet.locator(".sots-advance-left")).toHaveText("2");
    await expect(sheet.locator(".sots-advance-row")).toHaveCount(2);
    await sheet.locator(".sots-advance").screenshot({ path: "aia-tmp/shots/between/advance.png" });
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.close(), got.id);
  } finally {
    await gm.evaluate(async ({ id, was }) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "rules", was.rules);
      await g.settings.set("sots-extras", "partyPools", was.pools);
      await g.actors.get(id)?.delete();
    }, got);
  }
});
