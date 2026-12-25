/**
 * What a chase and a race may hold beside their tests, with made-up people: a
 * chase run with another ability than usual, one left behind who cannot pay,
 * something else done on the run that hinders the others or helps oneself, a
 * fight the winner starts, and a race whose leads add up from Difficulties
 * that differ, a pursuer who loses the trail, and a lead that wins a chase, as a bar. All it made is deleted.
 */
import { expect, test } from "./fixtures.mjs";
import { asParty } from "./made.mjs";

const NAME = "sots-extras chase rules check";
const RULES = { piggyback: 3, chaseTest: 4, chaseAction: 2, generalSpendBonus: 3 };

test("a chase takes any ability, other things done count, and leads add up", { tag: ["@core.59.8", "@core.59.12", "@core.59.16", "@core.62.2", "@core.62.7", "@pbos.56.16", "@antagonist.chase-on-beat.9"] }, async ({ gm, player }) => {
  const ids = await gm.evaluate(async ([name, rules]) => {
    const F = /** @type {any} */ (foundry);
    const g = /** @type {any} */ (game);
    const was = { rules: g.settings.get("sots-extras", "rules"), scene: g.scenes.active?.id ?? null };
    await g.settings.set("sots-extras", "rules", rules);
    const heroes = [];
    for (const [who, rank, points] of /** @type {[string, number, number][]} */ ([["Ada", 8, 5], ["Bo", 3, 0]])) {
      const actor = await F.documents.Actor.create({ name: who, type: "pc" });
      for (let i = 0; i < 100 && actor.items.size < 35; i++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
      await actor.items.getName("Burglary").update({ "system.rating": rank, "system.pool": points });
      heroes.push(actor.id);
    }
    const foe = (await F.documents.Actor.create({ name: "Runner", type: "npc" })).id;
    const scene = await F.documents.Scene.create({ name, width: 1000, height: 800, tokenVision: false });
    await scene.createEmbeddedDocuments("Token", [...heroes, foe].map((id, i) => ({ actorId: id, actorLink: true, name: g.actors.get(id).name, x: 100 + 150 * i, y: 100, disposition: i < 2 ? 1 : -1 })));
    await scene.activate();
    return { was, heroes, foe, scene: scene.id };
  }, /** @type {const} */ ([NAME, RULES]));
  const back = await asParty(gm, ids.heroes);
  const kept = () => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "contest"));
  const who = async (/** @type {string} */ name) => (await kept()).rows.find((/** @type {any} */ r) => r.name === name);
  const open = (/** @type {"chase"|"race"} */ kind) => gm.evaluate(async (k) => {
    const { openPursuit } = await import(new URL("/modules/sots-extras/scripts/rules/chase-app.mjs", location.href).href);
    await openPursuit(k);
  }, kind);
  const app = gm.locator(".sots-pursuit");
  const line = (/** @type {string} */ name) => app.locator(".sots-pursuit-who", { has: gm.locator(".sots-pursuit-name", { hasText: name }) });
  const turn = app.locator(".sots-pursuit-turn");
  const meet = turn.locator(".is-meet b");
  /** Whoever is up rolls from this Difficulty; gives back what the roll came to. */
  const goes = async (/** @type {string} */ name, /** @type {number} */ from) => {
    const c = await kept();
    expect(c.rows.find((/** @type {any} */ r) => r.id === c.up)?.name).toBe(name);
    await turn.locator("[name=difficulty]").fill(String(from));
    await turn.locator("[name=difficulty]").press("Tab");
    await expect.poll(async () => (await who(name)).difficulty).toBe(from);
    await turn.locator(".sots-odds [data-action=roll]").click();
    await expect.poll(async () => {
      const now = await kept();
      return now.up !== c.up || now.round !== c.round || Boolean(now.over);
    }).toBe(true);
    return gm.evaluate(() => Number(/** @type {any} */ (game).messages.contents.findLast((/** @type {any} */ m) => m.rolls.length).rolls[0].total));
  };
  /** Ada does something else on her turn, and it works. */
  const besides = async () => {
    void gm.evaluate(async (id) => {
      const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
      void rollTest(/** @type {any} */ (game).actors.get(id).items.getName("Stealth"), { board: true });
    }, ids.heroes[0]);
    const board = gm.locator("dialog.sots-roll-dialog, .application.sots-roll-dialog").last();
    await board.locator("[name=difficulty]").fill("1");
    await board.locator("button[data-action=ok]").click();
    await expect(turn).toContainText("Stealth: it works");
  };
  /** The GM takes so much off the test of whoever is up. */
  const ease = async (/** @type {number} */ n) => {
    if (!(await turn.locator("[name=mod]").count())) await turn.locator("[data-action=modifier]").click();
    await turn.locator("[name=mod]").fill(String(-n));
    await turn.locator("[name=mod]").press("Tab");
  };
  try {
    await gm.waitForFunction((id) => /** @type {any} */ (globalThis).canvas.ready && /** @type {any} */ (globalThis).canvas.scene?.id === id, ids.scene);
    await open("chase");
    // the lone foe runs, the heroes pursue, and all of it is tested with Burglary
    await expect(line("Runner").locator("select[name=key]")).toBeVisible();
    for (const name of ["Runner", "Ada", "Bo"]) {
      await line(name).locator("select[name=key]").selectOption("burglary");
      await expect(line(name).locator("select[name=key]")).toHaveValue("burglary");
    }
    await line("Bo").locator("[data-action=pick]").click();
    await app.getByRole("button", { name: "Goes with Ada", exact: true }).click();
    await expect(app.locator(".sots-pursuit-link")).toHaveCount(1);
    await app.locator("[data-action=begin]").click();
    await expect(turn.locator(".sots-board-head b")).toHaveText("Burglary");
    expect((await kept()).rows.map((/** @type {any} */ r) => r.key)).toEqual(["burglary", "burglary", "burglary"]);
    await goes("Runner", 1);

    // Bo has nothing to pay with: the test is harder for both, or he is left behind
    await expect(turn).toContainText("Bo can't pay");
    await expect(meet).toHaveText("7");
    await app.getByRole("button", { name: "Leave Bo behind" }).click();
    await expect(meet).toHaveText("4");
    expect((await who("Bo")).out?.why).toBe("left");

    // something else done makes her own test harder, and theirs after it when it hinders them
    await besides();
    await expect(meet).toHaveText("6");
    await expect(turn.locator("select[name=does]")).toHaveValue("harder");
    await ease(5);
    await goes("Ada", 1);
    await expect(meet).toHaveText("3");
    await ease(5);
    await goes("Runner", 1);
    // or it helps her own next test
    await besides();
    await turn.locator("select[name=does]").selectOption("own");
    await expect.poll(async () => (await kept()).acts[0]?.does).toBe("own");
    await ease(5);
    await goes("Ada", 1);
    await goes("Runner", 1);
    await turn.locator("[name=difficulty]").fill("6");
    await turn.locator("[name=difficulty]").press("Tab");
    await expect(meet).toHaveText("4");
    await goes("Ada", 1);

    // caught, the foe fights: the one who won the chase goes first, and not the one left behind
    await goes("Runner", 40);
    await app.locator(".sots-pursuit-loser", { hasText: "Runner" }).locator("[data-k=fight]").click();
    await expect(app.locator(".sots-pursuit-sheet")).toContainText("Ada won the chase, so goes first.");
    // no book gives the ranges: they start blank
    for (const range of await app.locator("[data-range]").all()) await expect(range).toHaveValue("");
    await app.locator("[data-action=fight]").click();
    await expect(gm.locator("#sidebar .chat-message", { hasText: "Ada won the chase, so goes first." })).toHaveCount(1);
    await expect(app).toHaveCount(0);

    // a race of two rounds, a Difficulty for each side: the lone foe is in it from the start, as the heroes are
    await open("race");
    await line("Bo").locator("[data-action=pick]").click();
    await app.getByRole("button", { name: "Leave out" }).click();
    await expect(app.locator(".sots-pursuit-list .sots-pursuit-name")).toHaveText(["Runner", "Ada"]);
    // no book gives a number of rounds: it starts once the GM has said one
    await expect(app.locator("[name=rounds]")).toHaveValue("");
    await expect(app.locator("[data-action=begin]")).toBeDisabled();
    await app.locator("[name=rounds]").fill("2");
    await app.locator("[name=rounds]").press("Tab");
    await app.locator("[data-action=begin]").click();
    /** @type {Record<string, number>} */
    const leads = { Runner: 0, Ada: 0 };
    for (const round of [1, 2]) {
      await expect.poll(async () => (await kept()).round).toBe(round);
      for (const [name, difficulty] of /** @type {const} */ ([["Runner", 0], ["Ada", 1]])) {
        leads[name] = leads[name] + (await goes(name, difficulty)) - difficulty;
        await expect(line(name).locator("b[style]"), `${name}, round ${round}`).toHaveText(String(leads[name]));
      }
    }
    const [runner, ada] = [leads.Runner, leads.Ada];
    await expect(app.locator(".sots-pursuit-sheet h3")).toContainText(runner === ada ? "tie" : `${runner > ada ? "Runner" : "Ada"} won the race`);
    await app.locator("[data-action=putAway]").click();
    await expect(app).toHaveCount(0);

    // a pursuer who passes, but whom the one ahead beats by enough, loses the trail
    await open("chase");
    for (const name of ["Runner", "Ada"]) await line(name).locator("select[name=key]").selectOption("burglary");
    await line("Bo").locator("[data-action=pick]").click();
    await app.getByRole("button", { name: "Leave out" }).click();
    // how much is the GM's to say: the list offers no number of a book's
    await expect(app.locator("select[name=trail] option")).toHaveText(["Off", "Custom"]);
    await app.locator("select[name=trail]").selectOption("custom");
    await app.locator("input[name='trail.n']").fill("3");
    await app.locator("input[name='trail.n']").press("Tab");
    await app.locator("[data-action=begin]").click();
    await expect.poll(async () => (await kept()).trail).toBe(3);
    await expect(app.locator(".sots-pursuit-lead"), "nobody wins it by a lead").toHaveCount(0);
    await ease(30);
    await goes("Runner", 1);
    await ease(5);
    await goes("Ada", 1);
    expect((await who("Ada")).out?.why).toBe("lost");
    await expect(app.locator(".sots-pursuit-say")).toContainText("Lost the trail: Ada.");
    await app.locator("[data-action=putAway]").click();
    await expect(app).toHaveCount(0);

    // one that the runner wins by a lead shows it as a bar on every seat, its own end at that number and the other open
    await open("chase");
    for (const name of ["Runner", "Ada"]) await line(name).locator("select[name=key]").selectOption("burglary");
    await line("Bo").locator("[data-action=pick]").click();
    await app.getByRole("button", { name: "Leave out" }).click();
    await app.locator("select[name=wins][data-pools=a]").selectOption("lead");
    // it waits for the number the lead has to reach
    await expect(app.locator("[data-action=begin]")).toBeDisabled();
    await app.locator("input[data-pools=a][name=at]").fill("60");
    await app.locator("input[data-pools=a][name=at]").press("Tab");
    await app.locator("[data-action=begin]").click();
    const bars = [app, player.locator("#sots-extras-chase")].map((x) => x.locator(".sots-pursuit-lead"));
    for (const bar of bars) {
      await expect(bar.locator(".sots-pursuit-ahead")).toHaveText("Runners: total lead 0 of 60");
      await expect(bar.locator(".sots-pursuit-end")).toHaveText(["Caught", "Got away"]);
      await expect(bar.locator("small").first()).toHaveText("0");
      await expect(bar.locator("small").last()).toHaveText("60");
    }
    const rolled = (await goes("Runner", 1)) - 1;
    await goes("Ada", 1);
    // what the pursuer made takes nothing off it, and it grows from the start toward the runners' end
    for (const bar of bars) {
      await expect(bar.locator(".sots-pursuit-ahead")).toHaveText(`Runners: total lead ${rolled} of 60`);
      expect(await bar.locator(".sots-pursuit-meter i").evaluateAll((all) => all.map((el) => ["at", "n"].map((k) => Number(getComputedStyle(el).getPropertyValue(`--sots-extras-${k}`)).toFixed(3))))).toEqual([["0.000", (rolled / 60).toFixed(3)]]);
    }
    await app.screenshot({ path: "aia-tmp/shots/chase-lead.png" });
    // made a race, it too waits for its rounds
    await expect(app.locator("[data-action=race]")).toBeDisabled();
    await app.locator("[name=raceRounds]").fill("4");
    await app.locator("[name=raceRounds]").press("Tab");
    await app.locator("[data-action=race]").click();
    await expect.poll(async () => [(await kept()).kind, (await kept()).rounds]).toEqual(["race", 4]);
    await expect(app.locator(".sots-pursuit-lead")).toHaveCount(0);
    await app.locator("[data-action=end]").click();
    await app.locator("[data-action=putAway]").click();
    await expect(app).toHaveCount(0);
  } finally {
    await back();
    await gm.evaluate(async (got) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "contest", {});
      await g.settings.set("sots-extras", "rules", got.was.rules);
      for (const c of g.combats.filter((/** @type {any} */ x) => x.scene?.id === got.scene)) await c.delete();
      if (got.was.scene) await g.scenes.get(got.was.scene)?.activate();
      else await g.scenes.active?.update({ active: false });
      await new Promise((r) => {
        setTimeout(r, 1000);
      });
      await g.scenes.get(got.scene)?.delete();
      for (const id of [...got.heroes, got.foe]) await g.actors.get(id)?.delete();
    }, ids);
  }
});
