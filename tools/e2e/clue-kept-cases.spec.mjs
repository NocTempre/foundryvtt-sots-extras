/**
 * What may go wrong around a clue its finders keep back, tried on an adventure
 * made up here: the switches turned while clues are kept, a clue's own answer,
 * one for certain heroes, one that hurts, two who show it at once, a player of
 * two heroes, threads, an open sheet, a hero who changes hands, no GM, and long
 * names on the smallest screen. Everything is deleted after.
 */
import { expect, test } from "./fixtures.mjs";
import { clearMade, makeAdventure } from "./made.mjs";

const NAME = "sots-extras kept cases";
const MINE = "sots-extras case mine";
const SECOND = "sots-extras case second hero of the same player, with a very long name";
const THEIRS = "sots-extras case theirs";
const HEROES = [MINE, SECOND, THEIRS];
const KEYS = ["early", "open", "yes", "no", "hurt", "twice", "second", "long", "meant", "trail"];
const LEAD = "A made-up trail.";
const ALONE = "alone";
const MORE = /** @type {Record<string, any>} */ ({ yes: { showFound: true }, no: { showFound: false }, hurt: { costs: { health: "1", morale: "" } }, trail: { lead: LEAD } });

test("a kept clue stays its finders' whatever is turned, and is shown once", { tag: ["@antagonist.kept-clues.13", "@antagonist.kept-clues.15"] }, async ({ gm, player }) => {
  const sizes = [gm, player].map((seat) => seat.viewportSize());
  const playerId = await player.evaluate(() => /** @type {any} */ (game).user.id);
  const was = await gm.evaluate((id) => {
    const g = /** @type {any} */ (game);
    return { stage: g.settings.get("sots-extras", "stage"), board: g.settings.get("sots-extras", "board"), active: g.scenes.active?.id, hero: g.users.get(id).character?.id ?? null };
  }, playerId);
  const said = (/** @type {string} */ key) => `Made-up ${key} answer.`;
  const card = (/** @type {import("@playwright/test").Page} */ seat, /** @type {string} */ key) => seat.locator(".sots-board .sots-board-card").filter({ hasText: said(key) });
  const give = (/** @type {string} */ key, /** @type {string} */ name) => gm.evaluate(async ([title, hero]) => {
    const g = /** @type {any} */ (game);
    const { giveClue } = await import(new URL("/modules/sots-extras/scripts/adventure/found.mjs", location.href).href);
    await giveClue(g.items.getName(title), [g.actors.getName(hero)]);
  }, /** @type {const} */ ([`${NAME} ${key}`, name]));
  const turn = async (/** @type {"keep"|"give"} */ field, /** @type {boolean} */ on) => {
    const button = gm.locator(`.sots-board [data-field=${field}]`);
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", String(on));
  };
  /** A clue given after it, which everyone sees, shows that the board has caught up. */
  const hidden = async (/** @type {string} */ key) => {
    await expect.poll(() => gm.evaluate((words) => {
      const { boards, run } = /** @type {any} */ (game).settings.get("sots-extras", "board");
      return JSON.stringify(boards[run]).includes(words);
    }, said(key))).toBe(false);
    await expect(card(player, key)).toHaveCount(0);
  };
  try {
    for (const hero of HEROES) await clearMade(gm, NAME, hero);
    const made = await makeAdventure(gm, NAME, [{ n: 1, title: "Made-up quay", clues: KEYS.map((key) => ({ key, text: said(key), abilities: ["charm"], ...MORE[key] })) }, { n: 2, title: "Made-up attic", clues: [{ key: ALONE, text: said(ALONE), abilities: ["charm"] }] }]);
    await gm.evaluate(async ([names, id, journal, scene, title]) => {
      const g = /** @type {any} */ (game);
      for (const name of names) await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc", ownership: { default: 0, [id]: name === names[2] ? 0 : 3 } });
      await g.items.getName(`${title} meant`).update({ "system.meant": [g.actors.getName(names[0]).id] });
      await g.users.get(id).update({ character: g.actors.getName(names[0]).id });
      await g.settings.set("sots-extras", "stage", { ...g.settings.get("sots-extras", "stage"), adventure: journal, mode: "stage" });
      await g.scenes.get(scene).activate();
    }, /** @type {const} */ ([HEROES, playerId, made.journal, made.scenes[0], NAME]));
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "board").run)).toBe(made.journal);
    // Foundry's own window for a player with no character
    await player.evaluate(async () => {
      const F = /** @type {any} */ (foundry).applications;
      for (const app of [...F.instances.values()]) if (app instanceof F.sheets.UserConfig) await app.close({ animate: false });
    });
    await gm.locator('button.tool[data-tool="board"]').click();
    await player.locator('button.tool[data-tool="board"]').click();

    // the switch counts for what is found while it is on, no more
    await turn("keep", true);
    await give("early", THEIRS);
    await expect(card(gm, "early")).toHaveClass(/is-kept/u);
    await turn("keep", false);
    await give("open", THEIRS);
    await expect(card(player, "open")).toHaveClass(/is-clue/u);
    await hidden("early");

    // a clue's own answer beats the switch both ways, and turned later it changes nothing found
    await give("no", THEIRS);
    await expect(card(gm, "no")).toHaveClass(/is-kept/u);
    await give("meant", MINE);
    await expect(card(player, "meant")).toHaveClass(/is-kept/u);
    await turn("keep", true);
    await give("yes", THEIRS);
    await expect(card(player, "yes")).toHaveClass(/is-clue/u);
    await expect(card(player, "open")).toHaveClass(/is-clue/u);
    await gm.evaluate((title) => /** @type {any} */ (game).items.getName(title).update({ "system.showFound": true }).then(() => undefined), `${NAME} no`);
    await gm.evaluate((title) => /** @type {any} */ (game).items.getName(title).update({ "system.showFound": false }).then(() => undefined), `${NAME} open`);
    await expect(card(player, "open")).toHaveClass(/is-clue/u);
    await expect(card(gm, "no")).toHaveClass(/is-kept/u);
    await hidden("no");

    // found clues off the board: nothing kept is told, and it is all there when they are back
    await turn("give", false);
    await expect(gm.locator(".sots-board [data-field=keep]")).toBeDisabled();
    await expect(gm.locator(".sots-board-switches")).toContainText("wait until found clues go on the board");
    await expect(card(player, "meant")).toHaveCount(0);
    await hidden("early");
    await turn("give", true);
    await expect(card(player, "meant")).toHaveClass(/is-kept/u);
    await expect(card(gm, "early")).toHaveClass(/is-kept/u);
    await hidden("early");

    // one that hurts names itself to nobody
    await give("hurt", THEIRS);
    const cards = () => player.evaluate(() => JSON.stringify(/** @type {any} */ (game).messages.contents.slice(-6).filter((/** @type {any} */ m) => m.visible).map((/** @type {any} */ m) => [m.flavor, m.content, m.flags])));
    await expect.poll(cards).toContain("Finding something hurts");
    for (const words of [said("hurt"), `${NAME} hurt`]) expect(await cards()).not.toContain(words);

    // a player of two heroes sees what either keeps, and whose it is
    await give("second", SECOND);
    await expect(card(player, "second")).toContainText(`Only ${SECOND} and the GM`);

    // one who holds a clue for a lead ties the lead's card: the others see the thread, never the answer; one with no card for the table is tied by nobody
    await give("trail", THEIRS);
    await expect(card(gm, "trail")).toHaveClass(/is-kept/u);
    const lead = player.locator(".sots-board .sots-board-card").filter({ hasText: LEAD });
    await expect(lead).toHaveClass(/is-lead/u);
    await gm.evaluate(async () => {
      const { ask } = await import(new URL("/modules/sots-extras/scripts/dashboard/board.mjs", location.href).href);
      for (const [a, b] of [["trail", "open"], ["early", "open"]]) await ask({ do: "tie", a, b });
    });
    const knot = player.locator(".sots-board-knot");
    await expect(knot).toHaveCount(1);
    await expect(knot).toHaveAttribute("aria-label", new RegExp(LEAD, "u"));
    await expect(card(gm, "early").locator(".sots-board-pin")).toHaveCount(0);
    await hidden("trail");

    // a scene where nothing but a kept clue is found has no place on the others' board
    await give(ALONE, THEIRS);
    await expect(card(gm, ALONE)).toHaveClass(/is-kept/u);
    await expect(gm.locator(".sots-board-band")).toHaveCount(2);
    await hidden(ALONE);
    await expect(player.locator(".sots-board-band")).toHaveCount(1);

    // the finder's sheet, open on another's screen, has it once it is shown and not before
    const owns = (/** @type {number} */ level) => gm.evaluate(([name, id, to]) => /** @type {any} */ (game).actors.getName(name).update({ [`ownership.${id}`]: to }).then(() => undefined), /** @type {const} */ ([THEIRS, playerId, level]));
    await owns(2);
    // the GM's word reaches the player's seat a moment later
    await player.waitForFunction((name) => /** @type {any} */ (globalThis).game.actors.getName(name)?.testUserPermission(/** @type {any} */ (globalThis).game.user, "OBSERVER"), THEIRS);
    await player.evaluate((name) => /** @type {any} */ (game).actors.getName(name).sheet.render({ force: true }).then(() => undefined), THEIRS);
    const list = player.locator(".sots-hero").filter({ hasText: THEIRS }).first().locator(".sots-clue-list");
    await expect(list).toContainText(said("open"));
    for (const key of ["early", "no", "trail", ALONE]) await expect(list).not.toContainText(said(key));
    await expect(list.locator(".sots-clue-scene")).toHaveCount(1);
    await card(gm, "no").locator("[data-action=boardShow]").click();
    await expect(list).toContainText(said("no"));
    await expect(list).not.toContainText(said("early"));
    await player.evaluate((name) => /** @type {any} */ (game).actors.getName(name).sheet.close().then(() => undefined), THEIRS);

    // whoever plays its finder sees it, for as long as they do
    await owns(3);
    await expect(card(player, "early")).toContainText(`Only ${THEIRS} and the GM`);
    await owns(0);
    await expect(card(player, "early")).toHaveCount(0);

    // two who show it at the same moment show it once
    await give("twice", MINE);
    await expect(card(player, "twice")).toHaveClass(/is-kept/u);
    await expect.soft(card(player, "twice"), "it says that the GM sees it too").toContainText("Only you and the GM see this", { timeout: 2000 });
    // with no GM there, its finder is told so and it stays as it is
    const gmGone = (/** @type {boolean} */ gone) => player.evaluate((yes) => {
      const { users } = /** @type {any} */ (game);
      if (yes) Object.defineProperty(users, "activeGM", { get: () => null, configurable: true });
      else Reflect.deleteProperty(users, "activeGM");
    }, gone);
    await gmGone(true);
    await card(player, "twice").locator("[data-action=boardShow]").click();
    await expect(player.locator("#notifications .notification.warning")).toHaveCount(1);
    await gmGone(false);
    // the notice was for a GM only made to look gone: it goes from the pictures after it
    await player.evaluate(() => /** @type {any} */ (ui).notifications.clear());
    await expect(card(player, "twice")).toHaveClass(/is-kept/u);
    const show = (/** @type {import("@playwright/test").Page} */ seat) => seat.evaluate(async () => {
      const { ask } = await import(new URL("/modules/sots-extras/scripts/dashboard/board.mjs", location.href).href);
      await Promise.all([1, 2].map(() => ask({ do: "show", id: "twice" })));
    });
    await Promise.all([show(gm), show(player)]);
    await expect(card(player, "twice")).toHaveClass(/is-clue/u);
    await expect(card(gm, "twice")).toHaveClass(/is-clue/u);
    // the next one shown comes after all four asked
    for (const hero of [MINE, SECOND]) await give("long", hero);
    const long = card(player, "long");
    await expect(long.locator("footer small")).toHaveAttribute("data-tooltip", new RegExp(`${MINE}.*${SECOND}`, "u"));
    // the lowest of the column: on the small screen the board ends above its button
    const button = card(player, "second").locator("[data-action=boardShow]");
    await button.focus();
    // the window made small while the keyboard is on the button; measured once the board is smaller and stands still, since before that the button is in sight anyway
    const wallNow = () => button.evaluate((el) => Math.round(/** @type {HTMLElement} */ (el.closest(".sots-board-wall")).getBoundingClientRect().height));
    const tall = await wallNow();
    for (const seat of [gm, player]) await seat.setViewportSize({ width: 1366, height: 768 });
    await expect.poll(wallNow, "the board got smaller").toBeLessThan(tall - 100);
    await expect.poll(async () => {
      const was = await wallNow();
      await player.waitForTimeout(500);
      return await wallNow() - was;
    }, "the board stands still").toBe(0);
    const under = await button.evaluate((el) => Math.max(0, Math.ceil(el.getBoundingClientRect().bottom - /** @type {HTMLElement} */ (el.closest(".sots-board-wall")).getBoundingClientRect().bottom)));
    expect.soft(under, "how much of the button is under the board's edge").toBe(0);
    const fits = await button.evaluate((el) => {
      const [a, b] = [el, /** @type {HTMLElement} */ (el.closest(".sots-board-card"))].map((x) => x.getBoundingClientRect());
      return a.bottom <= b.bottom && a.right <= b.right && a.bottom <= innerHeight;
    });
    expect(fits, "the button stands whole in its card, on the screen").toBe(true);
    await player.screenshot({ path: "aia-tmp/shots/kept-small.png" });
    await long.locator("[data-action=boardShow]").focus();
    await player.keyboard.press("Enter");
    await expect(long).toHaveClass(/is-clue/u);
    await expect(long.locator(".sots-board-pin")).toBeVisible();
    await expect.poll(() => gm.evaluate((words) => /** @type {any} */ (game).messages.contents.filter((/** @type {any} */ m) => m.content.includes("now for everyone") && m.content.includes(words)).length, said("long"))).toBe(1);
    expect(await gm.evaluate((words) => /** @type {any} */ (game).messages.contents.filter((/** @type {any} */ m) => m.content.includes("now for everyone") && m.content.includes(words)).length, said("twice"))).toBe(1);
  } finally {
    for (const [i, seat] of [gm, player].entries()) if (sizes[i]) await seat.setViewportSize(sizes[i]);
    for (const hero of HEROES) await clearMade(gm, NAME, hero);
    await gm.evaluate(async ([w, id]) => {
      const g = /** @type {any} */ (game);
      await g.users.get(id).update({ character: w.hero });
      await g.settings.set("sots-extras", "stage", w.stage);
      await g.settings.set("sots-extras", "board", w.board);
      await g.scenes.get(w.active)?.activate();
    }, /** @type {const} */ ([was, playerId]));
  }
});
