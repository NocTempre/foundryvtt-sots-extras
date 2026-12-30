/**
 * Working together and contests, with made-up values: a hero asks the others
 * in on a test, one helps and one cannot pay; then a contest on both seats, with
 * a failure a best thing in life mends, a turn the GM makes anew with the pen,
 * and a foe who fails. All it made is deleted.
 */
import fs from "node:fs";
import { away, begin, goes, kept, light, listOf, names, openBoard, pen, put, rowOf, toTab, typed } from "./chase-board.mjs";
import { expect, test } from "./fixtures.mjs";
import { undoLine } from "./undo-line.mjs";

const NAME = "sots-extras contest check";
// a test a hero always passes (the die and the points), and one a foe's bare die never does
const RULES = { piggyback: 3, helpLost: 1, chaseTest: 5, chaseAction: 4 };

test("heroes work together on a test, and a contest runs on both seats", { tag: ["@core.58.9", "@core.58.13", "@core.58.17", "@core.59.3", "@antagonist.contest-board.15", "@antagonist.contest-board.18"] }, async ({ gm, player }) => {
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
      const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href);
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
    // an answer while the leader's window is open is in no roll: it costs nothing, and what was spent elsewhere meanwhile stays spent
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
    await expect.poll(late).toBe(3);
    await gm.evaluate((name) => /** @type {any} */ (game).actors.getName(`${name} latecomer`).items.getName("Athletics").update({ "system.pool": 1 }).then(() => undefined), NAME);
    await dialog.locator("[name=spend]").fill("2");
    await dialog.locator("button[data-action=ok]").click();
    await expect.poll(late).toBe(2);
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
    await openBoard(gm, "contest");
    const [gms, theirs] = [gm, player].map((page) => page.locator("#sots-extras-chase"));
    const [LEAD, HELPER, FOE] = [`${NAME} lead`, `${NAME} helper`, "runner"];
    // the three heroes, the one who came late, and the foe
    await expect(names(gms, "")).toHaveCount(5);
    await expect(gms.locator("[data-action=begin]")).toBeDisabled();
    await put(gms, FOE, "a");
    await put(gms, LEAD, "b");
    // each row says what it is tested with, the points there are for it, and the Talent its rank opens
    await expect(rowOf(gms, LEAD).locator("[name=key]")).toHaveValue("athletics");
    await expect(rowOf(gms, LEAD).locator(".sots-chase-pick > .sots-coin")).toHaveText(String(await pool(0)));
    await expect(rowOf(gms, LEAD).locator(".sots-talent")).toHaveCount(1);
    await toTab(gms, "rules");
    // it begins with the one rule a contest is, and offers only what a contest has
    await expect(gms.locator("[data-rule=fail][data-on=all]")).toHaveCount(1);
    await expect(gms.locator(".sots-chase-chip")).toHaveText([/Test with one ability/u, /One Difficulty/u, /Groups/u]);
    await gm.screenshot({ path: "aia-tmp/shots/contest/start.png" });
    await begin(gms);
    await expect(gms.locator(".window-title")).toHaveText("Contest, round 1");
    await expect(rowOf(theirs, LEAD).locator(".sots-talent")).toHaveCount(1);
    // the foe has no rank, so it goes first
    await expect(theirs.locator("[data-action=roll]")).toHaveCount(0);
    await goes(gm, FOE, 1);
    await expect(rowOf(theirs, FOE)).toContainText("made it by");
    // the leader is one short, and out of it only if that stands: a best thing in life keeps them in
    await gm.evaluate(async (id) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "rules", { ...g.settings.get("sots-extras", "rules"), bestBonus: 1 });
      await g.actors.get(id).setFlag("sots-extras", "sheet", { best: [{ id: "b1", text: "Plum brandy", mark: false }] });
    }, ids.heroes[0]);
    await expect.poll(() => player.evaluate((id) => /** @type {any} */ (game).settings.get("sots-extras", "rules").bestBonus === 1 && /** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "sheet")?.best?.length, ids.heroes[0])).toBe(1);
    const roll = theirs.locator(".sots-odds [data-action=roll]");
    const own = player.locator("dialog.sots-roll-dialog, .application.sots-roll-dialog");
    /** The player's roll comes out this much over its Difficulty. */
    const rolls = async (/** @type {number} */ over) => {
      await roll.click({ button: "right" });
      await player.evaluate((n) => /** @type {any} */ (globalThis).Hooks.once("preCreateChatMessage", (/** @type {any} */ m) => {
        void m.updateSource({ "system.difficulty.base": m.rolls[0].total - n });
      }), over);
      await own.locator("button[data-action=ok]").click();
    };
    const now = () => gm.evaluate((name) => {
      const c = /** @type {any} */ (game).settings.get("sots-extras", "contest");
      return [c.round, c.over?.length ?? 0, ...["runner", `${name} lead`].map((x) => c.rows.find((/** @type {any} */ r) => r.name === x)).map((/** @type {any} */ r) => [r.last, r.done, c.up === r.id])];
    }, NAME);
    const [, , [made]] = await now();
    await rolls(-1);
    const short = player.locator("#sidebar .chat-message", { has: player.locator("[data-sots-stands]") });
    await expect(short).toHaveCount(1);
    expect(await now()).toEqual([1, 0, [made, true, false], [null, false, true]]);
    // and rolling again is no way out
    await roll.click({ button: "right" });
    await expect(player.locator("#notifications")).toContainText("still waits on its card");
    await expect(own).toHaveCount(0);
    // the board off the chat
    await player.evaluate(() => {
      /** @type {any} */ (foundry).applications.instances.get("sots-extras-chase").setPosition({ left: 20, top: 5 });
    });
    await short.locator("[data-sots-best]").click();
    await player.locator("#context-menu .context-item", { hasText: "Plum brandy" }).click();
    await expect.poll(now).toEqual([2, 0, [made, false, true], [0, false, false]]);
    // the pen: a player has none; with it on, nobody rolls, and nothing goes on until it is off
    await expect(theirs.locator(".window-header [data-action=editBoard]")).toHaveCount(0);
    await expect(rowOf(gms, LEAD).locator("input")).toHaveCount(0);
    await pen(gms, true);
    await expect(gms.locator("[data-action=roll]")).toHaveCount(0);
    await expect(theirs).toContainText("The GM is changing the contest");
    await expect(rowOf(gms, LEAD).locator(".sots-talent")).toHaveCount(1);
    // a side with nobody is no win: the pen stays on, and it says what is missing
    await put(gms, FOE, "b");
    await gms.locator(".window-header [data-action=editBoard]").click();
    await expect(gms.locator(".sots-chase-need")).toHaveText("The other side: put someone in");
    await expect(gms.locator(".window-header [data-action=editBoard]")).toHaveAttribute("aria-pressed", "true");
    await put(gms, FOE, "a");
    await expect(gms.locator(".sots-chase-need")).toHaveCount(0);
    // no number stands by those who test nothing
    await expect(listOf(gms, "").locator("input")).toHaveCount(0);
    // someone comes in, and leaves again
    await put(gms, HELPER, "b");
    await expect(names(theirs, "b")).toHaveText([LEAD, HELPER]);
    await put(gms, HELPER, "");
    await expect(names(theirs, "b")).toHaveText([LEAD]);
    await gms.screenshot({ path: "aia-tmp/shots/contest/pen.png" });
    // the leader's turn is made anew: Undo gives the points back, the pen sets the round and who tests next
    const spent = await gm.evaluate(() => /** @type {any} */ (game).messages.contents.findLast((/** @type {any} */ m) => m.type === "abilityTest")?.id);
    await gms.evaluate((el) => {
      /** @type {any} */ (globalThis).foundry.applications.instances.get(el.id).setPosition({ left: 20 });
    });
    const undo = gm.locator(`#sidebar .chat-message[data-message-id="${spent}"]`).getByRole("button", { name: "Undo the points" });
    if (await undo.count()) await undo.click();
    await typed(gms.locator("[name=round]"), 1);
    await light(gms, LEAD, "up");
    await pen(gms, false);
    await expect.poll(now).toEqual([1, 0, [made, true, false], [null, false, true]]);
    await rolls(2);
    await expect.poll(now).toEqual([2, 0, [made, false, true], [2, false, false]]);
    // more trouble than any die can meet: the foe fails, and it is over, with nobody to chase or fight
    await gms.locator("[data-action=modifier]").click();
    await typed(gms.locator("[name=mod]"), 19);
    await expect(theirs.locator(".sots-chase-who.is-up")).toContainText("needs 20");
    await theirs.screenshot({ path: "aia-tmp/shots/contest/player.png" });
    await gms.screenshot({ path: "aia-tmp/shots/contest/gm.png" });
    await gms.locator(".sots-odds [data-action=roll]").click();
    await expect(theirs.locator(".sots-pursuit-sheet h3")).toHaveText(`They win: ${LEAD}.`);
    await expect(rowOf(theirs, FOE)).toContainText(/out · failed by \d/u);
    await expect(gms.locator(".sots-pursuit-loser, [data-action=fight], [data-what]")).toHaveCount(0);
    // the pen was for one under way, and says so; the GM's right click takes it up again all the same
    const lock = gms.locator(".window-header .sots-lock");
    await expect(gms.locator(".window-header [data-action=editBoard]")).toBeDisabled();
    await expect(lock).toContainText("it is over");
    await lock.click({ button: "right" });
    await expect(lock).toContainText("by hand");
    await gms.screenshot({ path: "aia-tmp/shots/contest/over-by-hand.png" });
    await pen(gms, true);
    await expect(lock).toHaveCount(0);
    await put(gms, FOE, "a");
    await pen(gms, false);
    expect((await kept(gm)).over).toBeNull();
    // left as it was once more, it ends by the same again
    await pen(gms, true);
    await put(gms, FOE, "");
    await gms.locator(".window-header [data-action=editBoard]").click();
    await away(gms);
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
