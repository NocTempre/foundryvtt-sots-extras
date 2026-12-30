/**
 * The Chase board with made-up people: the GM sets a chase up on it, two heroes
 * on one seat and two foes run it down to a fight, then the same people race.
 * The one who bolts goes first, a foe turns its own points into the ability
 * before the start, a side spends one Investigative point a round, a player
 * sees no foe's points, and everything can be changed by hand. All it made is
 * deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { away, begin, goes, kept, light, listOf, names, openBoard, pen, put, putOn, rowOf, rule, say, sides, toTab } from "./chase-board.mjs";
import { asParty } from "./made.mjs";

const NAME = "sots-extras chase check";
const SHOTS = "aia-tmp/shots/chase";
/** Deleted while the chase is set up. */
const LATE = "sots-extras chase late";
const RULES = { piggyback: 3, piggybackCost: 1, chaseTest: 4, chaseAction: 2, chaseMalus: 10, malusGeneral: 2, generalSpendBonus: 3 };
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
  const who = async (/** @type {string} */ name) => (await kept(gm)).rows.find((/** @type {any} */ r) => r.name === name);
  const [chase, theirs] = [gm, player].map((page) => page.locator("#sots-extras-chase"));
  const pointsOf = (/** @type {string} */ id) => gm.evaluate((x) => /** @type {any} */ (game).actors.get(x).getFlag("sots-extras", "foe").pools[0].value, id);
  const isUp = (/** @type {import("@playwright/test").Locator} */ app, /** @type {string} */ name) => expect(app.locator(".sots-chase-who.is-up .sots-chase-name > b")).toHaveText(name);
  /** The chat, open or folded away, on one seat. */
  const chat = (/** @type {import("@playwright/test").Page} */ page, /** @type {boolean} */ on) => page.evaluate((open) => {
    const { sidebar } = /** @type {any} */ (globalThis).ui;
    sidebar[open ? "expand" : "collapse"]?.();
    if (open) sidebar.changeTab("chat", "primary");
  }, on);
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
              if (a.id === "sots-extras-chase") {
                a.bringToFront();
                a.setPosition({ left: 20, top: 5 });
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
    await openBoard(gm);
    // nobody's side is guessed: all of them wait outside, and it says what it waits for
    await expect(names(chase, "")).toHaveCount(6);
    // the heroes first, then the scene's foes: Foundry gives tokens made together no order
    const waiting = (await names(chase, "").allTextContents()).map((x) => x.trim());
    expect([waiting.slice(0, 3), waiting.slice(3).sort()]).toEqual([["Ada", "Bo", "Cy"], ["Guard", "Runner", LATE]]);
    await expect(chase.locator("[data-action=begin]")).toBeDisabled();
    await expect(chase.locator(".sots-chase-need")).toHaveText("Put someone in");
    for (const rules of ["link", "key", "act", "fail"]) await rule(chase, rules, "all");
    await rule(chase, "bolt", "a");
    // what the world's rules say stands there from the start, and can be changed
    await expect(chase.locator("[name='all.key.key']")).toHaveValue("athletics");
    await expect(chase.locator("[name='all.act.n']")).toHaveValue("2");
    // one deleted while it is set up leaves it, and whoever went with them stays
    await put(chase, LATE, "b");
    await put(chase, "Cy", "b");
    await light(chase, LATE);
    await putOn(chase, "Cy", LATE);
    await expect(chase.locator(".sots-chase-who.is-with")).toHaveCount(1);
    await gm.evaluate(async ([name, scene]) => {
      const g = /** @type {any} */ (game);
      await g.scenes.get(scene).tokens.find((/** @type {any} */ x) => x.name === name).delete();
      await g.actors.getName(name).delete();
    }, /** @type {const} */ ([LATE, ids.scene]));
    await expect(rowOf(chase, LATE)).toHaveCount(0);
    await expect(chase.locator(".sots-chase-who.is-with")).toHaveCount(0);
    await expect(names(chase, "b")).toHaveText(["Cy"]);
    for (const [name, side] of [["Ada", "b"], ["Bo", "b"], ["Runner", "a"], ["Guard", "a"]]) await put(chase, name, side);
    await light(chase, "Guard", "bolt");
    // Cy has no points, and goes along with Ada
    await light(chase, "Ada");
    await putOn(chase, "Cy", "Ada");
    await expect(chase.locator(".sots-chase-who.is-with")).toHaveCount(1);
    // two of its own points make one, by the made-up rate: none is turned unasked
    const give = rowOf(chase, "Runner").locator("[name=give]");
    await expect(give).toHaveValue("0");
    await rowOf(chase, "Runner").locator("[data-action=give]").click();
    await expect(give).toHaveValue("1");
    await give.fill("5");
    await give.press("Tab");
    await expect(rowOf(chase, "Runner").locator(":scope > .sots-coin")).toHaveText("6");
    await look("chase-setup");
    await toTab(chase, "rules");
    await look("chase-rules");
    // it is set up with the pen on, which Start turns off
    const edit = chase.locator(".window-header [data-action=editBoard]");
    await expect(edit).toHaveAttribute("aria-pressed", "true");
    // from the press on until it is kept, nothing can be typed that would be lost
    expect(await chase.locator("[data-action=begin]").evaluate((el) => {
      const button = /** @type {HTMLButtonElement} */ (el);
      const content = button.closest(".window-content");
      button.click();
      return Boolean(content?.matches("[inert]"));
    })).toBe(true);

    // the one who bolted, then the lowest rank of either side
    await expect(theirs.locator(".sots-chase-lists").first()).toBeVisible();
    await expect(chase.locator(".window-content[inert]")).toHaveCount(0);
    await expect.poll(() => pointsOf(ids.foes[0])).toBe(6);
    await isUp(chase, "Guard");
    // a player sees neither a foe's points nor what could change them
    await expect(rowOf(theirs, "Runner").locator(".sots-coin")).toHaveCount(0);
    await expect(rowOf(chase, "Runner").locator(":scope > .sots-coin")).toHaveText(["5", "6"]);
    await expect(theirs.locator("[draggable=true], .sots-chase-chip, [data-action=mark]:not([disabled])")).toHaveCount(0);
    await look("chase-first");
    // while it is played nothing of the setup is there, and a player has no pen
    await expect(edit).toHaveAttribute("aria-pressed", "false");
    await expect(theirs.locator(".window-header [data-action=editBoard]")).toHaveCount(0);
    await expect(chase.locator(".sots-chase-chip, .sots-chase-drop, [data-rule] :is(input, select), .sots-chase-who [name=difficulty]")).toHaveCount(0);
    // the pen shows the setup as it stands, and leaves the chase where it was
    const before = await kept(gm);
    await pen(chase, true);
    await expect(chase.locator(".sots-pursuit-turn")).toHaveCount(0);
    await expect(listOf(chase, "")).toBeVisible();
    await look("chase-pen");
    await pen(chase, false);
    await expect(chase.locator(".sots-pursuit-turn")).toBeVisible();
    expect(await kept(gm)).toEqual(before);
    // without one ability for all, the GM may change anyone's before the first roll and a player their own hero's, and the ranks sort again
    await expect(theirs.locator("[name=key]")).toHaveCount(0);
    await pen(chase, true);
    await toTab(chase, "rules");
    await chase.locator("[data-rule=key] [data-action=out]").click();
    await pen(chase, false);
    await toTab(chase, "who");
    await expect(theirs.locator("[name=key]")).toHaveCount(2);
    await expect(rowOf(theirs, "Runner").locator("[name=key]")).toHaveCount(0);
    await rowOf(theirs, "Bo").locator("[name=key]").selectOption("preparedness");
    await expect.poll(async () => {
      const { key, rank } = await who("Bo");
      return [key, rank];
    }).toEqual(["preparedness", 0]);
    // the foe's boost stays with Athletics
    await rowOf(chase, "Runner").locator("[name=key]").selectOption("burglary");
    await expect.poll(async () => (await who("Runner")).key).toBe("burglary");
    await look("chase-abilities");
    await pen(chase, true);
    await rule(chase, "key", "all", { key: "athletics" });
    await pen(chase, false);
    await expect.poll(async () => (await kept(gm)).rows.map((/** @type {any} */ r) => r.key)).toEqual(new Array(5).fill("athletics"));
    expect((await who("Bo")).rank).toBe(3);
    await toTab(chase, "who");
    await expect(rowOf(chase, "Runner").locator(":scope > .sots-coin")).toHaveText(["5", "6"]);
    await isUp(chase, "Guard");
    await goes(gm, "Guard", 1);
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
    // the boost is an effect on the foe, until the scene ends, which no player sees
    const boost = () => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).effects.contents.filter((/** @type {any} */ e) => e.getFlag("sots-extras", "effect") === "boost-athletics").map((/** @type {any} */ e) => [e.name, e.duration.expiry]), ids.foes[0]);
    expect(await boost()).toEqual([["Boost: Athletics +5", "sotsextras.scene"]]);
    expect(await player.evaluate(async (id) => {
      const { shownOn } = await import(new URL("/modules/sots-extras/scripts/rules/effects.mjs", location.href).href);
      return shownOn(/** @type {any} */ (game).actors.get(id)).length;
    }, ids.foes[0])).toBe(0);
    // Undo gives the points back and takes the boost away
    await chat(gm, true);
    await gm.locator("#sidebar #chat .chat-message", { hasText: "to boost Athletics by 5" }).last().getByRole("button", { name: "Undo" }).click();
    await expect.poll(boost).toEqual([]);
    await expect.poll(() => pointsOf(ids.foes[0])).toBe(16);
    await chat(gm, false);
    // a special that does not say what it adds: the GM types it once, and it stands with the others from then on
    await chase.locator("[data-action=other]").click();
    await chase.locator("[name=other]").selectOption({ label: "Made-up gallop: 1 from Made-up dread" });
    await look("chase-other");
    await chase.locator("[name=adds]").fill("1");
    await chase.locator("[name=adds]").press("Tab");
    await expect(chase.locator("[data-action=special]", { hasText: "Made-up gallop" })).toHaveAttribute("aria-pressed", "true");
    await expect(chase.locator("[data-action=other]")).toHaveCount(0);
    expect(await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Made-up gallop").system.does.map((/** @type {any} */ d) => [d.stat, d.n]), ids.foes[0])).toEqual([["chase", 1]]);
    await chase.locator("[data-action=special]", { hasText: "Made-up speed" }).click();
    await goes(gm, "Runner", 1);
    await expect.poll(() => pointsOf(ids.foes[0])).toBe(13);
    // what the special took has an Undo too
    await chat(gm, true);
    await gm.locator("#sidebar #chat .chat-message", { hasText: "Points spent on the chase: Runner (3)" }).last().getByRole("button", { name: "Undo" }).click();
    await expect.poll(() => pointsOf(ids.foes[0])).toBe(16);
    await chat(gm, false);
    await isUp(theirs, "Bo");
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
    await goes(gm, "Bo", 1, player);
    expect((await who("Bo")).last).toBeGreaterThanOrEqual(0);
    // a side has one such point a round
    await expect(theirs.locator(".sots-pursuit-turn")).toContainText("is spent this round");
    // Ada tests for both; Cy cannot pay
    await expect(theirs.locator(".sots-pursuit-turn")).toContainText("Cy can't pay");
    for (let i = 0; i < 4; i++) await theirs.locator(".sots-pursuit-turn [data-stack='1']").click();
    await expect(theirs.locator(".sots-pursuit-turn .sots-stack-n")).toHaveValue("4");
    await goes(gm, "Ada", 1, player);
    expect((await kept(gm)).round).toBe(2);

    // the Guard is caught, and Bo stays with them
    await goes(gm, "Guard", 40);
    await expect(chase.locator("[data-action=stay]")).toHaveCount(3);
    await look("chase-caught");
    await chase.getByRole("button", { name: "Bo", exact: true }).last().click();
    await expect(rowOf(theirs, "Bo")).toContainText("stayed with the caught");
    await expect(rowOf(theirs, "Guard")).toContainText("caught");
    await look("chase-second");
    // by hand: whoever is out may be put back in, and taken out again
    await pen(chase, true);
    await put(chase, "Guard", "a");
    await put(chase, "Guard", "");
    await pen(chase, false);
    await expect(rowOf(chase, "Guard")).toContainText("caught");
    await goes(gm, "Runner", 40);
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
    await expect.poll(async () => (await kept(gm)).choices).toEqual({ [(await who("Bo")).id]: "hide" });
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
      await openPursuit();
    });
    await expect(chase.locator(".sots-chase-rest .sots-chase-who").first()).toBeVisible();
    await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-chase").close());
    await expect(chase).toHaveCount(0);

    // a race: everyone on one side, a round limit, and the highest total lead wins
    await openBoard(gm);
    // of two sides it waits for the other; on one there is no quarry to fill
    await put(chase, "Runner", "a");
    await expect(chase.locator(".sots-chase-need")).toHaveText("Pursuers: put someone in");
    await sides(chase, "one");
    await expect(names(chase, "b")).toHaveText(["Runner"]);
    await look("race-one-side");
    // turned back, whoever had a side is on it again
    await sides(chase, "two");
    await expect(names(chase, "a")).toHaveText(["Runner"]);
    await look("chase-two-sides");
    await sides(chase, "one");
    await expect(chase).not.toContainText("Quarry");
    for (const name of ["Bo", "Cy", "Ada"]) await put(chase, name, "b");
    await rule(chase, "key", "all");
    await expect(chase.locator(".sots-chase-need")).toHaveText("Add a win condition");
    await rule(chase, "rounds", "all");
    await expect(chase.locator("[data-action=begin]"), "no book gives a number").toBeDisabled();
    await say(chase, "all.rounds.n", 2);
    await look("race-setup");
    await begin(chase);
    const order = /** @type {const} */ ([["Runner", gm], ["Bo", player], ["Cy", player], ["Ada", player]]);
    for (const [name, page] of order) await goes(gm, name, 1, page);
    await expect(rowOf(theirs, "Runner")).toContainText("total lead");
    await look("race-second");
    for (const [name, page] of order) await goes(gm, name, 1, page);
    await expect(chase.locator(".sots-pursuit-sheet h3")).toContainText(/won|tie/u);
    await look("race-end");
    await away(chase);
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
