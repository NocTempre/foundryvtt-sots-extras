/**
 * The players' Adventure board, on a small adventure made up here, from both
 * seats: what is found shows by scene, nothing unfound reaches the player's
 * seat in any form, and the players tie, note and cut threads and write cards
 * of their own. The GM's two switches put found clues on it and draw the
 * links the GM set. Everything the spec made is deleted after.
 */
import { expect, test } from "./fixtures.mjs";
import { clearMade, makeAdventure } from "./made.mjs";

const NAME = "sots-extras board adventure";
const HERO = "sots-extras board hero";
const SHOTS = "aia-tmp/shots";

const clue = (/** @type {string} */ key, /** @type {any} */ more = {}) => ({ key, text: `Made-up ${key} answer.`, abilities: ["charm"], ...more });
const SCENES = [
  { n: 1, title: "Made-up printed quay", clues: [clue("scent", { lead: "A made-up scent hangs here." }), clue("boat"), clue("unfound", { text: "UNFOUND ANSWER", gm: "UNFOUND NOTE" })] },
  { n: 2, title: "Made-up printed attic", clues: [clue("letter", { after: "scent" }), clue("ledger", { after: "unfound" })] },
];

test("the table ties its clues together, and reads nothing it has not found", async ({ gm, player }) => {
  const was = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return { stage: g.settings.get("sots-extras", "stage"), board: g.settings.get("sots-extras", "board"), active: g.scenes.active?.id };
  });
  const playerId = await player.evaluate(() => /** @type {any} */ (game).user.id);
  const state = (/** @type {string} */ key, /** @type {string} */ to) => gm.evaluate(async ([k, how]) => {
    const g = /** @type {any} */ (game);
    const all = g.settings.get("sots-extras", "dashboard");
    const id = g.settings.get("sots-extras", "stage").adventure;
    const at = all[id] ?? {};
    const found = { ...at.found };
    const led = { ...at.led };
    Reflect.deleteProperty(found, k);
    Reflect.deleteProperty(led, k);
    const hero = g.actors.find((/** @type {any} */ a) => a.name === "sots-extras board hero").id;
    await g.settings.set("sots-extras", "dashboard", { ...all, [id]: { ...at, found: how === "clue" ? { ...found, [k]: { by: hero } } : found, led: how === "lead" ? { ...led, [k]: true } : led } });
  }, /** @type {const} */ ([key, to]));
  const raw = () => player.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "board"));
  const mine = async () => {
    const x = await raw();
    return x.boards[x.run];
  };
  const board = player.locator(".sots-board");
  const card = (/** @type {string} */ text) => board.locator(".sots-board-card", { hasText: text });
  const note = board.locator(".sots-board-card.is-note textarea");
  const threads = board.locator("button.sots-board-knot");
  try {
    await clearMade(gm, NAME, HERO);
    const made = await makeAdventure(gm, NAME, SCENES);
    await gm.evaluate(async ([name, id]) => {
      const pc = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc", ownership: { default: 0, [id]: 3 } });
      await /** @type {any} */ (game).users.get(id).update({ character: pc.id });
    }, /** @type {const} */ ([HERO, playerId]));
    await gm.evaluate(async ([journal, scene]) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "stage", { ...g.settings.get("sots-extras", "stage"), adventure: journal, mode: "stage" });
      await g.scenes.get(scene).activate();
    }, /** @type {const} */ ([made.journal, made.scenes[0]]));
    await expect.poll(async () => (await raw()).run).toBe(made.journal);

    await player.locator('button.tool[data-tool="board"]').click();

    // the lead given freely, then clues: each by its scene, by the name that seat knows
    await expect(card("A made-up scent hangs here.")).toHaveClass(/is-lead/u);
    await state("scent", "clue");
    await state("boat", "clue");
    await state("letter", "clue");
    await expect(card("Made-up scent answer.")).toContainText(`Found by ${HERO}`);
    await expect(board.locator(".sots-board-band")).toHaveText(["Scene 1", "Scene 2"]);
    const told = JSON.stringify(await raw());
    for (const secret of ["UNFOUND", "unfound", "ledger", "printed"]) expect(told, "what the player's seat holds").not.toContain(secret);

    // two pins tie; the thread takes a note, and comes to the GM's seat
    await card("Made-up scent answer.").locator(".sots-board-pin").click();
    await expect(board.locator("[role=status]").first()).toContainText("Now click the pin");
    await card("Made-up letter answer.").locator(".sots-board-pin").click();
    await expect(threads).toHaveCount(1);
    await threads.focus();
    await player.keyboard.press("Enter");
    await board.locator("input[name=thread]").fill("the same hand");
    await player.keyboard.press("Tab");
    await expect(threads).toHaveText("the same hand");

    // cards, text and threads grow with Foundry's Font Size, and the threads stay on their pins
    const drawn = () => board.evaluate((el) => {
      const at = (/** @type {string} */ q) => /** @type {Element} */ (el.querySelector(q)).getBoundingClientRect();
      const thread = at("svg g path");
      const pin = at(".sots-board-pin");
      return { card: at(".sots-board-card").width, thread: thread.width, off: Math.abs(thread.left - (pin.left + pin.width / 2)), text: Number.parseFloat(getComputedStyle(/** @type {Element} */ (el.querySelector(".sots-board-card p"))).fontSize) };
    });
    const small = await drawn();
    const size = await player.evaluate(() => {
      const root = document.documentElement;
      const had = root.style.fontSize;
      root.style.fontSize = `${Number.parseFloat(getComputedStyle(root).fontSize) * 1.5}px`;
      return had;
    });
    const large = await drawn();
    for (const part of /** @type {const} */ (["card", "thread", "text"])) expect(large[part] / small[part], part).toBeCloseTo(1.5, 1);
    expect(large.off, "the thread starts at its pin").toBeLessThan(6);
    await player.screenshot({ path: `${SHOTS}/board-player-large.png` });
    await player.evaluate((had) => {
      document.documentElement.style.fontSize = had;
    }, size);

    // a card of the player's own; what is half typed outlives a clue found meanwhile
    await board.locator("[data-action=boardWrite]").click();
    await expect(note).toHaveCount(1);
    await note.click();
    await player.keyboard.type("Who gains");
    await state("boat", "none");
    await expect(card("Made-up boat answer.")).toHaveCount(0);
    await player.keyboard.type(" from it?");
    await player.keyboard.press("Tab");
    await expect.poll(async () => Object.values((await mine()).notes).map((/** @type {any} */ n) => [n.text, n.by])).toEqual([["Who gains from it?", HERO]]);
    await state("boat", "clue");
    await board.locator(".sots-board-card.is-note .sots-board-pin").click();
    await card("Made-up boat answer.").locator(".sots-board-pin").click();
    await expect(threads).toHaveCount(2);

    // the GM's seat: the same board under the printed names, and the links the GM set
    await gm.locator('button.tool[data-tool="board"]').click();
    const own = gm.locator(".sots-board");
    await expect(own.locator(".sots-board-band").first()).toHaveText("Made-up printed quay");
    await expect(own.locator("button.sots-board-knot")).toHaveCount(2);
    await gm.screenshot({ path: `${SHOTS}/board-gm.png` });
    await player.screenshot({ path: `${SHOTS}/board-player.png` });
    await threads.filter({ hasText: "the same hand" }).click();
    await board.locator("[data-action=boardCut]").click();
    await expect(threads).toHaveCount(1);
    await own.locator("[data-field=auto]").click();
    await expect(board.locator("svg g:not(.is-mine)")).toHaveCount(1);
    await player.screenshot({ path: `${SHOTS}/board-player-linked.png` });

    // with found clues kept off it, the players' own cards are all there is, and their threads wait
    await own.locator("[data-field=give]").click();
    await expect(board.locator(".sots-board-card")).toHaveCount(1);
    // this adventure's alone: what the world holds of others is not this test's
    expect(JSON.stringify(await mine())).not.toContain("answer");
    await player.screenshot({ path: `${SHOTS}/board-player-own.png` });
    await own.locator("[data-field=give]").click();
    await expect(board.locator(".sots-board-card")).toHaveCount(4);
    await expect(threads).toHaveCount(1);

    // another's card goes only once the seat that throws it away is sure; one's own at once
    const trash = (/** @type {import("@playwright/test").Locator} */ of) => of.locator(".sots-board-card.is-note [data-action=boardErase]");
    const sure = gm.locator("dialog.sots-board, .application.dialog.sots-board");
    await trash(own).click();
    await expect(sure).toContainText("Who gains from it?");
    await sure.locator("[data-action=no]").click();
    await expect(sure).toHaveCount(0);
    await expect(note).toHaveCount(1);
    await trash(board).click();
    await expect(note).toHaveCount(0);

    // the table's notes are every seat's
    await player.locator('button.tool[data-tool="notes"]').click();
    await player.locator("textarea[name=table]").fill("Made-up table note");
    await player.keyboard.press("Tab");
    await gm.locator('button.tool[data-tool="notes"]').click();
    await expect(gm.locator("textarea[name=table]")).toHaveValue("Made-up table note");
  } finally {
    // its scenes go first: the scene bar follows the stage a moment after it is put back
    await clearMade(gm, NAME, HERO);
    await gm.evaluate(async ([w, id]) => {
      const g = /** @type {any} */ (game);
      await g.users.get(id).update({ character: null });
      await g.settings.set("sots-extras", "stage", w.stage);
      await g.settings.set("sots-extras", "board", w.board);
      await g.scenes.get(w.active)?.activate();
    }, /** @type {const} */ ([was, playerId]));
  }
});
