/**
 * What stands on the Adventure board shows its kind by its frame and its mark,
 * and whether the adventure needs it: the GM sees that of every clue and
 * question, a player of a clue alone, once the GM shows it. The rewards an
 * adventure keeps stand in its last scene, secret until they are shown or
 * given, and Undo takes a reward back there too. Made-up things, all deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { rail } from "./lf.mjs";
import { asParty, clearMade, makeAdventure, makeQuestion } from "./made.mjs";

/** @typedef {import("@playwright/test").Page} Page */
const NAME = "sots-extras board cards";
const SHOTS = "aia-tmp/shots/board-cards";
const SCENES = [
  { n: 1, title: "Made-up quay", clues: [
    { key: "rope", text: "Made-up rope.", abilities: ["charm"], core: true },
    { key: "oil", text: "Made-up oil.", abilities: ["charm"] },
    { key: "note", text: "Made-up note.", abilities: ["charm"], core: true },
  ] },
  { n: 2, title: "Made-up attic", clues: [] },
];

test("a card says what it is, what the adventure needs, and what it gives", async ({ gm, player, steps }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  for (const page of [gm, player]) await page.setViewportSize({ width: 1366, height: 768 });
  const was = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return { set: ["stage", "board", "dashboard"].map((key) => [key, g.settings.get("sots-extras", key)]), active: g.scenes.active?.id };
  });
  await clearMade(gm, NAME);
  /** @type {(() => Promise<void>)|null} */
  let leave = null;
  /** @type {string[]} */
  let heroes = [];
  try {
    const { journal, scenes } = await makeAdventure(gm, NAME, SCENES);
    const critical = await makeQuestion(gm, journal, "Who is the made-up traitor?", { who: "gm", critical: true });
    const asked = await makeQuestion(gm, journal, "What made-up season is it?", { who: "table", answer: "Spring" });
    heroes = await gm.evaluate(async () => {
      const made = await /** @type {any} */ (foundry).documents.Actor.create([{ name: "Made-up Ana", type: "pc" }, { name: "Made-up Berin", type: "pc" }]);
      return made.map((/** @type {any} */ a) => a.id);
    });
    leave = await asParty(gm, heroes);
    await gm.evaluate(async ({ id, scene }) => {
      const g = /** @type {any} */ (game);
      const at = g.settings.get("sots-extras", "dashboard");
      await g.settings.set("sots-extras", "dashboard", { ...at, [id]: { found: { rope: {}, oil: {} }, led: { note: true } } });
      // as an import writes them: no key yet
      await g.journal.get(id).setFlag("sots-extras", "rewards", { page: "", rows: [{ kind: "wealth", all: true, who: [], n: 3, when: "" }, { kind: "advance", all: true, who: [], n: 2, when: "the made-up mill still stands and its made-up miller is well" }] });
      await g.scenes.get(scene).activate();
    }, { id: journal, scene: scenes[0] });
    for (const page of [gm, player]) await rail(page, "board");
    const card = (/** @type {Page} */ page, /** @type {string} */ text) => page.locator(".sots-board-card", { hasText: text });
    const line = (/** @type {import("@playwright/test").Locator} */ el) => el.evaluate((e) => {
      const s = getComputedStyle(e);
      return { style: s.borderTopStyle, inner: s.outlineStyle, wide: Number.parseFloat(s.outlineWidth), colour: s.borderTopColor, foot: Number.parseFloat(s.borderBottomWidth), bend: Number.parseFloat(s.borderTopLeftRadius) };
    });

    steps.step("each kind has a frame of its own, dashed while the table does not have it", async () => {
      await expect(card(gm, "Made-up rope.")).toBeVisible();
      const clue = await line(card(gm, "Made-up oil."));
      const lead = await line(gm.locator(".sots-board-card.is-lead"));
      const blank = await line(gm.locator(`.sots-board-card[data-asked="${critical}"]`));
      const answered = await line(gm.locator(`.sots-board-card[data-asked="${asked}"]`));
      const reward = await line(card(gm, "Wealth"));
      expect(clue).toMatchObject({ style: "solid", wide: 0 });
      expect(clue.bend).toBeGreaterThan(0);
      expect(lead).toMatchObject({ style: "dashed", wide: 0 });
      expect(answered).toMatchObject({ style: "solid", inner: "solid", bend: 0 });
      expect(answered.wide).toBeGreaterThan(0);
      expect(blank).toMatchObject({ inner: "dashed", bend: 0 });
      expect(reward.style).toBe("dashed");
      expect(reward.foot).toBeGreaterThan(clue.foot);
      // what the adventure needs is one colour on a clue and a question alike
      const core = await line(card(gm, "Made-up rope."));
      expect(core.colour).toBe(blank.colour);
      expect(core.colour).not.toBe(clue.colour);
      expect(reward.colour).not.toBe(clue.colour);
    });

    steps.step("only the GM sees what is core, until the players may", async () => {
      await expect(card(gm, "Made-up rope.").locator(".sots-mark")).toHaveCount(2);
      await expect(card(gm, "Made-up oil.").locator(".sots-mark")).toHaveCount(1);
      await expect(gm.locator(".sots-board-card.is-lead")).toHaveClass(/is-needed/u);
      await expect(card(player, "Made-up rope.")).toBeVisible();
      await expect(player.locator(".sots-board-card.is-needed")).toHaveCount(0);
      expect(await player.evaluate(() => JSON.stringify(/** @type {any} */ (game).settings.get("sots-extras", "board")))).not.toContain("\"core\"");
      const item = (/** @type {boolean|null} */ on) => gm.evaluate((to) => /** @type {any} */ (game).items.find((/** @type {any} */ i) => i.type === "sots-extras.clue" && i.system.key === "rope").update({ "system.showCore": to }), on);
      await item(true);
      await expect(card(player, "Made-up rope.")).toHaveClass(/is-needed/u);
      await expect(player.locator(".sots-board-card.is-needed")).toHaveCount(1);
      await item(null);
      await expect(player.locator(".sots-board-card.is-needed")).toHaveCount(0);
    });

    steps.step("a reward is secret until it is shown or given", async () => {
      await expect(card(gm, "the made-up mill still stands and its made-up miller is well")).toBeVisible();
      await expect(player.locator(".sots-board-card.is-reward")).toHaveCount(0);
      // the GM's strip lies on the card's foot from side to side, its words on one line
      const strip = card(gm, "Wealth").locator(".sots-question-strip");
      expect(await strip.locator("small").evaluate((e) => [e.scrollWidth <= e.clientWidth + 1, e.clientHeight < 28])).toEqual([true, true]);
      const wide = async (/** @type {import("@playwright/test").Locator} */ el) => (await el.boundingBox())?.width ?? 0;
      expect(await wide(strip)).toBeGreaterThan((await wide(card(gm, "Wealth"))) - 12);
      await gm.screenshot({ path: `${SHOTS}/gm.png` });
      await player.screenshot({ path: `${SHOTS}/player.png` });
      await card(gm, "Wealth").locator("[data-action=boardPromise]").click();
      await expect(card(player, "Wealth")).toBeVisible();
      await expect(card(player, "Wealth").locator("button")).toHaveCount(0);
      await card(gm, "Wealth").locator("[data-action=boardPromise]").click();
      await expect(player.locator(".sots-board-card.is-reward")).toHaveCount(0);
    });

    steps.step("given from the board, it says who had it, and Undo takes that back", async () => {
      await card(gm, "Wealth").locator("[data-action=boardGive]").click();
      const grants = gm.locator(".sots-grants");
      await expect(grants.locator("[name=adventure]")).toHaveValue(journal);
      await expect(grants.locator(".sots-grant[data-kind=wealth] [data-g=on]")).toBeChecked();
      await expect(grants.locator(".sots-grant[data-kind=advance] [data-g=on]")).not.toBeChecked();
      await grants.locator("button[data-action=ok]").click();
      await expect(card(player, "Wealth")).toBeVisible();
      await expect(card(player, "Wealth")).not.toHaveClass(/is-blank/u);
      await expect(player.locator(".sots-board-card.is-reward")).toHaveCount(1);
      await gm.screenshot({ path: `${SHOTS}/given.png` });
      await gm.evaluate(() => {
        const { ui } = /** @type {any} */ (globalThis);
        ui.sidebar.expand?.();
        ui.sidebar.changeTab("chat", "primary");
      });
      await gm.locator("#sidebar .sots-band-card").last().getByRole("button", { name: "Undo" }).click();
      await expect(player.locator(".sots-board-card.is-reward")).toHaveCount(0);
      await expect(card(gm, "Wealth")).toHaveClass(/is-blank/u);
    });
    await steps.play();
  } finally {
    await leave?.();
    await gm.evaluate(async ({ w, ids }) => {
      const g = /** @type {any} */ (game);
      for (const [key, value] of w.set) await g.settings.set("sots-extras", key, value);
      for (const id of ids) await g.actors.get(id)?.delete();
      await (w.active ? g.scenes.get(w.active)?.activate() : g.scenes.viewed?.unview());
    }, { w: was, ids: heroes });
    await clearMade(gm, NAME);
  }
});
