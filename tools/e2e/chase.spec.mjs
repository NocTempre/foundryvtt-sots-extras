/**
 * The chase and the race, with made-up people: the GM sets a chase up in its
 * window, two heroes on one seat and two foes run it down to a fight, then the
 * same people race. The one who bolts goes first, a foe turns its own points
 * into the ability, a side spends one Investigative point a round, a player
 * sees no foe's points, and everything can be changed by hand. All it made is
 * deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { asParty } from "./made.mjs";
import { undoLine } from "./undo-line.mjs";

const NAME = "sots-extras chase check";
const SHOTS = "aia-tmp/shots/chase";
/** Deleted while the chase is set up. */
const LATE = "sots-extras chase late";
const RULES = { piggyback: 3, chaseTest: 4, chaseAction: 2, chaseMalus: 10, malusGeneral: 2, generalSpendBonus: 3 };
/** The least Foundry asks for, and a common screen. */
const SIZES = /** @type {[string, number, number][]} */ ([["min", 1366, 768], ["wide", 1600, 1000]]);

test("a chase, and a race, from setting up to the end", { tag: ["@core.59.1", "@core.59.7", "@core.62.4", "@core.158.12", "@core.162.1.5"] }, async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const playerId = await player.evaluate(() => /** @type {any} */ (game).user.id);
  const ids = await gm.evaluate(async ([name, user, rules]) => {
    const F = /** @type {any} */ (foundry);
    const g = /** @type {any} */ (game);
    const was = { rules: g.settings.get("sots-extras", "rules"), scene: g.scenes.active?.id ?? null };
    await g.settings.set("sots-extras", "rules", rules);
    const heroes = [];
    for (const [who, rank, points] of /** @type {[string, number, number][]} */ ([["Ada", 8, 6], ["Bo", 3, 3], ["Cy", 5, 0]])) {
      const actor = await F.documents.Actor.create({ name: who, type: "pc", ownership: { default: 0, [String(user)]: 3 } });
      for (let i = 0; i < 100 && actor.items.size < 35; i++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
      await actor.items.getName("Athletics").update({ "system.rating": rank, "system.pool": points });
      const spare = actor.items.find((/** @type {any} */ i) => i.type === "investigativeAbility" && i.flags["sots-extras"]?.key !== "corruption");
      await spare.update({ "system.rating": 2, "system.pool": 2 });
      heroes.push(actor.id);
    }
    const foes = [];
    for (const [who, pools] of /** @type {[string, any[]][]} */ ([["Runner", [{ id: "own", name: "Made-up dread", value: 16, max: 16 }]], ["Guard", [{ id: "own", name: "Made-up dread", value: 3, max: 3 }, { id: "run", key: "athletics", name: "Athletics", value: 4, max: 6 }]]])) {
      foes.push((await F.documents.Actor.create({ name: who, type: "npc", flags: { "sots-extras": { foe: { pools } } } })).id);
    }
    await g.actors.get(foes[0]).createEmbeddedDocuments("Item", [{ name: "Made-up speed", type: "sots-extras.ability", system: { kind: "special", bonus: 2, cost: 3, pool: "own" } }, { name: "Made-up gallop", type: "sots-extras.ability", system: { kind: "special", cost: 1, pool: "own" } }]);
    const scene = await F.documents.Scene.create({ name, width: 1200, height: 800, tokenVision: false });
    await scene.createEmbeddedDocuments("Token", [...heroes, ...foes].map((id, i) => ({ actorId: id, actorLink: true, name: g.actors.get(id).name, x: 100 + 150 * i, y: 100, disposition: i < 3 ? 1 : -1 })));
    await scene.activate();
    return { was, heroes, foes, scene: scene.id };
  }, /** @type {const} */ ([NAME, playerId, RULES]));
  const back = await asParty(gm, ids.heroes);
  const kept = () => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "contest"));
  const who = async (/** @type {string} */ name) => (await kept()).rows.find((/** @type {any} */ r) => r.name === name);
  const [chase, theirs] = [gm, player].map((page) => page.locator("#sots-extras-chase"));
  const line = (/** @type {import("@playwright/test").Locator} */ app, /** @type {string} */ name) => app.locator(".sots-pursuit-who", { has: app.page().locator(".sots-pursuit-name", { hasText: name }) });
  /** Both seats at each size and in each font: nothing past the window's edge, and a picture of each. */
  const look = async (/** @type {string} */ name) => {
    for (const [size, width, height] of SIZES) {
      for (const page of [gm, player]) await page.setViewportSize({ width, height });
      for (const font of ["book", "foundry"]) {
        for (const page of [gm, player]) await page.evaluate((f) => /** @type {any} */ (game).settings.set("sots-extras", "fonts", { all: f }), font);
        for (const [seat, page] of /** @type {const} */ ([["gm", gm], ["player", player]])) {
          const app = page.locator(".sots-pursuit");
          if (!(await app.count())) continue;
          await page.evaluate(() => {
            for (const a of /** @type {any} */ (foundry).applications.instances.values()) {
              if (/^sots-extras-(?:chase|race)$/u.test(a.id)) {
                a.bringToFront();
                a.setPosition({ height: "auto", left: 20, top: 5 });
              }
            }
          });
          await page.waitForTimeout(450);
          const wide = await app.evaluate((el) => {
            const content = /** @type {HTMLElement} */ (el.querySelector(".window-content"));
            return { across: content.scrollWidth - content.clientWidth, down: Math.round(el.getBoundingClientRect().bottom - innerHeight) };
          });
          await page.screenshot({ path: `${SHOTS}/${name}-${seat}-${size}-${font}.png` });
          expect.soft(wide.across, `${name}, ${seat}, ${size}, ${font}: nothing past the side`).toBeLessThanOrEqual(0);
          expect.soft(wide.down, `${name}, ${seat}, ${size}, ${font}: nothing past the bottom`).toBeLessThanOrEqual(0);
        }
      }
    }
    for (const page of [gm, player]) {
      await page.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "fonts", {}));
      await page.setViewportSize({ width: 1600, height: 1000 });
    }
  };
  /** Whoever is up rolls, meeting `need` or far from it. */
  const goes = async (/** @type {string} */ name, /** @type {boolean} */ passes, page = gm) => {
    const c = await kept();
    expect(c.rows.find((/** @type {any} */ r) => r.id === c.up)?.name).toBe(name);
    const app = gm.locator(".sots-pursuit");
    const start = app.locator(".sots-pursuit-turn [name=difficulty]");
    await start.fill(passes ? "1" : "40");
    await start.press("Tab");
    await expect.poll(async () => (await who(name)).difficulty).toBe(passes ? 1 : 40);
    const roll = page.locator(".sots-pursuit .sots-odds [data-action=roll]");
    await expect(page.locator(".sots-pursuit-turn .is-meet b")).toHaveText(/\d+/u);
    await roll.click();
    await expect.poll(async () => {
      const now = await kept();
      return now.up !== c.up || now.round !== c.round || Boolean(now.ask) || Boolean(now.over);
    }).toBe(true);
  };
  try {
    for (const page of [gm, player]) await page.waitForFunction((id) => /** @type {any} */ (globalThis).canvas.ready && /** @type {any} */ (globalThis).canvas.scene?.id === id, ids.scene);
    // Foundry asks a player without a character to pick one
    await player.evaluate(async () => {
      for (const a of /** @type {any} */ (foundry).applications.instances.values()) if (a.constructor.name === "UserConfig") await a.close();
    });
    await gm.evaluate(async ([name, scene]) => {
      const late = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "npc" });
      await /** @type {any} */ (game).scenes.get(scene).createEmbeddedDocuments("Token", [{ actorId: late.id, actorLink: true, name, x: 900, y: 100, disposition: 1 }]);
    }, /** @type {const} */ ([LATE, ids.scene]));
    await gm.evaluate(async () => {
      const { openPursuit } = await import(new URL("/modules/sots-extras/scripts/rules/chase-app.mjs", location.href).href);
      await openPursuit("chase");
    });
    // two foes: neither is the lone one who runs, so the GM says who does
    await expect(chase.locator(".sots-pursuit-who")).toHaveCount(3);
    // one deleted while it is set up leaves it, and whoever went with them stays
    await chase.locator(".sots-pursuit-caught [data-who]", { hasText: LATE }).click();
    await chase.getByRole("button", { name: "Pursues", exact: true }).click();
    await line(chase, "Cy").locator("[data-action=pick]").click();
    await chase.getByRole("button", { name: `Goes with ${LATE}`, exact: true }).click();
    await expect(chase.locator(".sots-pursuit-link")).toHaveCount(1);
    await gm.evaluate(async ([name, scene]) => {
      const g = /** @type {any} */ (game);
      await g.scenes.get(scene).tokens.find((/** @type {any} */ x) => x.name === name).delete();
      await g.actors.getName(name).delete();
    }, /** @type {const} */ ([LATE, ids.scene]));
    await expect(line(chase, LATE)).toHaveCount(0);
    await expect(chase.locator(".sots-pursuit-link")).toHaveCount(0);
    await expect(chase.locator(".sots-pursuit-who")).toHaveCount(3);
    for (const name of ["Runner", "Guard"]) {
      await chase.locator(".sots-pursuit-caught [data-who]", { hasText: name }).click();
      await chase.getByRole("button", { name: "Runs", exact: true }).click();
    }
    await expect(line(chase, "Runner").locator("[name=give]")).toHaveValue("10");
    await chase.locator("[name=bolt]").selectOption({ label: "Guard" });
    // Cy has no points, and goes along with Ada
    await line(chase, "Cy").locator("[data-action=pick]").click();
    await chase.getByRole("button", { name: "Goes with Ada", exact: true }).click();
    await expect(chase.locator(".sots-pursuit-link")).toHaveCount(1);
    // two of its own points make one, by the made-up rate
    await expect(line(chase, "Runner").locator(".sots-pursuit-gives")).toContainText("= 5");
    // one ability for everyone, and each may still have another
    const every = chase.locator("[name=every]");
    await expect(every).toHaveValue("athletics");
    await every.selectOption("burglary");
    for (const name of ["Ada", "Bo", "Cy", "Runner", "Guard"]) await expect(line(chase, name).locator("[name=key]")).toHaveValue("burglary");
    await line(chase, "Ada").locator("[name=key]").selectOption("athletics");
    await expect(every).toHaveValue("");
    await every.selectOption("athletics");
    await expect(line(chase, "Bo").locator("[name=key]")).toHaveValue("athletics");
    await expect(line(chase, "Bo").locator("option[value=preparedness]")).toHaveText("Preparedness (needs Flashback)");
    await look("chase-setup");
    // from the press on until it is kept, nothing can be typed that would be lost
    expect(await chase.locator("[data-action=begin]").evaluate((el) => {
      const button = /** @type {HTMLButtonElement} */ (el);
      const content = button.closest(".window-content");
      button.click();
      return Boolean(content?.matches("[inert]"));
    })).toBe(true);

    // the one who bolted, then the lowest rank of either side
    await expect(theirs.locator(".sots-pursuit-board")).toBeVisible();
    await expect(chase.locator(".window-content[inert]")).toHaveCount(0);
    expect(await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "foe").pools[0].value, ids.foes[0])).toBe(6);
    expect((await who("Runner")).extra).toBe(5);
    await expect(chase.locator(".sots-pursuit-unit.is-up .sots-pursuit-name")).toHaveText("Guard");
    // a player sees neither a foe's points nor its rank
    await expect(line(theirs, "Runner").locator(".sots-pip")).toHaveCount(0);
    await expect(line(chase, "Runner").locator(".sots-pip").first()).toBeVisible();
    await look("chase-first");
    // before the first roll the GM may change anyone's ability and a player their own hero's, and the ranks sort again
    await expect(theirs.locator("[name=key]")).toHaveCount(3);
    await expect(theirs.locator("[name=every]")).toHaveCount(0);
    await expect(line(theirs, "Runner").locator("[name=key]")).toHaveCount(0);
    await line(theirs, "Bo").locator("[name=key]").selectOption("preparedness");
    await expect.poll(async () => {
      const { key, rank } = await who("Bo");
      return [key, rank];
    }).toEqual(["preparedness", 0]);
    await expect(every).toHaveValue("");
    // the foe's boost stays with Athletics
    await line(chase, "Runner").locator("[name=key]").selectOption("burglary");
    await expect.poll(async () => (await who("Runner")).key).toBe("burglary");
    await expect(line(chase, "Runner").locator(".sots-pip.is-ringed")).toHaveCount(0);
    await look("chase-abilities");
    await every.selectOption("athletics");
    await expect.poll(async () => (await kept()).rows.map((/** @type {any} */ r) => r.key)).toEqual(new Array(5).fill("athletics"));
    await expect(line(chase, "Runner").locator(".sots-pip.is-ringed.filled")).toHaveCount(5);
    expect((await who("Bo")).rank).toBe(3);
    await expect(chase.locator(".sots-pursuit-unit.is-up .sots-pursuit-name")).toHaveText("Guard");
    await goes("Guard", true);
    // from the first roll on they are names until the next round
    await expect(chase.locator(".sots-pursuit-track-top select")).toHaveCount(0);
    await expect(chase.locator(".sots-pursuit-every")).toContainText("Athletics");
    // no rank listed: before the heroes; its special adds 2 for 3 of its own points
    await look("chase-foe");
    // the boost has its ring on the foe's card and on the board of its test
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render(true), ids.foes[0]);
    const card = gm.locator(".application.sheet", { hasText: "Runner" }).last();
    await expect(card.locator(".sots-in-effect .sots-pip.is-ringed.filled")).toHaveCount(5);
    await card.screenshot({ path: `${SHOTS}/chase-foe-card.png` });
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.close(), ids.foes[0]);
    await chase.locator(".sots-odds [data-action=roll]").click({ button: "right" });
    const test = gm.locator("dialog.sots-roll-dialog, .application.sots-roll-dialog").last();
    const boosted = await test.locator("[name=pool] option:not([data-ring=''])").getAttribute("value");
    await test.locator("[name=pool]").selectOption(boosted);
    await expect(test.locator(".sots-points.is-ringed .sots-stack-left .sots-coin")).toHaveCount(5);
    await gm.screenshot({ path: `${SHOTS}/chase-foe-board.png` });
    await gm.keyboard.press("Escape");
    await expect(test).toHaveCount(0);
    await chase.locator("[data-action=convert]", { hasText: "2 from Made-up dread to 1" }).click();
    await expect.poll(async () => (await who("Runner")).extra).toBe(6);
    expect(await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "foe").pools[0].value, ids.foes[0])).toBe(4);
    // the boost is an effect on the foe, until the scene ends
    const boost = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).effects.contents.filter((/** @type {any} */ e) => e.getFlag("sots-extras", "effect") === "boost-athletics").map((/** @type {any} */ e) => [e.name, e.duration.expiry]), ids.foes[0]);
    expect(await boost()).toEqual([["Boost: Athletics +6", "sotsextras.scene"]]);
    expect(await player.evaluate(async (id) => {
      const { shownOn } = await import(new URL("/modules/sots-extras/scripts/rules/effects.mjs", location.href).href);
      return shownOn(/** @type {any} */ (game).actors.get(id)).length;
    }, ids.foes[0])).toBe(0);
    // Undo gives the points back and takes the boost away; then the same again
    await gm.evaluate(() => {
      const ui = /** @type {any} */ (globalThis).ui;
      ui.sidebar.expand?.();
      ui.sidebar.changeTab("chat", "primary");
    });
    await gm.locator("#sidebar #chat .chat-message", { hasText: "to boost Athletics by 1" }).last().getByRole("button", { name: "Undo" }).click();
    await expect.poll(async () => (await who("Runner")).extra).toBe(5);
    expect(await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "foe").pools[0].value, ids.foes[0])).toBe(6);
    await gm.evaluate(() => /** @type {any} */ (globalThis).ui.sidebar.collapse?.());
    await chase.locator("[data-action=convert]", { hasText: "2 from Made-up dread to 1" }).click();
    await expect.poll(async () => (await who("Runner")).extra).toBe(6);
    // one that does not say what it adds: the GM types it once, and it stands with the others from then on
    await chase.locator("[data-action=other]").click();
    await chase.locator("[name=other]").selectOption({ label: "Made-up gallop: 1 from Made-up dread" });
    await look("chase-other");
    await chase.locator("[name=adds]").fill("1");
    await chase.locator("[name=adds]").press("Tab");
    await expect(chase.locator("[data-action=special]", { hasText: "Made-up gallop" })).toHaveAttribute("aria-pressed", "true");
    await expect(chase.locator("[data-action=other]")).toHaveCount(0);
    expect(await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Made-up gallop").system.does.map((/** @type {any} */ d) => [d.stat, d.n]), ids.foes[0])).toEqual([["chase", 1]]);
    await chase.locator("[data-action=special]", { hasText: "Made-up speed" }).click();
    await goes("Runner", true);
    await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "foe").pools[0].value, ids.foes[0])).toBe(1);
    // what the special took has an Undo too
    await gm.evaluate(() => {
      const ui = /** @type {any} */ (globalThis).ui;
      ui.sidebar.expand?.();
      ui.sidebar.changeTab("chat", "primary");
    });
    await gm.locator("#sidebar #chat .chat-message", { hasText: "Points spent on the chase or race: Runner (3)" }).last().getByRole("button", { name: "Undo" }).click();
    await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "foe").pools[0].value, ids.foes[0])).toBe(4);
    await gm.evaluate(() => /** @type {any} */ (globalThis).ui.sidebar.collapse?.());
    await expect(theirs.locator(".sots-pursuit-unit.is-up .sots-pursuit-name")).toHaveText("Bo");
    // something else done on the run makes the test harder, by hand here
    await chase.locator("[data-action=more][data-n='1']").first().click();
    // the head's icon stands bare on the ability's colour, as on every board
    await expect(theirs.locator(".sots-pursuit-turn .sots-board-head .sots-extras-icon:not(.is-disc)")).toBeVisible();
    await expect(theirs.locator(".sots-pursuit-turn .is-meet b")).toHaveText("6");
    // a point of an Investigative ability, and a point of Athletics
    await theirs.locator("[data-action=point]").nth(1).click();
    await theirs.locator(".sots-pursuit-turn [data-stack='1']").click();
    await expect(theirs.locator(".sots-pursuit-turn .sots-odds strong")).toContainText("2");
    await expect(theirs.locator(".sots-pursuit-turn .is-meet b")).toHaveText("3");
    await look("chase-hero");
    // a right click opens the board, with all of it on it
    await theirs.locator(".sots-odds [data-action=roll]").click({ button: "right" });
    const board = player.locator("dialog.sots-roll-dialog, .application.sots-roll-dialog").last();
    await expect(board.locator("[name=final]")).toHaveValue("3");
    await expect(board.locator("[name=spend]")).toHaveValue("1");
    await player.screenshot({ path: `${SHOTS}/chase-board.png` });
    await player.keyboard.press("Escape");
    await expect(board).toHaveCount(0);
    await goes("Bo", true, player);
    await expect(theirs.locator(".sots-pursuit-head.is-b small")).toContainText("is spent this round");
    expect((await who("Bo")).last).toBeGreaterThanOrEqual(0);
    // two points the GM gave Ada for the chase alone
    await gm.evaluate(async () => {
      const { save } = await import(new URL("/modules/sots-extras/scripts/rules/chase.mjs", location.href).href);
      await save((/** @type {any} */ c) => ({ ...c, rows: c.rows.map((/** @type {any} */ r) => (r.name === "Ada" ? { ...r, extra: 2, had: 2 } : r)) }));
    });
    await expect.poll(async () => (await who("Ada")).extra).toBe(2);
    // Ada tests for both; Cy cannot pay
    await expect(theirs.locator(".sots-pursuit-turn")).toContainText("Cy can't pay");
    for (let i = 0; i < 4; i++) await theirs.locator(".sots-pursuit-turn [data-stack='1']").click();
    await expect(theirs.locator(".sots-pursuit-turn .sots-stack-n")).toHaveValue("4");
    await goes("Ada", true, player);
    expect((await kept()).round).toBe(2);
    // hers alone go first, and the GM's Undo gives them back in the chase
    await expect.poll(async () => (await who("Ada")).extra).toBe(0);
    await player.evaluate(() => {
      const ui = /** @type {any} */ (globalThis).ui;
      ui.sidebar.expand?.();
      ui.sidebar.changeTab("chat", "primary");
    });
    await undoLine(gm, player.locator("#sidebar #chat .chat-message", { hasText: "Points spent on the chase or race: Ada (2)" }).last());
    await expect.poll(async () => (await who("Ada")).extra).toBe(2);
    for (const page of [gm, player]) await page.evaluate(() => /** @type {any} */ (globalThis).ui.sidebar.collapse?.());
    await expect(every).toHaveValue("athletics");

    // the Guard is caught, and Bo stays with them
    await goes("Guard", false);
    await expect(chase.locator("[data-action=stay]")).toHaveCount(3);
    await look("chase-caught");
    await chase.getByRole("button", { name: "Bo", exact: true }).click();
    await expect(theirs.locator(".sots-pursuit-caught")).toContainText("held by Bo");
    await look("chase-second");
    // by hand: whoever is out may be put back in
    await chase.locator(".sots-pursuit-pair", { hasText: "Guard" }).click();
    await chase.getByRole("button", { name: "Put back in" }).click();
    await expect(line(chase, "Guard")).toHaveCount(1);
    await line(chase, "Guard").locator("[data-action=pick]").click();
    await chase.getByRole("button", { name: "Is caught" }).click();
    if ((await kept()).ask) await chase.locator("[data-action=stay]").last().click();
    await goes("Runner", false);
    await expect(chase.locator(".sots-pursuit-sheet h3")).toContainText("Caught");
    // each one caught answers alone, and only who fights is in the fight
    const loser = (/** @type {string} */ name) => chase.locator(".sots-pursuit-loser", { hasText: name });
    await loser("Guard").locator("[data-k=surrender]").click();
    await loser("Runner").locator("[data-k=fight]").click();
    await expect(loser("Guard").locator("[data-k=surrender]")).toHaveAttribute("aria-pressed", "true");
    await expect(chase.locator(".sots-pursuit-sheet")).toContainText("In the fight: Runner.");
    await expect(theirs.locator(".sots-pursuit-loser")).toHaveCount(0);
    await look("chase-end");
    // had the runners got away, the pursuers would answer, each player for their own heroes
    const asIs = await gm.evaluate(async () => {
      const { save } = await import(new URL("/modules/sots-extras/scripts/rules/chase.mjs", location.href).href);
      const c = /** @type {any} */ (game).settings.get("sots-extras", "contest");
      await save((/** @type {any} */ x) => ({ ...x, choices: {}, rows: x.rows.map((/** @type {any} */ r) => (r.out?.why === "caught" ? { ...r, out: { ...r.out, why: "away" } } : r)) }));
      return c;
    });
    await expect(theirs.locator(".sots-pursuit-loser")).toHaveCount(3);
    await theirs.locator(".sots-pursuit-loser", { hasText: "Bo" }).locator("[data-k=hide]").click();
    await expect.poll(async () => (await kept()).choices).toEqual({ [(await who("Bo")).id]: "hide" });
    await gm.evaluate(async (c) => {
      const { save } = await import(new URL("/modules/sots-extras/scripts/rules/chase.mjs", location.href).href);
      await save(() => c);
    }, asIs);
    await expect(theirs.locator(".sots-pursuit-loser")).toHaveCount(0);
    // the Guard thinks better of it, so the chase brings one who is in no saved fight
    await loser("Guard").locator("[data-k=fight]").click();
    await expect(loser("Guard").locator("[data-k=fight]")).toHaveAttribute("aria-pressed", "true");
    // two fights saved before play, as an import leaves them: the tracker is on the first, the second holds the runner
    const over = await gm.evaluate(async ({ scene: at, foes: [foe] }) => {
      const g = /** @type {any} */ (game);
      const { Combat } = /** @type {any} */ (foundry).documents;
      const scene = g.scenes.get(at);
      const [other, own] = [await Combat.implementation.create({ name: "Another", scene: at }), await Combat.implementation.create({ name: "Saved", scene: at })];
      await own.createEmbeddedDocuments("Combatant", [{ actorId: foe, tokenId: scene.tokens.find((/** @type {any} */ x) => x.actorId === foe).id, sceneId: at, hidden: true }]);
      await /** @type {any} */ (globalThis).ui.combat.render({ combat: other });
      return g.settings.get("sots-extras", "contest");
    }, ids);
    const seen = (/** @type {import("@playwright/test").Page} */ page) => page.evaluate(() => {
      const c = /** @type {any} */ (globalThis).ui.combat.viewed;
      return { name: c?.name ?? "", active: c?.active, people: c?.combatants.size };
    });
    await chase.locator("[data-action=fight]").click();
    for (const page of [gm, player]) await expect.poll(() => seen(page)).toMatchObject({ name: "Saved", active: true });
    await expect.poll(async () => (await seen(gm)).people).toBeGreaterThan(2);
    expect(await gm.evaluate((at) => /** @type {any} */ (game).combats.filter((/** @type {any} */ c) => c.scene?.id === at).length, ids.scene)).toBe(2);
    // its first round shows the players every foe in it, the saved one and the one the chase brought
    await gm.evaluate(() => /** @type {any} */ (game).combats.getName("Saved").startCombat());
    await expect.poll(() => player.evaluate(() => /** @type {any} */ (game).combats.getName("Saved").combatants.filter((/** @type {any} */ x) => x.actor?.type === "npc").map((/** @type {any} */ x) => x.hidden))).toEqual([false, false]);
    // with none saved for them, a new one is made, and it is the one every seat sees; who surrendered is not in it
    await gm.evaluate(async (c) => {
      const g = /** @type {any} */ (game);
      const own = g.combats.getName("Saved");
      await own.deleteEmbeddedDocuments("Combatant", own.combatants.map((/** @type {any} */ x) => x.id));
      await own.update({ active: false, round: 0 });
      await /** @type {any} */ (globalThis).ui.combat.render({ combat: g.combats.getName("Another") });
      const { openFight } = await import(new URL("/modules/sots-extras/scripts/rules/chase-fight.mjs", location.href).href);
      await openFight(c, "open");
    }, asIs);
    for (const page of [gm, player]) await expect.poll(() => seen(page)).toMatchObject({ name: "", active: true });
    await expect.poll(async () => (await seen(gm)).people).toBeGreaterThan(2);
    expect(await gm.evaluate(() => /** @type {any} */ (globalThis).ui.combat.viewed.combatants.filter((/** @type {any} */ x) => x.actor?.type === "npc").map((/** @type {any} */ x) => x.token?.name ?? x.name))).toEqual([expect.stringContaining("Runner")]);
    await expect(chase).toHaveCount(0);
    await expect(theirs).toHaveCount(0);

    // one set up the moment another ends has its people in it, though the window was just closing
    await gm.evaluate((c) => /** @type {any} */ (game).settings.set("sots-extras", "contest", c), over);
    await expect(chase.locator(".sots-pursuit-sheet")).toBeVisible();
    await gm.evaluate(async () => {
      const { openPursuit } = await import(new URL("/modules/sots-extras/scripts/rules/chase-app.mjs", location.href).href);
      await /** @type {any} */ (game).settings.set("sots-extras", "contest", {});
      await openPursuit("chase");
    });
    await expect(chase.locator(".sots-pursuit-who").first()).toBeVisible();
    await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-chase").close());
    await expect(chase).toHaveCount(0);

    // the race: one list, and every lead a line
    await gm.evaluate(async () => {
      const { openPursuit } = await import(new URL("/modules/sots-extras/scripts/rules/chase-app.mjs", location.href).href);
      await openPursuit("race");
    });
    const race = gm.locator("#sots-extras-race");
    await race.locator(".sots-pursuit-caught [data-who]", { hasText: "Runner" }).click();
    await race.getByRole("button", { name: "Races", exact: true }).click();
    // what is left of the boost is still there, and no more is spent unasked
    const left = await gm.evaluate(async (id) => {
      const { boostOf } = await import(new URL("/modules/sots-extras/scripts/rules/boost.mjs", location.href).href);
      return boostOf(/** @type {any} */ (game).actors.get(id), "athletics");
    }, ids.foes[0]);
    await expect(line(race, "Runner").locator("[name=extra]")).toHaveValue(String(left));
    if (left) await expect(line(race, "Runner").locator("[name=give]")).toHaveValue("0");
    await race.locator("[name=rounds]").fill("2");
    await race.locator("[name=rounds]").press("Tab");
    await look("race-setup");
    await race.locator("[data-action=begin]").click();
    await expect(player.locator("#sots-extras-race .sots-pursuit-track").first()).toBeVisible();
    for (const [name, page] of /** @type {const} */ ([["Runner", gm], ["Bo", player], ["Cy", player], ["Ada", player]])) await goes(name, true, page);
    await expect(race.locator("[name=every]")).toHaveValue("athletics");
    await look("race-second");
    for (const [name, page] of /** @type {const} */ ([["Runner", gm], ["Bo", player], ["Cy", player], ["Ada", player]])) await goes(name, true, page);
    await expect(race.locator(".sots-pursuit-sheet h3")).toContainText(/won|tie/u);
    await look("race-end");
    await race.locator("[data-action=putAway]").click();
    await expect(race).toHaveCount(0);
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
      for (const id of [...got.heroes, ...got.foes]) await g.actors.get(id)?.delete();
      for (const a of g.actors.filter((/** @type {any} */ x) => x.name === got.late)) await a.delete();
    }, { ...ids, late: LATE });
  }
});
