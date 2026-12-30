/**
 * A new hero started from a template: its ranks, Health, Morale, Allegiances
 * and trade on the sheet, what was there written over, and a word about an
 * ability the sheet does not have. Made-up values; all it made is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";

const NAME = "sots-extras template check";
const ROW = { name: "Lamplighter", told: "Keeps the wicks trimmed.", tracks: "Health 8, Morale 10", allies: "Ally: Lamp\nWardens 2, Enemy: Moths 1", abilities: "Social Abilities: Charm 2, Liar’s Tell\n1\nOther Abilities: Juggling 3\nGeneral Abilities: Athletics\n4, Sway 9" };

test("a new hero starts from a template", { tag: ["@core.45.8"] }, async ({ gm, player }) => {
  fs.mkdirSync("aia-tmp/shots/templates", { recursive: true });
  const user = await player.evaluate(() => /** @type {any} */ (game).user.id);
  const was = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"));
  // Foundry works its scene controls on a scene alone
  const from = await gm.evaluate(async (name) => {
    const active = /** @type {any} */ (game).scenes.active?.id ?? "";
    await (await /** @type {any} */ (foundry).documents.Scene.create({ name, width: 1000, height: 800, tokenVision: false })).activate();
    return active;
  }, NAME);
  const id = await gm.evaluate(async ([name, owner]) => {
    await /** @type {any} */ (game).settings.set("sots-extras", "rules", {});
    const actor = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc", ownership: { default: 0, [String(owner)]: 3 } });
    for (let i = 0; i < 100 && actor.items.size < 35; i++) {
      await new Promise((r) => {
        setTimeout(r, 100);
      });
    }
    await actor.items.getName("Warfare").update({ "system.rating": 5, "system.pool": 5 });
    return actor.id;
  }, /** @type {const} */ ([NAME, user]));
  const ranks = () => gm.evaluate((a) => Object.fromEntries(/** @type {any} */ (game).actors.get(a).items.filter((/** @type {any} */ i) => Number(i.system.rating) > 0 && i.type.endsWith("Ability")).map((/** @type {any} */ i) => [i.name, [i.system.rating, i.system.pool]])), id);
  try {
    await expect.poll(() => player.evaluate((name) => {
      const c = /** @type {any} */ (globalThis).canvas;
      return Boolean(c.ready && !c.loading && c.scene?.name === name);
    }, NAME), { timeout: 30_000 }).toBe(true);
    await player.evaluate((a) => /** @type {any} */ (game).actors.get(a).sheet.render({ force: true, position: { left: 320, top: 10, width: 900, height: 900 } }), id);
    const sheet = player.locator(".sots-hero").first();
    await expect(sheet).toBeVisible();
    await gm.evaluate((row) => /** @type {any} */ (game).settings.set("sots-extras", "rules", { buildGeneral: 20, thresholdRank: 9, thresholdHigh: 6, thresholdLow: 5, tables: { heroSteps: [{ step: "1.", text: "Pick a trade.", check: "profession" }, { step: "2.", text: "Buy the General abilities.", check: "general" }], heroTemplates: [row] } }), ROW);
    // the templates stand in the walk's first line
    await player.evaluate((a) => {
      const g = /** @type {any} */ (game);
      return g.actors.get(a).sheet.bringToFront();
    }, id);
    const group = player.locator('#scene-controls [data-control="sotsReferences"]');
    if (await group.getAttribute("aria-pressed") !== "true") await group.click();
    await player.locator('#scene-controls-tools [data-tool="topic-making-a-hero"]').click();
    const start = player.locator("#sots-extras-reference-heroSteps tr.is-here");
    // the hero has a rank already, so the walk opened on a step
    await player.locator("#sots-extras-reference-heroSteps tr[data-step=\"0\"] .sots-walk-line").click();
    await start.locator("[name=way][value=template]").check();
    await start.locator("[name=start]").selectOption(ROW.name);
    await expect(start.locator(".sots-walk-told")).toHaveText("Keeps the wicks trimmed.");
    await player.locator("#sots-extras-reference-heroSteps [data-action=startWay]").click();
    const sure = player.locator(".sots-roll-dialog");
    await expect(sure).toBeVisible();
    await player.screenshot({ path: "aia-tmp/shots/templates/sure.png" });
    await sure.locator("button[data-action=ok]").click();
    await expect.poll(ranks).toEqual({ "Charm": [2, 2], "Liar’s Tell": [1, 1], "Athletics": [4, 4], "Sway": [9, 9], "Health": [8, 8], "Morale": [10, 10] });
    await expect(player.locator("#notifications .notification", { hasText: "Juggling 3" })).toBeVisible();
    await expect.poll(() => gm.evaluate((a) => /** @type {any} */ (game).actors.get(a).getFlag("sots-extras", "sheet").allegiances.map((/** @type {any} */ x) => [x.name, x.side, x.rating]), id)).toEqual([["Lamp Wardens", "for", 2], ["Moths", "against", 1]]);
    // the Thresholds those tracks bring
    await expect.poll(() => gm.evaluate((a) => {
      const s = /** @type {any} */ (game).actors.get(a).system.stats;
      return [s.hitThreshold, s.moraleThreshold].map((x) => Number(x?.value ?? x));
    }, id)).toEqual([5, 6]);
    // on to the first step still open, with what the template filled in there to change
    await expect(start).toHaveAttribute("data-step", "2");
    await expect(start.locator("[data-line=general] b")).toHaveText("13");
    await player.screenshot({ path: "aia-tmp/shots/templates/started.png" });
  } finally {
    await player.evaluate(async (a) => {
      await /** @type {any} */ (foundry).applications.instances.get("sots-extras-reference-heroSteps")?.close();
      await /** @type {any} */ (game).actors.get(a)?.sheet.close();
      if (/** @type {any} */ (globalThis).canvas.ready) await /** @type {any} */ (globalThis).ui.controls.activate({ control: "tokens" });
    }, id);
    await gm.evaluate(async ([a, rules, scene, name]) => {
      const g = /** @type {any} */ (game);
      if (scene) await g.scenes.get(scene)?.activate();
      for (const s of g.scenes.filter((/** @type {any} */ x) => x.name === name)) await s.delete();
      await /** @type {any} */ (game).actors.get(a)?.delete();
      await /** @type {any} */ (game).settings.set("sots-extras", "rules", rules);
    }, /** @type {const} */ ([id, was, from, NAME]));
  }
});
