/**
 * What the antagonist found in chases, races and contests: a boost undone once
 * it was used, points that look like another's, two tests of one turn at once,
 * someone deleted on their turn, a fight set up twice, a number of rounds that
 * cannot be, a foe's rank in a contest, and a crowd on a small screen. Made-up
 * people and values; all it made is deleted.
 */
import { cardsIn, expect, test } from "./fixtures.mjs";
import { asParty } from "./made.mjs";

/** @typedef {import("@playwright/test").Page} Page */
/** @typedef {import("@playwright/test").Locator} Locator */
/** @typedef {{name: string, rank?: number, points?: number, pools?: any[], items?: any[]}} Who rank and points: a hero's Athletics; pools and items: a foe's */

const RULES = { piggyback: 3, chaseTest: 4, chaseAction: 2, chaseMalus: 10, malusGeneral: 2, generalSpendBonus: 3 };
const own = (/** @type {number} */ n) => ({ id: "own", name: "Made-up dread", value: n, max: n });
const run = (/** @type {number} */ n) => ({ id: "run", key: "athletics", name: "Athletics", value: n, max: n });

/**
 * A scene with these people on it, the heroes the player's and the party.
 * @param {Page} gm
 * @param {Page} player
 * @param {string} name
 * @param {Who[]} heroes
 * @param {Who[]} foes
 */
async function stage(gm, player, name, heroes, foes) {
  const user = await player.evaluate(() => String(/** @type {any} */ (game).user.id));
  const made = await gm.evaluate(async ([title, owner, rules, pcs, npcs]) => {
    const F = /** @type {any} */ (foundry);
    const g = /** @type {any} */ (game);
    const was = { rules: g.settings.get("sots-extras", "rules"), scene: g.scenes.active?.id ?? null };
    await g.settings.set("sots-extras", "rules", rules);
    /** @type {Record<string, string>} */
    const actors = {};
    for (const h of /** @type {any[]} */ (pcs)) {
      const actor = await F.documents.Actor.create({ name: h.name, type: "pc", ownership: { default: 0, [owner]: 3 } });
      for (let i = 0; i < 100 && actor.items.size < 35; i++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
      await actor.items.getName("Athletics").update({ "system.rating": h.rank, "system.pool": h.points });
      const spare = actor.items.find((/** @type {any} */ i) => i.type === "investigativeAbility" && i.flags["sots-extras"]?.key !== "corruption");
      await spare.update({ "system.rating": 2, "system.pool": 2 });
      actors[h.name] = actor.id;
    }
    for (const f of /** @type {any[]} */ (npcs)) actors[f.name] = (await F.documents.Actor.create({ name: f.name, type: "npc", items: f.items ?? [], flags: { "sots-extras": { foe: { pools: f.pools ?? [] } } } })).id;
    const scene = await F.documents.Scene.create({ name: title, width: 1200, height: 800, tokenVision: false });
    await scene.createEmbeddedDocuments("Token", Object.entries(actors).map(([who, id], i) => ({ actorId: id, actorLink: true, name: who, x: 100 + 100 * (i % 8), y: 100 + 150 * Math.floor(i / 8), disposition: g.actors.get(id).type === "pc" ? 1 : -1 })));
    await scene.activate();
    return { was, actors, scene: scene.id };
  }, /** @type {const} */ ([name, user, RULES, heroes, foes]));
  const party = await asParty(gm, heroes.map((h) => made.actors[h.name]));
  const clear = async () => {
    await party();
    await gm.evaluate(async (got) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "contest", {});
      await g.settings.set("sots-extras", "rules", got.was.rules);
      for (const app of /** @type {any} */ (foundry).applications.instances.values()) if (app.id === "sots-extras-chase" || app.id === "sots-extras-race") await app.close();
      for (const c of g.combats.filter((/** @type {any} */ x) => x.scene?.id === got.scene)) await c.delete();
      if (got.was.scene) await g.scenes.get(got.was.scene)?.activate();
      else await g.scenes.active?.update({ active: false });
      await new Promise((r) => {
        setTimeout(r, 1000);
      });
      await g.scenes.get(got.scene)?.delete();
      for (const id of Object.values(got.actors)) await g.actors.get(id)?.delete();
    }, made);
  };
  for (const page of [gm, player]) {
    await page.waitForFunction((id) => /** @type {any} */ (globalThis).canvas.ready && /** @type {any} */ (globalThis).canvas.scene?.id === id, made.scene);
    await page.evaluate(async () => {
      // Foundry asks a player without a character to pick one
      for (const a of /** @type {any} */ (foundry).applications.instances.values()) if (a.constructor.name === "UserConfig") await a.close();
      const ui = /** @type {any} */ (globalThis).ui;
      ui.sidebar.expand?.();
      ui.sidebar.changeTab("chat", "primary");
    });
  }
  return { ...made, clear };
}

const kept = (/** @type {Page} */ gm) => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "contest"));
const rowOf = async (/** @type {Page} */ gm, /** @type {string} */ name) => (await kept(gm)).rows.find((/** @type {any} */ r) => r.name === name);

/**
 * Puts a chase or a race under way as it stands, its rows by name.
 * @param {Page} gm
 * @param {Record<string, string>} actors
 * @param {any} contest its rows' uuids are filled in, `of` for one that goes by another name
 * @param {boolean} [begins] whether its first turn is still to come
 */
const under = (gm, actors, contest, begins = true) =>
  gm.evaluate(async ([ids, c, first]) => {
    const math = await import(new URL("/modules/sots-extras/scripts/rules/chase-math.mjs", location.href).href);
    const { keep } = await import(new URL("/modules/sots-extras/scripts/rules/chase.mjs", location.href).href);
    const rows = c.rows.map((/** @type {any} */ r) => ({ id: r.name, key: "athletics", ability: "Athletics", difficulty: 1, uuid: `Actor.${ids[r.of ?? r.name]}`, ...r }));
    const whole = math.contestFrom({ ...c, rows });
    await keep(first ? math.started(whole) : whole);
  }, /** @type {const} */ ([actors, contest, begins]));

const poolOf = (/** @type {Page} */ gm, /** @type {string} */ id) => gm.evaluate((a) => /** @type {any} */ (game).actors.get(a).items.getName("Athletics").system.pool, id);
const dreadOf = (/** @type {Page} */ gm, /** @type {string} */ id) => gm.evaluate((a) => /** @type {any} */ (game).actors.get(a).getFlag("sots-extras", "foe").pools[0].value, id);
const line = (/** @type {Locator} */ app, /** @type {string} */ name) => app.locator(".sots-pursuit-who", { has: app.page().locator(".sots-pursuit-name", { hasText: name }) });

test("a used boost stays paid for, a hero's points are no foe's, and a side has one Investigative point", { tag: ["@antagonist.contests.1", "@antagonist.contests.3", "@antagonist.contests.4", "@antagonist.contests.14"] }, async ({ gm, player }) => {
  const { actors, clear } = await stage(gm, player, "sots-extras chase boosts", [{ name: "Ada", rank: 8, points: 6 }, { name: "Bo", rank: 3, points: 3 }], [{ name: "Runner", pools: [own(16)] }]);
  const [chase, theirs] = [gm, player].map((page) => page.locator("#sots-extras-chase"));
  try {
    await gm.evaluate(async () => {
      const { openPursuit } = await import(new URL("/modules/sots-extras/scripts/rules/chase-app.mjs", location.href).href);
      await openPursuit("chase");
    });
    // the lone foe runs, with 5 points for 10 of its own; Ada is given 2
    await expect(line(chase, "Runner").locator("[name=give]")).toHaveValue("10");
    await line(chase, "Ada").locator("[name=extra]").fill("2");
    await line(chase, "Ada").locator("[name=extra]").press("Tab");
    await expect(line(chase, "Ada").locator(".sots-pursuit-gives [name=extra]")).toHaveValue("2");
    await chase.locator("[data-action=begin]").click();
    await expect(chase.locator(".sots-pursuit-unit.is-up .sots-pursuit-name")).toHaveText("Runner");
    // the ring says that a foe paid
    await expect(line(chase, "Runner").locator(".sots-pip.is-ringed.filled")).toHaveCount(5);
    await expect(line(chase, "Ada").locator(".sots-pursuit-extra .sots-pip.filled")).toHaveCount(2);
    await expect(line(chase, "Ada").locator(".sots-pip.is-ringed")).toHaveCount(0);
    await expect(theirs.locator(".sots-pursuit-head.is-b small")).toContainText("Investigative");

    // three of the five are used: the boost can't be taken back as if they were not
    const turn = chase.locator(".sots-pursuit-turn");
    await turn.locator("[name=difficulty]").fill("1");
    await turn.locator("[name=difficulty]").press("Tab");
    await expect.poll(async () => (await rowOf(gm, "Runner")).difficulty).toBe(1);
    for (let i = 0; i < 3; i++) await turn.locator("[data-stack='1']").click();
    await expect(turn.locator(".sots-stack-n")).toHaveValue("3");
    await turn.locator(".sots-odds [data-action=roll]").click();
    await expect.poll(async () => (await rowOf(gm, "Runner")).extra).toBe(2);
    await cardsIn(gm);
    await gm.locator("#sidebar #chat .chat-message", { hasText: "to boost Athletics by 5" }).last().getByRole("button", { name: "Undo" }).click();
    await expect(gm.locator("#notifications .notification", { hasText: "so they stay spent" })).toBeVisible();
    expect(await dreadOf(gm, actors.Runner)).toBe(6);
    await expect(line(chase, "Runner").locator(".sots-pip.is-ringed.filled")).toHaveCount(2);

    // Bo spends the side's Investigative point, and Ada's own board offers no second
    await expect(theirs.locator(".sots-pursuit-unit.is-up .sots-pursuit-name")).toHaveText("Bo");
    await theirs.locator("[data-action=point]").nth(1).click();
    await turn.locator("[name=difficulty]").fill("1");
    await turn.locator("[name=difficulty]").press("Tab");
    await expect(theirs.locator(".sots-pursuit-turn .is-meet b")).toHaveText("-2");
    await theirs.locator(".sots-odds [data-action=roll]").click();
    await expect(theirs.locator(".sots-pursuit-head.is-b small")).toContainText("is spent this round");
    await expect(theirs.locator(".sots-pursuit-unit.is-up .sots-pursuit-name")).toHaveText("Ada");
    await theirs.locator(".sots-odds [data-action=roll]").click({ button: "right" });
    const board = player.locator("dialog.sots-roll-dialog, .application.sots-roll-dialog").last();
    await expect(board.locator("[name=spend]")).toHaveValue("0");
    await expect(board.locator("[name=point]")).toHaveCount(0);
    await player.keyboard.press("Escape");
    await expect(board).toHaveCount(0);
  } finally {
    await clear();
  }
});

test("two tests of one turn count once, and one who is deleted on their turn holds nobody up", { tag: "@antagonist.contests.19" }, async ({ gm, player }) => {
  const { actors, clear } = await stage(gm, player, "sots-extras chase twice", [{ name: "Ada", rank: 8, points: 6 }, { name: "Bo", rank: 3, points: 3 }], [{ name: "Runner" }]);
  const chase = gm.locator("#sots-extras-chase");
  try {
    // the GM and the player both rolled for Ada, each with 2 points
    const tests = await gm.evaluate(async (id) => {
      const g = /** @type {any} */ (game);
      const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/rolls.mjs", location.href).href);
      const item = g.actors.get(id).items.getName("Athletics");
      for (let i = 0; i < 2; i++) await rollTest(item, { board: false, difficulty: 1, typed: { spend: "2" } });
      const mine = () => g.messages.contents.filter((/** @type {any} */ m) => m.system?.abilityUuid === item.uuid && m.rolls.length).map((/** @type {any} */ m) => String(m.id));
      for (let i = 0; i < 100 && mine().length < 2; i++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
      return mine();
    }, actors.Ada);
    expect(tests).toHaveLength(2);
    await expect.poll(() => poolOf(gm, actors.Ada)).toBe(2);
    await under(gm, actors, { kind: "chase", locked: ["Ada"], rows: [{ name: "Ada", side: "b", rank: 1 }, { name: "Bo", side: "b", rank: 3, ride: "Ada" }, { name: "Runner", side: "a", rank: 9, foe: true }] });
    await expect(chase.locator(".sots-pursuit-unit.is-up .sots-pursuit-name")).toHaveText(["Ada", "Bo"]);
    await gm.evaluate(async (ids) => {
      const { relay } = await import(new URL("/modules/sots-extras/scripts/relay.mjs", location.href).href);
      await Promise.all(ids.map((id) => relay("pursuit", { do: "test", row: "Ada", extra: 0, test: id })));
    }, tests);
    // the one that came too late gets its points back, and Bo paid once
    await expect.poll(() => poolOf(gm, actors.Ada)).toBe(4);
    await cardsIn(gm);
    expect(await poolOf(gm, actors.Bo)).toBe(2);
    await expect(gm.locator("#sidebar .chat-message", { hasText: "Points spent on the chase or race: Bo (1)" })).toHaveCount(1);
    await expect(chase.locator(".sots-pursuit-unit.is-up .sots-pursuit-name")).toHaveText("Runner");

    // the foe is deleted on its turn: the window says so by itself, and the GM goes on without it
    await expect(chase.locator(".sots-pursuit-turn")).toBeVisible();
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).delete().then(() => undefined), actors.Runner);
    await expect(chase.locator(".sots-pursuit-turn")).toHaveCount(0);
    await line(chase, "Runner").locator("[data-action=pick]").click();
    await chase.getByRole("button", { name: "Is caught" }).click();
    await expect(chase.locator(".sots-pursuit-sheet h3")).toContainText("Caught: Runner");
  } finally {
    await clear();
  }
});

test("one press too many sets up no second fight", { tag: "@antagonist.contests.8" }, async ({ gm, player }) => {
  const { actors, scene, clear } = await stage(gm, player, "sots-extras chase fight", [{ name: "Ada", rank: 8, points: 6 }], [{ name: "Runner" }]);
  const chase = gm.locator("#sots-extras-chase");
  try {
    await under(gm, actors, { kind: "chase", choices: { Runner: "fight" }, over: ["Ada"], rows: [{ name: "Ada", side: "b", rank: 8 }, { name: "Runner", side: "a", foe: true, out: { round: 1, why: "caught" } }] }, false);
    await chase.locator("[data-action=fight]").evaluate((el) => {
      const button = /** @type {HTMLButtonElement} */ (el);
      button.click();
      button.click();
    });
    await expect(chase).toHaveCount(0);
    const said = gm.locator("#sidebar .chat-message", { hasText: "Ada won the chase, so goes first." });
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).messages.contents.filter((/** @type {any} */ m) => String(m.content).includes("won the chase")).length)).toBeGreaterThan(0);
    await cardsIn(gm);
    expect(await gm.evaluate((id) => /** @type {any} */ (game).combats.filter((/** @type {any} */ c) => c.scene?.id === id).map((/** @type {any} */ c) => c.combatants.size), scene)).toEqual([2]);
    await gm.evaluate(() => {
      /** @type {any} */ (globalThis).ui.sidebar.changeTab("chat", "primary");
    });
    await expect(said).toHaveCount(1);
  } finally {
    await clear();
  }
});

test("a race shows the rounds it has, not a number it can't have, and its line grows with the longest lead", { tag: "@antagonist.contests.16" }, async ({ gm, player }) => {
  const { actors, clear } = await stage(gm, player, "sots-extras race rounds", [{ name: "Ada", rank: 8, points: 6 }], [{ name: "Runner" }]);
  const race = gm.locator("#sots-extras-race");
  try {
    await under(gm, actors, { kind: "race", round: 4, rounds: 4, rows: [{ name: "Ada", side: "a", rank: 8, last: 0, hist: { 1: 0, 2: 1, 3: 0 } }, { name: "Runner", side: "a", foe: true, last: 12, hist: { 1: 20, 2: 12, 3: 12 } }] });
    const rounds = race.locator("[name=rounds]");
    await expect(rounds).toHaveValue("4");
    for (const n of ["2", "0"]) {
      await rounds.fill(n);
      await rounds.press("Tab");
      await expect(rounds).toHaveValue("4");
    }
    await rounds.fill("6");
    await rounds.press("Tab");
    await expect.poll(async () => (await kept(gm)).rounds).toBe(6);
    await expect(rounds).toHaveValue("6");
    // each number stands in the room its line has
    await expect(line(race, "Runner").locator(".sots-pursuit-track > b")).toHaveText("44");
    await expect(line(race, "Ada").locator(".sots-pursuit-track > b")).toHaveText("1");
    expect(await race.locator(".sots-pursuit-track > b").evaluateAll((all) => all.every((b) => b.getBoundingClientRect().right <= /** @type {HTMLElement} */ (b.parentElement).getBoundingClientRect().right + 1))).toBe(true);
  } finally {
    await clear();
  }
});

test("in a contest the lowest rank goes first, a foe's too, and the number to meet says so", { tag: ["@antagonist.contests.17", "@antagonist.contests.18"] }, async ({ gm, player }) => {
  const { clear } = await stage(gm, player, "sots-extras contest order", [{ name: "Ada", rank: 3, points: 3 }], [{ name: "Guard", pools: [run(8)] }, { name: "Stranger" }]);
  const [gms, theirs] = [gm, player].map((page) => page.locator("#sots-extras-contest"));
  try {
    await gm.evaluate(async () => {
      const { openContest } = await import(new URL("/modules/sots-extras/scripts/rules/contest.mjs", location.href).href);
      void openContest();
    });
    const start = gm.locator(".sots-contest-dialog");
    for (const name of ["Guard", "Stranger"]) await start.locator("tbody tr", { hasText: name }).locator("select").selectOption("a");
    await start.locator("tbody tr", { hasText: "Ada" }).locator("select").selectOption("b");
    await expect(start.locator("[name=key]")).toHaveValue("athletics");
    await start.locator("button[data-action=ok]").click();
    // no rank listed, then 3, then 8
    await expect(theirs.locator("tbody tr td:first-child b")).toHaveText(["Stranger", "Ada", "Guard"]);

    for (const app of [gms, theirs]) await expect(app.locator("th").nth(2)).toHaveText(/Difficulty/u);
    const stranger = gms.locator("tbody tr", { hasText: "Stranger" });
    await stranger.locator("[data-field=extra]").fill("30");
    await stranger.locator("[data-field=extra]").press("Tab");
    await expect(theirs.locator("tbody tr", { hasText: "Stranger" }).locator(".sots-contest-this")).toHaveText("34");
    // what is added stands before what it comes to, with its sign
    await expect(stranger.locator(".sots-contest-this")).toHaveText(/^\s*\+\s*=\s*34\s*$/u);
    expect(await gms.evaluate((el) => {
      const content = /** @type {HTMLElement} */ (el.querySelector(".window-content"));
      return content.scrollWidth - content.clientWidth;
    })).toBeLessThanOrEqual(0);
  } finally {
    await clear();
  }
});

test("a crowd is moved by the keys alone, and stays within reach on a small screen", { tag: "@antagonist.contests.20" }, async ({ gm, player }) => {
  const long = "Bartholomea Quillfeather the Younger of the Seventeen Bridges";
  const foes = Array.from({ length: 5 }, (_, i) => ({ name: `Prowler ${i + 1}`, pools: [own(6)] }));
  const speed = ["leap", "dash", "vault"].map((x) => ({ name: `Made-up ${x}`, type: "sots-extras.ability", system: { kind: "special", cost: 1, pool: "own" } }));
  const { actors, clear } = await stage(gm, player, "sots-extras chase crowd", [{ name: "Ada", rank: 8, points: 6 }], [{ name: long, pools: [own(30)], items: speed }, ...foes]);
  const chase = gm.locator("#sots-extras-chase");
  const press = async (/** @type {Locator} */ button) => {
    await button.focus();
    await expect(button).toBeFocused();
    await gm.keyboard.press("Enter");
  };
  try {
    await gm.setViewportSize({ width: 1366, height: 768 });
    await gm.evaluate(async () => {
      const { openPursuit } = await import(new URL("/modules/sots-extras/scripts/rules/chase-app.mjs", location.href).href);
      await openPursuit("chase");
    });
    const side = (/** @type {string} */ id, /** @type {string} */ name) => chase.locator(`.sots-pursuit-list[data-side=${id}] .sots-pursuit-name`, { hasText: name });
    for (const name of ["Prowler 1", "Prowler 2"]) {
      await press(chase.locator(".sots-pursuit-caught [data-who]", { hasText: name }));
      await press(chase.getByRole("button", { name: "Runs", exact: true }));
      await expect(side("a", name)).toHaveCount(1);
    }
    await press(line(chase, "Prowler 2").locator("[data-action=pick]"));
    await press(chase.getByRole("button", { name: "Goes with Prowler 1", exact: true }));
    await expect(chase.locator(".sots-pursuit-link")).toHaveCount(1);
    await press(line(chase, "Prowler 2").locator("[data-action=pick]"));
    await press(chase.getByRole("button", { name: "Goes alone" }));
    await expect(chase.locator(".sots-pursuit-link")).toHaveCount(0);
    await press(line(chase, "Prowler 2").locator("[data-action=pick]"));
    await press(chase.getByRole("button", { name: "Leave out" }));
    await expect(side("a", "Prowler 2")).toHaveCount(0);
    await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-chase").close().then(() => undefined));
    await expect(chase).toHaveCount(0);

    // six a side, and the turn of the foe with the most to show
    const six = (/** @type {string} */ name, /** @type {"a"|"b"} */ s) => Array.from({ length: 5 }, (_, i) => ({ name: `${name} ${i + 1}`, of: "Prowler 1", side: s, rank: i + 1, foe: true }));
    await under(gm, actors, { kind: "chase", act: 2, bolt: long, rows: [{ name: "Ada", side: "b", rank: 8 }, ...six("Chaser", "b"), ...six("Prowler", "a"), { name: long, side: "a", rank: 9, foe: true }] });
    const turn = chase.locator(".sots-pursuit-turn");
    await expect(turn.locator(".sots-board-head")).toContainText(long);
    await turn.locator("[data-action=other]").click();
    await turn.locator("[data-action=modifier]").click();
    await expect(turn.locator("[name=mod]")).toBeVisible();
    for (const part of [turn.locator(".sots-odds [data-action=roll]"), turn.locator(".is-meet b"), turn.locator("[name=mod]"), chase.locator(".sots-pursuit-caught"), chase.locator("[data-action=end]")]) {
      await part.scrollIntoViewIfNeeded();
      await expect(part).toBeInViewport({ ratio: 1 });
    }
    const board = chase.locator(".sots-pursuit-board");
    await board.scrollIntoViewIfNeeded();
    await expect(chase.locator(".sots-pursuit-unit.is-up .sots-pursuit-face")).toBeInViewport({ ratio: 1 });
    const over = await chase.evaluate((el) => [".window-content", ".sots-pursuit-board", ".sots-pursuit-unit.is-up .sots-pursuit-who"].map((at) => {
      const x = /** @type {HTMLElement} */ (el.querySelector(at));
      return x.scrollWidth - x.clientWidth;
    }));
    expect(Math.max(...over), `past the side: ${over.join(", ")}`).toBeLessThanOrEqual(0);
  } finally {
    await gm.setViewportSize({ width: 1600, height: 1000 });
    await clear();
  }
});
