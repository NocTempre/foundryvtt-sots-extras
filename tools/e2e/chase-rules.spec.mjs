/**
 * What a chase and a race may hold beside their tests, with made-up people: a
 * chase run with another ability than usual, one left behind who cannot pay,
 * something else done on the run that hinders the others or helps oneself, a
 * fight the winner starts, and a race whose leads add up from Difficulties
 * that differ, a pursuer who loses the trail, and a lead that wins a chase, as a
 * bar. All it made is deleted.
 */
import { cardsIn, expect, test } from "./fixtures.mjs";
import { away, begin, goes, kept, light, openBoard, pen, put, putOn, rowOf, rule, say, sides, toTab, typed } from "./chase-board.mjs";
import { asParty } from "./made.mjs";

const NAME = "sots-extras chase rules check";
const RULES = { piggyback: 3, piggybackCost: 1, chaseTest: 4, chaseAction: 2, generalSpendBonus: 3 };

test("a chase takes any ability, other things done count, and leads add up", { tag: ["@core.59.8", "@core.59.12", "@core.59.16", "@core.62.2", "@core.62.7", "@pbos.56.16", "@antagonist.chase-on-beat.9", "@antagonist.chase-pen.7", "@antagonist.chase-pen.11", "@antagonist.chase-pen.15"] }, async ({ gm, player }) => {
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
  const who = async (/** @type {string} */ name) => (await kept(gm)).rows.find((/** @type {any} */ r) => r.name === name);
  const app = gm.locator("#sots-extras-chase");
  const turn = app.locator(".sots-pursuit-turn");
  const meet = turn.locator(".is-meet b");
  /** Whoever is up rolls from this Difficulty; gives back what the roll came to. */
  const rolls = async (/** @type {string} */ name, /** @type {number} */ from) => {
    await goes(gm, name, from);
    return gm.evaluate(() => Number(/** @type {any} */ (game).messages.contents.findLast((/** @type {any} */ m) => m.rolls.length).rolls[0].total));
  };
  /** Sets up Ada after the Runner, with Bo along or left out, all on Burglary. */
  const open = async (bo = false) => {
    await openBoard(gm);
    await rule(app, "key", "all", { key: "burglary" });
    for (const [name, side] of [["Runner", "a"], ["Ada", "b"], ...(bo ? [["Bo", "b"]] : [])]) await put(app, name, side);
  };
  /** Ada does something else on her turn, and it works. */
  const besides = async () => {
    void gm.evaluate(async (id) => {
      const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href);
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
  /** Ada's test of round 1 is made anew: its Undo, then with the pen the round, whose turn it is and the lead go back by hand. */
  const anew = async () => {
    const pool = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Burglary").system.pool, ids.heroes[0]);
    const left = await pool();
    await gm.evaluate(() => {
      const { ui, foundry: F } = /** @type {any} */ (globalThis);
      F.applications.instances.get("sots-extras-chase").setPosition({ left: 20 });
      ui.sidebar.expand?.();
      ui.sidebar.changeTab("chat", "primary");
    });
    await cardsIn(gm);
    await gm.locator("#sidebar #chat .chat-message", { has: gm.getByRole("button", { name: "Undo" }) }).last().getByRole("button", { name: "Undo" }).click();
    await expect.poll(pool, "the point comes back").toBe(left + 1);
    expect((await kept(gm)).round, "and the race stays where it was").toBe(2);
    await pen(app, true);
    await typed(app.locator("[name=round]"), 1);
    await rowOf(app, "Ada").locator("[data-mark=up]").click();
    await expect(rowOf(app, "Ada").locator("[data-mark=up]")).toHaveAttribute("aria-pressed", "true");
    await typed(rowOf(app, "Ada").locator("[name=lead]"), 0);
    // what she has left is her own number, on her sheet as here
    await typed(rowOf(app, "Ada").locator("[name=points]"), left);
    await expect.poll(pool).toBe(left);
    await expect(player.locator("#sots-extras-chase")).toContainText("The GM is changing the chase");
    await pen(app, false);
    const now = await kept(gm);
    expect([now.round, now.rows.find((/** @type {any} */ r) => r.id === now.up).name]).toEqual([1, "Ada"]);
  };
  try {
    await gm.waitForFunction((id) => /** @type {any} */ (globalThis).canvas.ready && /** @type {any} */ (globalThis).canvas.scene?.id === id, ids.scene);
    await open(true);
    for (const x of ["fail", "act", "link"]) await rule(app, x, "all");
    await toTab(app, "who");
    await light(app, "Ada");
    await putOn(app, "Bo", "Ada");
    await expect(app.locator(".sots-chase-who.is-with")).toHaveCount(1);
    await begin(app);
    await expect(turn.locator(".sots-board-head b")).toHaveText("Burglary");
    expect((await kept(gm)).rows.map((/** @type {any} */ r) => r.key)).toEqual(["burglary", "burglary", "burglary"]);
    await rolls("Runner", 1);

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
    await rolls("Ada", 1);
    await expect(meet).toHaveText("3");
    await ease(5);
    await rolls("Runner", 1);
    // or it helps her own next test
    await besides();
    await turn.locator("select[name=does]").selectOption("own");
    await expect.poll(async () => (await kept(gm)).acts[0]?.does).toBe("own");
    await ease(5);
    await rolls("Ada", 1);
    await rolls("Runner", 1);
    await turn.locator("[name=difficulty]").fill("6");
    await turn.locator("[name=difficulty]").press("Tab");
    await expect(meet).toHaveText("4");
    await rolls("Ada", 1);

    // caught, the foe fights: the one who won the chase goes first, and not the one left behind
    await rolls("Runner", 40);
    await app.locator(".sots-pursuit-loser", { hasText: "Runner" }).locator("[data-k=fight]").click();
    await expect(app.locator(".sots-pursuit-sheet")).toContainText("Ada won the chase, so goes first.");
    // no book gives the ranges: where the table plays with them, they start blank
    expect(await app.locator("[data-range]").evaluateAll((all) => all.map((el) => /** @type {HTMLInputElement} */ (el).value).filter(Boolean))).toEqual([]);
    await app.locator("[data-action=fight]").click();
    await expect(gm.locator("#sidebar .chat-message", { hasText: "Ada won the chase, so goes first." })).toHaveCount(1);
    await expect(app).toHaveCount(0);

    // a race of two rounds, a Difficulty for each: everyone is on one side
    await openBoard(gm);
    await sides(app, "one");
    for (const name of ["Runner", "Ada"]) await put(app, name, "b");
    await rule(app, "key", "all", { key: "burglary" });
    // no book gives a number of rounds: it starts once the GM has said one
    await rule(app, "rounds", "all");
    await expect(app.locator("[name='all.rounds.n']")).toHaveValue("");
    await expect(app.locator("[data-action=begin]")).toBeDisabled();
    await expect(app.locator(".sots-chase-need")).toHaveText("Everyone: fill in the empty box");
    await say(app, "all.rounds.n", 2);
    await begin(app);
    /** @type {Record<string, number>} */
    const leads = { Runner: 0, Ada: 0 };
    for (const round of [1, 2]) {
      await expect.poll(async () => (await kept(gm)).round).toBe(round);
      for (const [name, difficulty] of /** @type {const} */ ([["Runner", 0], ["Ada", 1]])) {
        if (round === 1 && name === "Ada") {
          await turn.locator("[data-stack='1']").click();
          await rolls(name, difficulty);
          await anew();
        }
        leads[name] = leads[name] + (await rolls(name, difficulty)) - difficulty;
        if (round === 1) await expect(rowOf(app, name).locator("small"), name).toHaveText(new RegExp(`total lead ${leads[name]}$`, "u"));
      }
    }
    const [runner, ada] = [leads.Runner, leads.Ada];
    await expect(app.locator(".sots-pursuit-sheet h3")).toContainText(runner === ada ? "tie" : `${runner > ada ? "Runner" : "Ada"} won`);
    await away(app);

    // a pursuer who passes, but whom the one ahead beats by enough, loses the trail
    await open();
    await rule(app, "fail", "all");
    await rule(app, "beat", "b", { n: 3 });
    await begin(app);
    await expect(app.locator(".sots-pursuit-lead"), "nobody wins it by a lead").toHaveCount(0);
    await ease(30);
    await rolls("Runner", 1);
    await ease(5);
    await rolls("Ada", 1);
    expect((await who("Ada")).out?.why).toBe("lost");
    await expect(rowOf(app, "Ada")).toContainText("lost the trail");
    await away(app);

    // one that the quarry wins by a lead shows it as a bar on every seat, its own end at that number and the other open
    await open();
    await rule(app, "fail", "all");
    await rule(app, "lead", "a");
    // it waits for the number the lead has to reach
    await expect(app.locator("[data-action=begin]")).toBeDisabled();
    await say(app, "a.lead.n", 60);
    // each way to win says how it joins the one above it, and that is the GM's
    const joins = app.locator("[data-rule=lead][data-on=a] .sots-gender");
    await expect(joins.locator("input:checked")).toHaveValue("or");
    await expect(joins.locator("input").first()).toBeEnabled();
    // what always holds has no other way to be, so there is no way in
    const held = app.locator("[data-rule=fail] .sots-lock");
    await expect(held.locator("input").first()).toBeDisabled();
    await expect(held).toContainText("always holds");
    await expect(held.locator("[data-lock-key]")).toHaveCount(0);
    await begin(app);
    const bars = [app, player.locator("#sots-extras-chase")].map((x) => x.locator(".sots-pursuit-lead"));
    for (const bar of bars) {
      await expect(bar.locator(".sots-pursuit-ahead")).toHaveText("Runner: total lead 0 of 60");
      await expect(bar.locator(".sots-pursuit-end")).toHaveText(["Caught", "Got away"]);
      await expect(bar.locator("small").first()).toHaveText("0");
      await expect(bar.locator("small").last()).toHaveText("60");
    }
    const rolled = (await rolls("Runner", 1)) - 1;
    await rolls("Ada", 1);
    // what the pursuer made takes nothing off it, and it grows from the start toward the quarry's end
    for (const bar of bars) {
      await expect(bar.locator(".sots-pursuit-ahead")).toHaveText(`Runner: total lead ${rolled} of 60`);
      expect(await bar.locator(".sots-pursuit-meter i").evaluateAll((all) => all.map((el) => ["at", "n"].map((k) => Number(getComputedStyle(el).getPropertyValue(`--sots-extras-${k}`)).toFixed(3))))).toEqual([["0.000", (rolled / 60).toFixed(3)]]);
    }
    await app.screenshot({ path: "aia-tmp/shots/chase-lead.png" });
    // with the pen on a lead past the end ends nothing, and can be corrected; left standing, it wins
    await pen(app, true);
    await toTab(app, "who");
    await typed(rowOf(app, "Runner").locator("[name=lead]"), 60);
    expect((await kept(gm)).over).toBeNull();
    await typed(rowOf(app, "Runner").locator("[name=lead]"), 5);
    // the rule taken out and put back finds the lead as it was
    await toTab(app, "rules");
    await app.locator("[data-rule=lead] [data-action=out]").click();
    await rule(app, "lead", "a", { n: 60 });
    await toTab(app, "who");
    await expect(rowOf(app, "Runner").locator("[name=lead]")).toHaveValue("5");
    await pen(app, false);
    expect((await kept(gm)).over).toBeNull();
    // a round limit put in while it runs counts from the round it came in
    await pen(app, true);
    await rule(app, "rounds", "all", { n: 4 });
    await pen(app, false);
    await expect(app.locator(".window-title")).toHaveText("Chase, round 2 of 5");
    await pen(app, true);
    // how it joins is locked; the GM picks it by hand, and puts it back
    const limit = app.locator("[data-rule=rounds] .sots-lock");
    const joined = async () => (await kept(gm)).rules.filter((/** @type {any} */ x) => x.rule === "rounds").map((/** @type {any} */ x) => [x.hand, x.join])[0];
    await expect(limit).toContainText("ends it alone");
    await limit.click({ button: "right" });
    await expect.poll(joined).toEqual([true, "or"]);
    await expect(limit).toContainText("by hand");
    await app.screenshot({ path: "aia-tmp/shots/chase-join-by-hand.png" });
    await limit.locator("label", { hasText: "and" }).click();
    await expect.poll(joined).toEqual([true, "and"]);
    await limit.locator("[data-lock-key]").click();
    await expect.poll(joined).toEqual([false, ""]);
    await expect(limit).toContainText("ends it alone");
    await toTab(app, "who");
    await typed(rowOf(app, "Runner").locator("[name=lead]"), 60);
    await pen(app, false);
    await expect(app.locator(".sots-pursuit-sheet h3")).toContainText("Runner");
    await away(app);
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
