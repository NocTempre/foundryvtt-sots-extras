/**
 * The clue guide walked as written, on a small adventure made up here: the
 * GM's seat sets clues up follows them, and a player's finds one and ties the Adventure board.
 */
import { makeAdventure, makeQuestion } from "../made.mjs";
import { expect, test as base, tidy, walkGuide } from "./page.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const HERO = "Example hero";
const SCENES = [
  { n: 1, title: "Example quay", clues: [
    { key: "porter", lead: "Example quiet porter", text: "Example hidden note", abilities: ["charm"], core: true },
    { key: "thread", text: "Example torn thread" },
  ] },
  { n: 2, title: "Example attic", clues: [] },
];
/** @type {Record<string, string>} each clue's name on its row, by its key */
const NAMES = { porter: "Example porter", thread: "Example loose thread" };

/** The table in the adventure's first scene, which leads to its second, with one hero, the player's. */
const test = base.extend(/** @type {import("@playwright/test").Fixtures<{table: void}, Record<never, never>, {gm: Page, player: Page}>} */ ({
  table: [async ({ gm, player }, use) => {
    // Foundry opens a player with no hero on their own settings, in front of the drawer
    await tidy(player);
    const user = await player.evaluate(() => /** @type {any} */ (game).user.id);
    const { journal, scenes } = await makeAdventure(gm, "Example adventure", SCENES);
    await gm.evaluate(async ({ hero, id, book, first, names }) => {
      const g = /** @type {any} */ (game);
      for (const i of g.items.filter((/** @type {any} */ x) => x.type === "sots-extras.clue" && x.system.book === book)) await i.update({ name: names[i.system.key] });
      await g.scenes.get(first).update({ "flags.sots-extras.adventure.outs": [2] });
      const pc = await /** @type {any} */ (foundry).documents.Actor.create({ name: hero, type: "pc", ownership: { default: 0, [id]: 3 } });
      for (let i = 0; i < 100 && !pc.items.getName("Charm"); i++) {
        await new Promise((r) => {
          setTimeout(r, 100);
        });
      }
      await pc.items.getName("Charm").update({ "system.rating": 2, "system.pool": 2 });
      await g.users.get(id).update({ character: pc.id });
      await g.scenes.get(first).activate();
    }, { hero: HERO, id: user, book: journal, first: scenes[0], names: NAMES });
    // the lead written goes to the table as the scene opens: from there on the drawers hold still
    await expect.poll(() => progress(gm)).toMatchObject({ led: { porter: true } });
    // a drawer opened before a seat has come to the scene is the canvas's, and shut again on arrival
    for (const seat of [gm, player]) {
      await seat.waitForFunction((id) => {
        const c = /** @type {any} */ (globalThis).canvas;
        return c.ready && !c.loading && c.scene?.id === id && /** @type {any} */ (foundry).applications.instances.get("sots-extras-dashboard")?.view !== "canvas";
      }, scenes[0], { polling: 200 });
    }
    await expect.poll(() => player.evaluate(() => {
      const g = /** @type {any} */ (game);
      return [g.user.character?.name, g.settings.get("sots-extras", "stage").n];
    })).toEqual([HERO, 1]);
    await use();
    // Foundry breaks on a card deleted while it slides in, and a seat in the background is slow to draw
    await player.waitForFunction(() => !document.querySelector("#chat-notifications .spacer, #chat-notifications .message[hidden]"), null, { polling: 200 });
    await player.evaluate(async () => {
      const s = /** @type {any} */ (foundry).applications.instances.get("sots-extras-dashboard");
      if (s?.pane) {
        await s.togglePane(s.pane);
      }
      await s?.setView("stage");
    });
  }, { auto: true }],
}));

/** What the example adventure's table has got to. */
const progress = (/** @type {Page} */ page) => page.evaluate(() => {
  const g = /** @type {any} */ (game);
  return g.settings.get("sots-extras", "dashboard")[g.journal.getName("Example adventure").id] ?? {};
});

/** An example clue's own data, by its name. */
const clue = (/** @type {Page} */ page, /** @type {string} */ name) => page.evaluate((t) => /** @type {any} */ (game).items.find((/** @type {any} */ i) => i.type === "sots-extras.clue" && i.name === t)?.system.toObject(), name);

/** The example adventure's Adventure board. */
const board = (/** @type {Page} */ page) => page.evaluate(() => {
  const x = /** @type {any} */ (game).settings.get("sots-extras", "board");
  return x.boards?.[x.run] ?? {};
});

/**
 * Puts a card a player wrote on the board, tied or not to the lead there. Each test names its own: a seat remembers the thread it picked last.
 * @param {Page} gm
 * @param {string} id
 * @param {boolean} tied
 */
async function written(gm, id, tied) {
  await expect.poll(async () => (await board(gm)).cards?.length).toBe(1);
  await gm.evaluate(async ([key, text, by, tie]) => {
    const g = /** @type {any} */ (game);
    const all = g.settings.get("sots-extras", "board");
    await g.settings.set("sots-extras", "board", { ...all, boards: { ...all.boards, [all.run]: { ...all.boards[all.run], notes: { [key]: { scene: 1, text, by } }, threads: tie ? { [JSON.stringify([key, "porter"])]: { note: "" } } : {} } } });
  }, /** @type {const} */ ([id, "Example question", HERO, tied]));
}

test("clues: add a clue", async ({ gm }) => {
  await walkGuide(gm, "clues", "add-a-clue");
  await expect.poll(() => clue(gm, "Example oil stain")).toMatchObject({ text: "Example rare oil", abilities: ["charm"], scene: 1, scenes: [2] });
});

test("clues: find what a clue lacks", async ({ gm }) => {
  await walkGuide(gm, "clues", "find-what-a-clue-lacks");
  await expect.poll(() => clue(gm, "Example loose thread")).toMatchObject({ general: true });
});

test("clues: change many cells at once", async ({ gm }) => {
  await walkGuide(gm, "clues", "change-many-cells-at-once");
  await expect.poll(() => clue(gm, "Example frayed thread")).toMatchObject({ abilities: ["charm"], text: "Example torn thread" });
});

test("clues: link clues in a chain", async ({ gm }) => {
  await walkGuide(gm, "clues", "link-clues-in-a-chain");
  await expect.poll(() => clue(gm, "Example loose thread")).toMatchObject({ after: "porter", must: ["porter"] });
});

test("clues: take a link away", async ({ gm }) => {
  await gm.evaluate((name) => /** @type {any} */ (game).items.find((/** @type {any} */ i) => i.type === "sots-extras.clue" && i.name === name).update({ "system.after": "porter" }), NAMES.thread);
  await walkGuide(gm, "clues", "take-a-link-away");
  await expect.poll(() => clue(gm, "Example loose thread")).toMatchObject({ after: "", also: [], must: [] });
});

/** An open question's own data, by its name. */
const question = (/** @type {Page} */ page, /** @type {string} */ name) => page.evaluate((t) => /** @type {any} */ (game).items.find((/** @type {any} */ i) => i.type === "sots-extras.question" && i.name === t)?.system.toObject(), name);

test("clues: keep track of open questions", async ({ gm }) => {
  await walkGuide(gm, "clues", "keep-track-of-open-questions");
  await expect.poll(() => question(gm, "Example traitor")).toMatchObject({ critical: true, who: "gm" });
});

test("clues: answer an open question", async ({ gm }) => {
  await makeQuestion(gm, await gm.evaluate(() => String(/** @type {any} */ (game).journal.getName("Example adventure").id)), "Example traitor", { critical: true });
  await walkGuide(gm, "clues", "answer-an-open-question");
  await expect.poll(() => question(gm, "Example traitor")).toMatchObject({ answer: "Example aunt" });
});

test("clues: follow clues in play", async ({ gm }) => {
  await walkGuide(gm, "clues", "follow-clues-in-play");
  await expect.poll(() => gm.evaluate((name) => /** @type {any} */ (game).actors.getName(name).items.filter((/** @type {any} */ i) => i.type === "sots-extras.clue").map((/** @type {any} */ i) => i.system.text), HERO)).toEqual(["Example hidden note"]);
});

test("clues: choose what players see", async ({ gm, player }) => {
  const open = player.locator("#sots-extras-dashboard [data-leads=open]");
  await expect(open).toContainText("Example quiet porter");
  await expect(open).not.toContainText("Charm");
  await walkGuide(gm, "clues", "choose-what-players-see");
  await expect(open).toContainText("Try Charm");
  await expect(open).toContainText("Core");
});

test("clues: keep leads back", async ({ gm }) => {
  await walkGuide(gm, "clues", "keep-leads-back");
  await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).journal.getName("Example adventure").getFlag("sots-extras", "holdFree"))).toBe(true);
});

test("clues: let finders keep their clues", async ({ gm, player }) => {
  await walkGuide(gm, "clues", "let-finders-keep-their-clues");
  await expect(player.locator("#sots-extras-dashboard [data-leads=known]")).toContainText("Example hidden note");
});

test("clues: look for clues as a player", async ({ gm, player }) => {
  await walkGuide(player, "clues", "look-for-clues-as-a-player");
  await expect.poll(() => progress(gm)).toHaveProperty("found.porter");
});

test("clues: write a card on the Adventure board", async ({ gm, player }) => {
  await walkGuide(player, "clues", "write-a-card-on-the-adventure-board");
  await expect.poll(async () => Object.values((await board(gm)).notes ?? {})).toEqual([{ scene: 1, text: "Example question", by: HERO }]);
});

test("clues: tie two cards together", async ({ gm, player }) => {
  await written(gm, "card1", false);
  await walkGuide(player, "clues", "tie-two-cards-together");
  await expect.poll(async () => (await board(gm)).threads).toEqual({ [JSON.stringify(["card1", "porter"])]: { note: "Example hunch" } });
});

test("clues: take a thread or a card away", async ({ gm, player }) => {
  await written(gm, "card2", true);
  await walkGuide(player, "clues", "take-a-thread-or-a-card-away");
  await expect.poll(async () => {
    const { threads, notes } = await board(gm);
    return { threads, notes };
  }).toEqual({ threads: {}, notes: {} });
});

test("clues: choose what goes on the Adventure board", async ({ gm }) => {
  await walkGuide(gm, "clues", "choose-what-goes-on-the-adventure-board");
  await expect.poll(() => board(gm)).toMatchObject({ auto: true, give: false, cards: [] });
});

test("clues: show the players a reward", async ({ gm, player }) => {
  await gm.evaluate(() => /** @type {any} */ (game).journal.getName("Example adventure").setFlag("sots-extras", "rewards", { page: "", rows: [{ kind: "wealth", all: false, who: [], n: 3, when: "" }] }));
  await walkGuide(gm, "clues", "show-the-players-a-reward");
  await expect.poll(() => player.evaluate(() => /** @type {any} */ (game).journal.getName("Example adventure").getFlag("sots-extras", "rewards").had?.reward1?.shown)).toBe(true);
});
