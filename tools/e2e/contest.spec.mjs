/**
 * Working together and contests, with made-up values: a hero asks the others
 * in on a test, one helps and one cannot pay; then a chase on both seats, with
 * something else done on the run, a foe who fails and is caught, and the GM
 * putting them back in. All it made is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";

const NAME = "sots-extras contest check";
// a test a hero always passes (the die and the points), and one a foe's bare die never does
const RULES = { piggyback: 3, chaseTest: 5, chaseAction: 4 };

test("heroes work together on a test, and a chase runs on both seats", async ({ gm, player }) => {
  fs.mkdirSync("aia-tmp/shots/contest", { recursive: true });
  const playerId = await player.evaluate(() => /** @type {any} */ (game).user.id);
  const ids = await gm.evaluate(async ([name, user, rules]) => {
    const F = /** @type {any} */ (foundry);
    const g = /** @type {any} */ (game);
    const was = { rules: g.settings.get("sots-extras", "rules"), scene: g.scenes.active?.id ?? null };
    await g.settings.set("sots-extras", "rules", rules);
    const heroes = [];
    for (const [who, points] of /** @type {[string, number][]} */ ([["lead", 12], ["helper", 6], ["tired", 0]])) {
      const actor = await F.documents.Actor.create({ name: `${name} ${who}`, type: "pc", ownership: { default: 0, [String(user)]: 3 } });
      for (let i = 0; i < 100 && actor.items.size < 35; i++) await new Promise((r) => setTimeout(r, 100));
      await actor.items.getName("Athletics").update({ "system.rating": 12, "system.pool": points });
      heroes.push(actor.id);
    }
    const foe = await F.documents.Actor.create({ name: `${name} runner`, type: "npc" });
    const scene = await F.documents.Scene.create({ name, width: 1000, height: 800, tokenVision: false });
    const tokens = await scene.createEmbeddedDocuments("Token", [...heroes, foe.id].map((id, i) => ({ actorId: id, actorLink: i < 3, name: g.actors.get(id).name.replace(`${name} `, ""), x: 100 + 150 * i, y: 100 })));
    await scene.activate();
    return { was, heroes, foe: foe.id, scene: scene.id, tokens: [...heroes, foe.id].map((id) => tokens.find((/** @type {any} */ t) => t.actorId === id).uuid) };
  }, /** @type {const} */ ([NAME, playerId, RULES]));
  const pool = (/** @type {number} */ i) => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Athletics").system.pool, ids.heroes[i]);
  const take = (/** @type {number} */ i) => player.evaluate((uuid) => /** @type {any} */ (foundry).utils.fromUuidSync(uuid).object.control({ releaseOthers: true }), ids.tokens[i]);
  const dialog = player.locator(".sots-roll-dialog");
  try {
    for (const page of [gm, player]) {
      await page.waitForFunction((id) => /** @type {any} */ (globalThis).canvas.ready && /** @type {any} */ (globalThis).canvas.scene?.id === id, ids.scene);
      await page.evaluate(() => { const ui = /** @type {any} */ (globalThis).ui; ui.sidebar.expand?.(); ui.sidebar.changeTab("chat", "primary"); });
    }
    // the leader asks; one helps with 4, one cannot pay
    void player.evaluate(async (id) => { const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href); void rollTest(/** @type {any} */ (game).actors.get(id).items.getName("Athletics")); }, ids.heroes[0]);
    await dialog.locator("[name=difficulty]").fill("6");
    await dialog.locator("button[data-action=others]").click();
    const card = player.locator("#sidebar .sots-assist-card").last();
    await take(1);
    await card.locator("input").fill("4");
    await card.locator("[data-sots-assist=help]").click();
    await expect(card.locator("li")).toHaveText([/helps with 4 points: \+3/]);
    expect(await pool(1)).toBe(2);
    await take(2);
    await card.locator("[data-sots-assist=along]").click();
    await expect(card.locator("li")).toHaveText([/helps with 4 points/, /cannot pay: Difficulty \+3/]);
    await card.screenshot({ path: "aia-tmp/shots/contest/card.png" });
    await card.locator("[data-sots-assist=roll]").click();
    await expect(dialog.locator(".sots-roll-aid")).toContainText("add 3");
    await expect(dialog.locator(".sots-roll-raise")).toContainText("3");
    await dialog.locator("[name=spend]").fill("2");
    await dialog.locator("button[data-action=ok]").click();
    // 6, less 3 for the help, and 3 more for the one who cannot pay
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).messages.contents.findLast((/** @type {any} */ m) => m.type === "abilityTest")?.system.difficulty.base)).toBe(6);
    await expect(card.locator("button")).toHaveCount(0);

    // the chase: the foe runs, the leader and the helper pursue
    await gm.evaluate(async () => { const { openContest } = await import(new URL("/modules/sots-extras/scripts/rules/contest.mjs", location.href).href); void openContest(); });
    const start = gm.locator(".sots-contest-dialog");
    const line = (/** @type {string} */ who) => start.locator("tbody tr", { hasText: who });
    await expect(line("runner").locator("select")).toHaveValue("a");
    for (const row of await start.locator("tbody tr").all()) if (!/runner|contest check (lead|helper)/.test(await row.innerText())) await row.locator("select").selectOption("");
    await expect(start.locator("[name=key]")).toHaveValue("athletics");
    await gm.screenshot({ path: "aia-tmp/shots/contest/start.png" });
    await start.locator("button[data-action=ok]").click();
    const [gms, theirs] = [gm, player].map((page) => page.locator("#sots-extras-contest"));
    await expect(gms.locator("tbody tr")).toHaveCount(3);
    await expect(theirs.locator("tbody tr")).toHaveCount(3);
    const row = (/** @type {import("@playwright/test").Locator} */ app, /** @type {string} */ who) => app.locator("tbody tr", { hasText: who });
    await expect(row(theirs, "runner").locator("[data-action=roll]")).toHaveCount(0);
    // the leader does something else on the way, then makes it
    await row(theirs, "lead").locator("[data-action=act]").click();
    await expect(row(gms, "lead").locator(".sots-contest-this b")).toHaveText("9");
    await row(theirs, "lead").locator("[data-action=roll]").click();
    await expect(dialog.locator("[name=difficulty]")).toHaveValue("9");
    await dialog.locator("[name=spend]").fill("8");
    await dialog.locator("button[data-action=ok]").click();
    await expect(row(gms, "lead")).toContainText("made it by");
    // the foe's extra trouble, set by the GM, stops it
    await row(gms, "runner").locator("[data-field=extra]").fill("9");
    await row(gms, "runner").locator("[data-field=extra]").press("Tab");
    await expect(row(theirs, "runner").locator(".sots-contest-this b")).toHaveText("14");
    await theirs.screenshot({ path: "aia-tmp/shots/contest/chase-player.png" });
    await gms.screenshot({ path: "aia-tmp/shots/contest/chase-gm.png" });
    await row(gms, "runner").locator("[data-action=roll]").click();
    await gm.locator(".sots-roll-dialog button[data-action=ok]").click();
    await expect(theirs.locator(".sots-contest-over")).toContainText("caught by");
    // the GM rules otherwise: it goes on, and the tokens still wait
    await row(gms, "runner").locator("[data-action=out]").click();
    await expect(theirs.locator(".sots-contest-over")).toHaveCount(0);
    expect(await player.evaluate(async () => { const { chasing } = await import(new URL("/modules/sots-extras/scripts/rules/contest.mjs", location.href).href); return chasing(); })).toBe(true);
    await gms.locator("[data-action=end]").click();
    await expect(gms).toHaveCount(0);
    await expect(theirs).toHaveCount(0);
  } finally {
    await gm.evaluate(async (got) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "contest", {});
      await g.settings.set("sots-extras", "rules", got.was.rules);
      if (got.was.scene) await g.scenes.get(got.was.scene)?.activate();
      else await g.scenes.active?.update({ active: false });
      await new Promise((r) => setTimeout(r, 1000));
      await g.scenes.get(got.scene)?.delete();
      for (const id of [...got.heroes, got.foe]) await g.actors.get(id)?.delete();
    }, ids);
  }
});
