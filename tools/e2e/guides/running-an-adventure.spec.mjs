/** The guide's page on running an adventure walked as written, on a small adventure made up here. */
import { makeAdventure, PARTS } from "../made.mjs";
import { HERO, expect, test as base, walkGuide } from "./party.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const LINE = "Example words, spoken.";

/** Folds the Stage Manager's open drawer, whose tool would else shut it. */
const shut = (/** @type {Page} */ page) => page.evaluate(async () => {
  const s = /** @type {any} */ (foundry).applications.instances.get("sots-extras-dashboard");
  if (s?.pane) await s.togglePane(s.pane);
});

const test = base.extend(/** @type {import("@playwright/test").Fixtures<{adventure: void}, Record<never, never>, {gm: Page, player: Page, party: void}>} */ ({
  adventure: [async ({ gm, party: _party }, use) => {
    const { journal, scenes } = await makeAdventure(gm, "Example adventure", [{ n: 0, title: "Example title", clues: [] }, { n: 1, title: "Example quay", clues: [] }, { n: 2, title: "Example road", clues: [] }]);
    await gm.evaluate(async ({ id, ids, line, montageParts }) => {
      const g = /** @type {any} */ (game);
      const at = "flags.sots-extras.adventure";
      const porter = await /** @type {any} */ (foundry).documents.Actor.create({ name: "Example porter", type: "npc" });
      const [text] = await g.journal.get(id).createEmbeddedDocuments("JournalEntryPage", [{ name: "Example quay", type: "text" }]);
      await g.journal.get(id).createEmbeddedDocuments("JournalEntryPage", [{ name: "Example quay Example map", type: "image", src: "icons/svg/book.svg", flags: { "sots-extras": { handout: true, follows: text.id } } }]);
      await g.scenes.get(ids[0]).update({ [`${at}.start`]: [{ text: "What season is it?", answer: "" }] });
      await g.scenes.get(ids[1]).update({ [`${at}.page`]: text.id, [`${at}.readaloud`]: [{ speaker: porter.uuid, text: line }] });
      await g.scenes.get(ids[1]).createEmbeddedDocuments("Token", [(await porter.getTokenDocument({ hidden: true, disposition: 0 })).toObject()]);
      await g.scenes.get(ids[2]).update({ [`${at}.montage`]: "custom", [`${at}.montageParts`]: montageParts });
      await g.scenes.get(ids[1]).activate();
    }, { id: journal, ids: scenes, line: LINE, montageParts: PARTS });
    await gm.waitForFunction((id) => {
      const c = /** @type {any} */ (globalThis).canvas;
      return c.ready && !c.loading && c.scene?.id === id;
    }, scenes[1]);
    await expect.poll(async () => {
      if (await gm.locator("#scene-navigation .scene", { hasText: "Example road" }).isVisible()) return true;
      await gm.locator("#scene-navigation [data-action=toggleExpand]").click();
      return false;
    }, { intervals: [1000] }).toBe(true);
    await shut(gm);
    await use();
    await shut(gm);
    await gm.evaluate(() => /** @type {any} */ (game).scenes.active.view());
  }, { auto: true }],
}));

/** What this seat's stage shows. */
const stage = (/** @type {Page} */ page) => page.locator("#sots-extras-dashboard .sots-screen-presented");

/** A flag of the example scene of this name. */
const flag = (/** @type {Page} */ page, /** @type {string} */ name, /** @type {string} */ key) => page.evaluate(([n, k]) => /** @type {any} */ (game).scenes.getName(n).getFlag("sots-extras", k), [name, key]);

test("running an adventure: start the game with questions", async ({ gm, player }) => {
  await walkGuide(gm, "running-an-adventure", "start-the-game-with-questions");
  await gm.keyboard.press("Tab");
  await expect.poll(async () => (await flag(gm, "Example title", "adventure")).start[0].answer).toBe("Autumn");
  await expect(player.locator("#sots-extras-dashboard .sots-screen-answer")).toHaveText("Autumn");
});

test("running an adventure: choose who is in the scene", async ({ gm, player }) => {
  await gm.evaluate(async () => {
    if (!(/** @type {any} */ (game).actors.getName("Example guard"))) await /** @type {any} */ (foundry).documents.Actor.create({ name: "Example guard", type: "npc" });
  });
  await walkGuide(gm, "running-an-adventure", "choose-who-is-in-the-scene");
  const card = (/** @type {Page} */ page, /** @type {string} */ name) => page.locator("#sots-extras-dashboard .sots-screen-tile", { hasText: name });
  await expect(card(player, "Example guard")).toBeVisible();
  await expect(card(gm, "Example porter")).toHaveCount(0);
});

test("running an adventure: show a picture to the players", async ({ gm, player }) => {
  await walkGuide(gm, "running-an-adventure", "show-a-picture-to-the-players");
  await expect(stage(player).locator("img")).toBeVisible();
});

test("running an adventure: have someone speak", async ({ gm, player }) => {
  await walkGuide(gm, "running-an-adventure", "have-someone-speak");
  await expect(player.locator("#sots-extras-dashboard .sots-screen-speaker")).toContainText(LINE);
});

test("running an adventure: tell a journey as a montage", async ({ gm }) => {
  await walkGuide(gm, "running-an-adventure", "tell-a-journey-as-a-montage");
  await expect(gm.locator("#sidebar .sots-montage-ask").last()).toContainText(HERO);
});

test("running an adventure: take the heroes into the spirit world", async ({ gm, player }) => {
  await walkGuide(gm, "running-an-adventure", "take-the-heroes-into-the-spirit-world");
  for (const page of [gm, player]) await expect(page.locator("#sots-extras-dashboard .sots-screen-tile.is-over", { hasText: HERO })).toBeVisible();
});
