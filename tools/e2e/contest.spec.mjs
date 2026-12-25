/**
 * Working together and contests, with made-up values: a hero asks the others
 * in on a test, one helps and one cannot pay; then a contest on both seats, with
 * a failure a best thing in life mends, a foe who fails, and the GM putting
 * them back in. All it made is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { undoLine } from "./undo-line.mjs";

const NAME = "sots-extras contest check";
// a test a hero always passes (the die and the points), and one a foe's bare die never does
const RULES = { piggyback: 3, helpLost: 1, chaseTest: 5, chaseAction: 4 };

test("heroes work together on a test, and a contest runs on both seats", { tag: ["@core.58.9", "@core.58.13", "@core.58.17", "@core.59.3", "@antagonist.contest-pen.7", "@antagonist.contest-pen.9"] }, async ({ gm, player }) => {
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
      for (let i = 0; i < 100 && actor.items.size < 35; i++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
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
      await page.evaluate(() => {
        const ui = /** @type {any} */ (globalThis).ui;
        ui.sidebar.expand?.();
        ui.sidebar.changeTab("chat", "primary");
      });
    }
    // the leader asks; one helps with 4, one cannot pay
    void player.evaluate(async (id) => {
      const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
      void rollTest(/** @type {any} */ (game).actors.get(id).items.getName("Athletics"), { board: true });
    }, ids.heroes[0]);
    await dialog.locator("[name=difficulty]").fill("6");
    await dialog.locator("button[data-action=others]").click();
    const card = player.locator("#sidebar .sots-assist-card").last();
    await take(1);
    await card.locator("input").fill("4");
    await card.locator("[data-sots-assist=help]").click();
    await expect(card.locator("li")).toHaveText([/helps with 4 points: \+3/u]);
    expect(await pool(1)).toBe(2);
    // taken back by the GM before the roll, the points are there again
    await undoLine(gm, card);
    await expect(card.locator("li")).toHaveCount(0);
    await expect.poll(() => pool(1)).toBe(6);
    await card.locator("input").fill("3");
    await card.locator("[data-sots-assist=help]").click();
    await expect(card.locator("li")).toHaveCount(1);
    expect(await pool(1)).toBe(3);
    await gm.locator("#sidebar .sots-assist-card").last().locator("li button", { hasText: "Undo" }).click();
    await expect(card.locator("li")).toHaveCount(0);
    await expect.poll(() => pool(1)).toBe(6);
    await card.locator("input").fill("4");
    await card.locator("[data-sots-assist=help]").click();
    await expect(card.locator("li")).toHaveCount(1);
    await take(2);
    await card.locator("[data-sots-assist=along]").click();
    await expect(card.locator("li")).toHaveText([/helps with 4 points/u, /cannot pay: Difficulty \+3/u]);
    await card.screenshot({ path: "aia-tmp/shots/contest/card.png" });
    await card.locator("[data-sots-assist=roll]").click({ button: "right" });
    await expect(dialog.locator(".sots-roll-aid")).toContainText("add 3");
    await expect(dialog.locator("[name='on.others'] option:checked")).toContainText("(+3)");
    // an answer while the leader's window is open is in no roll: it costs nothing (the point asked back here was never paid, so the pool shows one more)
    await gm.evaluate(async ([id, name, user]) => {
      const g = /** @type {any} */ (game);
      const hero = await g.actors.documentClass.create({ name: `${name} latecomer`, type: "pc", ownership: { default: 0, [user]: 3 } });
      for (let i = 0; i < 100 && hero.items.size < 35; i++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
      const item = hero.items.getName("Athletics");
      await item.update({ "system.rating": 5, "system.pool": 4 });
      const { relay } = await import(new URL("/modules/sots-extras/scripts/relay.mjs", location.href).href);
      const message = g.messages.contents.findLast((/** @type {any} */ m) => m.getFlag("sots-extras", "assist")?.leader === `Actor.${id}`);
      await relay("assist", { message: message.id, how: "along", hero: hero.uuid, n: 1 });
    }, /** @type {const} */ ([ids.heroes[0], NAME, String(playerId)]));
    const late = () => gm.evaluate((name) => /** @type {any} */ (game).actors.getName(`${name} latecomer`).items.getName("Athletics").system.pool, NAME);
    expect(await late()).toBe(4);
    await dialog.locator("[name=spend]").fill("2");
    await dialog.locator("button[data-action=ok]").click();
    await expect.poll(late).toBe(5);
    await expect(card.locator("li")).toHaveText([/helps with 4 points/u, /cannot pay/u, /pays nothing/u]);
    expect(await pool(1)).toBe(2);
    // 6, less 3 for the help, and 3 more for the one who cannot pay
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).messages.contents.findLast((/** @type {any} */ m) => m.type === "abilityTest")?.system.difficulty.base)).toBe(6);
    await expect(card.locator("button")).toHaveCount(0);
    // the roll's Undo gives the leader's points and the helpers' back, each to their own
    const lead = await pool(0);
    const rolled = await gm.evaluate(() => /** @type {any} */ (game).messages.contents.findLast((/** @type {any} */ m) => m.type === "abilityTest")?.id);
    await gm.locator(`#sidebar .chat-message[data-message-id="${rolled}"]`).getByRole("button", { name: "Undo the points" }).click();
    await expect.poll(() => pool(0)).toBe(lead + 2);
    await expect.poll(() => pool(1)).toBe(6);

    // the contest: the leader against the foe, one after the other
    await gm.evaluate(async () => {
      const { openContest } = await import(new URL("/modules/sots-extras/scripts/rules/contest.mjs", location.href).href);
      void openContest();
    });
    const start = gm.locator(".sots-contest-dialog");
    const line = (/** @type {string} */ who) => start.locator("tbody tr", { hasText: who });
    await expect(line("runner").locator("select")).toHaveValue("a");
    for (const row of await start.locator("tbody tr").all()) if (!/runner|contest check lead/u.test(await row.innerText())) await row.locator("select").selectOption("");
    await expect(start.locator("[name=key]")).toHaveValue("athletics");
    await gm.screenshot({ path: "aia-tmp/shots/contest/start.png" });
    await start.locator("button[data-action=ok]").click();
    const [gms, theirs] = [gm, player].map((page) => page.locator("#sots-extras-contest"));
    await expect(gms.locator("tbody tr")).toHaveCount(2);
    await expect(theirs.locator("tbody tr")).toHaveCount(2);
    const row = (/** @type {import("@playwright/test").Locator} */ app, /** @type {string} */ who) => app.locator("tbody tr", { hasText: who });
    // the foe has no rank, so it goes first; the GM's own number meets it
    await expect(row(theirs, "lead").locator("[data-action=roll]")).toHaveCount(0);
    await row(gms, "runner").locator("[data-field=difficulty]").fill("1");
    await row(gms, "runner").locator("[data-field=difficulty]").press("Tab");
    await expect(row(theirs, "runner").locator(".sots-contest-this b")).toHaveText("1");
    await row(gms, "runner").locator("[data-action=roll]").click();
    await expect(row(theirs, "runner")).toContainText("made it by");
    // the leader is one short, and out of it only if that stands: a best thing in life keeps them in
    await gm.evaluate(async (id) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "rules", { ...g.settings.get("sots-extras", "rules"), bestBonus: 1 });
      await g.actors.get(id).setFlag("sots-extras", "sheet", { best: [{ id: "b1", text: "Plum brandy", mark: false }] });
    }, ids.heroes[0]);
    await expect.poll(() => player.evaluate((id) => /** @type {any} */ (game).settings.get("sots-extras", "rules").bestBonus === 1 && /** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "sheet")?.best?.length, ids.heroes[0])).toBe(1);
    await row(theirs, "lead").locator("[data-action=roll]").click({ button: "right" });
    await player.evaluate(() => /** @type {any} */ (globalThis).Hooks.once("preCreateChatMessage", (/** @type {any} */ m) => {
      void m.updateSource({ "system.difficulty.base": m.rolls[0].total + 1 });
    }));
    await dialog.locator("button[data-action=ok]").click();
    const short = player.locator("#sidebar .chat-message", { has: player.locator("[data-sots-stands]") });
    await expect(short).toHaveCount(1);
    await expect(row(gms, "lead")).not.toContainText("made it by");
    // and rolling again is no way out
    await row(theirs, "lead").locator("[data-action=roll]").click({ button: "right" });
    await expect(player.locator("#notifications")).toContainText("still waits on its card");
    await expect(dialog).toHaveCount(0);
    await short.locator("[data-sots-best]").click();
    await player.locator("#context-menu .context-item", { hasText: "Plum brandy" }).click();
    await expect(row(gms, "lead")).toContainText("made it by 0");
    // the pen: a player has none; with it on, nobody rolls, and nothing goes on until it is off
    const pen = gms.locator(".window-header [data-action=editBoard]");
    const typed = async (/** @type {import("@playwright/test").Locator} */ field, /** @type {string} */ value) => {
      await field.fill(value);
      await field.press("Tab");
    };
    const now = () => gm.evaluate((name) => {
      const c = /** @type {any} */ (game).settings.get("sots-extras", "contest");
      return [c.round, c.over?.length ?? 0, c.rows.map((/** @type {any} */ r) => [r.name.replace(`${name} `, ""), r.last, r.done])];
    }, NAME);
    await expect(theirs.locator(".window-header [data-action=editBoard]")).toHaveCount(0);
    await expect(row(gms, "lead").locator("input")).toHaveCount(0);
    const [, , before] = await now();
    expect(await now()).toEqual([2, 0, [["runner", expect.any(Number), false], ["lead", 0, false]]]);
    await pen.click();
    await expect(pen).toHaveAttribute("aria-pressed", "true");
    await expect(gms.locator("[data-action=roll]")).toHaveCount(0);
    await expect(theirs).toContainText("The GM is changing the contest");
    // a failure typed by mistake ends nothing, and is typed over
    await typed(row(gms, "runner").locator("[data-field=last]"), "-1");
    await expect(row(theirs, "runner")).toContainText("failed by 1");
    await expect(theirs.locator(".sots-contest-over")).toHaveCount(0);
    await typed(row(gms, "runner").locator("[data-field=last]"), String(before[0][1]));
    // emptied or senseless numbers show what is kept
    await typed(gms.locator("[data-field=round]"), "0");
    await expect(gms.locator("[data-field=round]")).toHaveValue("1");
    await typed(gms.locator("[data-field=round]"), "2");
    // a side with nobody is no win: the pen stays on
    await row(gms, "runner").locator("[data-field=side]").selectOption("b");
    await expect(row(theirs, "runner")).toContainText("the other side");
    await pen.click();
    await expect(gm.locator("#notifications")).toContainText("Each side needs someone");
    await expect(pen).toHaveAttribute("aria-pressed", "true");
    await expect(gms.locator("[data-action=end]")).toBeDisabled();
    await row(gms, "runner").locator("[data-field=side]").selectOption("a");
    await expect(row(theirs, "runner")).toContainText("one side");
    // someone comes in, and leaves again
    await row(gms, "helper").locator("[data-field=side]").selectOption("b");
    await expect(row(theirs, "helper")).toHaveCount(1);
    await row(gms, "helper").locator("[data-field=side]").selectOption("");
    await expect(row(theirs, "helper")).toHaveCount(0);
    await gms.screenshot({ path: "aia-tmp/shots/contest/pen.png" });
    // the leader's turn is made anew: Undo gives the points back, the pen sets the round and who tests next
    const spent = await gm.evaluate(() => /** @type {any} */ (game).messages.contents.findLast((/** @type {any} */ m) => m.type === "abilityTest")?.id);
    await gms.evaluate((el) => {
      /** @type {any} */ (globalThis).foundry.applications.instances.get(el.id).setPosition({ left: 20 });
    });
    const undo = gm.locator(`#sidebar .chat-message[data-message-id="${spent}"]`).getByRole("button", { name: "Undo the points" });
    if (await undo.count()) await undo.click();
    await typed(gms.locator("[data-field=round]"), "1");
    await row(gms, "lead").locator("[data-action=up]").click();
    await pen.click();
    await expect.poll(now).toEqual([1, 0, [["runner", before[0][1], true], ["lead", null, false]]]);
    await expect(gms.locator("[data-field=round]")).toHaveCount(0);
    await row(theirs, "lead").locator("[data-action=roll]").click({ button: "right" });
    await player.evaluate(() => /** @type {any} */ (globalThis).Hooks.once("preCreateChatMessage", (/** @type {any} */ m) => {
      void m.updateSource({ "system.difficulty.base": m.rolls[0].total - 2 });
    }));
    await dialog.locator("button[data-action=ok]").click();
    await expect.poll(now).toEqual([2, 0, [["runner", before[0][1], false], ["lead", 2, false]]]);
    // more trouble than any die can meet: the foe fails, and it is over
    await row(gms, "runner").locator("[data-field=extra]").fill("19");
    await row(gms, "runner").locator("[data-field=extra]").press("Tab");
    await expect(row(theirs, "runner").locator(".sots-contest-this b")).toHaveText("20");
    await theirs.screenshot({ path: "aia-tmp/shots/contest/player.png" });
    await gms.screenshot({ path: "aia-tmp/shots/contest/gm.png" });
    await row(gms, "runner").locator("[data-action=roll]").click();
    await expect(theirs.locator(".sots-contest-over")).toContainText("lead");
    // the GM rules otherwise: it goes on
    await row(gms, "runner").locator("[data-action=out]").click();
    await expect(theirs.locator(".sots-contest-over")).toHaveCount(0);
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
      await new Promise((r) => {
        setTimeout(r, 1000);
      });
      await g.scenes.get(got.scene)?.delete();
      for (const id of [...got.heroes, got.foe]) await g.actors.get(id)?.delete();
      await g.actors.getName(`${got.name} latecomer`)?.delete();
    }, { ...ids, name: NAME });
  }
});
