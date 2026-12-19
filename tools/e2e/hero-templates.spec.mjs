/**
 * A new hero started from a template: its ranks, Health, Morale, Allegiances
 * and trade on the sheet, what was there written over, and a word about an
 * ability the sheet does not have. Made-up values; all it made is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";

const NAME = "sots-extras template check";
const ROW = { name: "Lamplighter", told: "Keeps the wicks trimmed.", tracks: "Health 8, Morale 10", allies: "Ally: Lamp\nWardens 2, Enemy: Moths 1", abilities: "Social Abilities: Charm 2, Liar’s Tell\n1\nOther Abilities: Juggling 3\nGeneral Abilities: Athletics\n4, Sway 9" };

test("a new hero starts from a template", async ({ gm, player }) => {
  fs.mkdirSync("aia-tmp/shots/templates", { recursive: true });
  const user = await player.evaluate(() => /** @type {any} */ (game).user.id);
  const was = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"));
  const id = await gm.evaluate(async ([name, owner]) => {
    await /** @type {any} */ (game).settings.set("sots-extras", "rules", {});
    const actor = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc", ownership: { default: 0, [String(owner)]: 3 } });
    for (let i = 0; i < 100 && actor.items.size < 35; i++) await new Promise((r) => setTimeout(r, 100));
    await actor.items.getName("Warfare").update({ "system.rating": 5, "system.pool": 5 });
    return actor.id;
  }, /** @type {const} */ ([NAME, user]));
  const ranks = () => gm.evaluate((a) => Object.fromEntries(/** @type {any} */ (game).actors.get(a).items.filter((/** @type {any} */ i) => Number(i.system.rating) > 0 && /Ability$/.test(i.type)).map((/** @type {any} */ i) => [i.name, [i.system.rating, i.system.pool]])), id);
  try {
    await player.evaluate((a) => /** @type {any} */ (game).actors.get(a).sheet.render({ force: true, position: { left: 320, top: 10, width: 900, height: 900 } }), id);
    const sheet = player.locator(".sots-hero").first();
    await expect(sheet).toBeVisible();
    await expect(sheet.locator(".sots-build-start")).toHaveCount(0);
    await gm.evaluate((row) => /** @type {any} */ (game).settings.set("sots-extras", "rules", { buildGeneral: 20, thresholdRank: 9, thresholdHigh: 6, thresholdLow: 5, tables: { heroTemplates: [row] } }), ROW);
    const start = sheet.locator(".sots-build-start");
    await start.locator("select").selectOption(ROW.name);
    await start.locator("button").click();
    const sure = player.locator(".sots-roll-dialog");
    await expect(sure).toContainText("Keeps the wicks trimmed.");
    await player.screenshot({ path: "aia-tmp/shots/templates/sure.png" });
    await sure.locator("button[data-action=yes]").click();
    await expect.poll(ranks).toEqual({ Charm: [2, 2], "Liar’s Tell": [1, 1], Athletics: [4, 4], Sway: [9, 9], Health: [8, 8], Morale: [10, 10] });
    await expect(player.locator("#notifications .notification", { hasText: "Juggling 3" })).toBeVisible();
    await expect.poll(() => gm.evaluate((a) => /** @type {any} */ (game).actors.get(a).getFlag("sots-extras", "sheet").allegiances.map((/** @type {any} */ x) => [x.name, x.side, x.rating]), id)).toEqual([["Lamp Wardens", "for", 2], ["Moths", "against", 1]]);
    // the Thresholds those tracks bring
    await expect.poll(() => gm.evaluate((a) => { const s = /** @type {any} */ (game).actors.get(a).system.stats; return [s.hitThreshold, s.moraleThreshold].map((x) => Number(x?.value ?? x)); }, id)).toEqual([5, 6]);
    await expect(sheet.locator("[data-line=general] b")).toHaveText("13");
    await player.screenshot({ path: "aia-tmp/shots/templates/started.png" });
  } finally {
    await player.evaluate((a) => /** @type {any} */ (game).actors.get(a)?.sheet.close(), id);
    await gm.evaluate(async ([a, rules]) => { await /** @type {any} */ (game).actors.get(a)?.delete(); await /** @type {any} */ (game).settings.set("sots-extras", "rules", rules); }, /** @type {const} */ ([id, was]));
  }
});
