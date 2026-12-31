/**
 * The antagonist's cases on the Adventure board (tests/antagonist/adventure-board.json).
 * Made-up things, all deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { rail } from "./lf.mjs";
import { asParty, clearMade, makeAdventure, makeQuestion } from "./made.mjs";

const NAME = "sots-extras antagonist board";
const SHOTS = "aia-tmp/shots/antagonist-board";
const SCENES = [
  { n: 1, title: "Made-up quay", clues: [{ key: "rope", text: "Made-up rope.", abilities: ["charm"], core: true }] },
  { n: 2, title: "Made-up attic", clues: [] },
];

test("a reward is given once unless the GM says again, and a card says who sees it", { tag: ["@antagonist.adventure-board.2", "@antagonist.adventure-board.4", "@antagonist.adventure-board.12", "@antagonist.adventure-board.15", "@antagonist.adventure-board.17"] }, async ({ gm, player, steps }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  for (const page of [gm, player]) await page.setViewportSize({ width: 1366, height: 768 });
  const was = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return { set: ["stage", "board", "dashboard", "rules"].map((key) => [key, g.settings.get("sots-extras", key)]), active: g.scenes.active?.id };
  });
  await clearMade(gm, NAME);
  /** @type {(() => Promise<void>)|null} */
  let leave = null;
  /** @type {string[]} */
  let heroes = [];
  try {
    const { journal, scenes } = await makeAdventure(gm, NAME, SCENES);
    const asked = await makeQuestion(gm, journal, "What made-up season is it?", { who: "table", answer: "Spring" });
    heroes = await gm.evaluate(async () => {
      const made = await /** @type {any} */ (foundry).documents.Actor.create([{ name: "Made-up Ana", type: "pc" }, { name: "Made-up Berin", type: "pc" }]);
      return ["Made-up Ana", "Made-up Berin"].map((name) => made.find((/** @type {any} */ a) => a.name === name).id);
    });
    leave = await asParty(gm, heroes);
    await gm.evaluate(async ({ id, scene }) => {
      const g = /** @type {any} */ (game);
      const at = g.settings.get("sots-extras", "dashboard");
      await g.settings.set("sots-extras", "dashboard", { ...at, [id]: { found: { rope: {} }, led: {} } });
      await g.journal.get(id).setFlag("sots-extras", "rewards", { page: "", rows: [{ kind: "wealth", all: true, who: [], n: 3, when: "" }, { kind: "advance", all: true, who: [], n: 2, when: "" }] });
      await g.scenes.get(scene).activate();
    }, { id: journal, scene: scenes[0] });
    for (const page of [gm, player]) await rail(page, "board");
    const card = (/** @type {import("@playwright/test").Page} */ page, /** @type {string} */ text) => page.locator(".sots-board-card", { hasText: text });
    const grants = gm.locator(".sots-grants");
    const wealth = grants.locator(".sots-grant[data-kind=wealth]");

    steps.step("every reward says it is for each hero", async () => {
      await expect(card(gm, "Wealth")).toContainText("Wealth: 3 each");
      await expect(card(gm, "Advancement")).toContainText("Advancement points: 2 each");
    });

    steps.step("the eye says who sees the card now, and its hint what a press does", async () => {
      await card(gm, "Wealth").locator("[data-action=boardPromise]").click();
      const turn = card(gm, "Wealth").locator("[data-action=boardPromise]");
      await expect(turn.locator(".fa-eye")).toHaveCount(1);
      await expect(turn).toHaveAttribute("aria-label", "Players see this: click to hide it");
      await expect(card(player, "Wealth")).toBeVisible();
      await expect(card(player, "Advancement")).toHaveCount(0);
      // before play, the quay and, for the reward, the attic; hidden again, nothing tells of its column
      await expect(player.locator(".sots-board-band")).toHaveCount(3);
      await turn.click();
      await expect(player.locator(".sots-board-band")).toHaveCount(2);
    });

    steps.step("a card that cannot be tied yet says so", async () => {
      await gm.evaluate((uuid) => /** @type {any} */ (globalThis).fromUuidSync(uuid).update({ "system.seen": false }), asked);
      const secret = gm.locator(".sots-board-card.is-question.is-secret .sots-question-strip small");
      await expect(secret).toHaveAttribute("data-tooltip", /Once shown, it can be tied/u);
    });

    steps.step("given to one hero, it names that one and offers the rest", async () => {
      await card(gm, "Wealth").locator("[data-action=boardGive]").click();
      await wealth.locator("[data-g=all]").uncheck();
      await wealth.locator(`[data-g=who][value="${heroes[0]}"]`).check();
      await grants.locator("button[data-action=ok]").click();
      await expect(grants).toHaveCount(0);
      await expect(card(gm, "Wealth")).toContainText("Given to Made-up Ana");
      await card(gm, "Wealth").locator("[data-action=boardGive]").click();
      await expect(wealth.locator("[data-g=on]")).not.toBeChecked();
      await expect(wealth).toContainText("Given already to Made-up Ana");
      await expect(wealth.locator("[data-g=who]:checked")).toHaveValue(heroes[1] ?? "");
      await gm.screenshot({ path: `${SHOTS}/rest.png` });
      await wealth.locator("[data-g=on]").check();
      await grants.locator("button[data-action=ok]").click();
      await expect(grants).toHaveCount(0);
      await expect(card(gm, "Wealth")).toContainText("Made-up Ana and Made-up Berin");
    });

    steps.step("given to all, it is not given again unasked", async () => {
      await card(gm, "Wealth").locator("[data-action=boardGive]").click();
      await expect(wealth.locator("[data-g=on]")).not.toBeChecked();
      await grants.locator("button[data-action=dismiss], button[data-action=cancel], [data-action=close]").first().click();
      await expect(grants).toHaveCount(0);
    });
    steps.step("a reward meant for all stays so, though the window picks the rest", async () => {
      await gm.evaluate((id) => /** @type {any} */ (game).journal.get(id).update({ "flags.sots-extras.rewards.had": { reward1: { given: [/** @type {any} */ (game).actors.getName("Made-up Ana").id] } } }, { diff: false, recursive: true }), journal);
      await card(gm, "Wealth").locator("[data-action=boardGive]").click();
      await wealth.locator("[data-g=kind]").selectOption("advance");
      const turned = grants.locator('.sots-grant[data-reward="reward1"]');
      await expect(turned, "another kind still says who had it").toContainText("Given already to Made-up Ana");
      await turned.locator("[data-g=kind]").selectOption("wealth");
      await grants.locator("[data-grant-keep]").click();
      await expect.poll(() => gm.evaluate((id) => {
        const { all, who, key } = /** @type {any} */ (game).journal.get(id).getFlag("sots-extras", "rewards").rows[0];
        return { all, who, key };
      }, journal)).toEqual({ all: true, who: [], key: "reward1" });
      await grants.locator("[data-action=close], button[data-action=cancel]").first().click();
      await expect(grants).toHaveCount(0);
    });

    steps.step("two windows open on one reward give it once, and Undo of one reward leaves the other", async () => {
      const wealthOf = () => gm.evaluate((ids) => ids.map((id) => /** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "sheet")?.wealth ?? 0), heroes);
      await gm.evaluate(async (id) => {
        const { forgetRewards } = await import(new URL("/modules/sots-extras/scripts/rules/grants.mjs", location.href).href);
        await forgetRewards(/** @type {any} */ (game).journal.get(id));
      }, journal);
      await expect(card(gm, "Wealth")).toContainText("Not given yet");
      const had = await wealthOf();
      const give = (/** @type {string[]} */ kinds) => gm.evaluate(async ([id, ...on]) => {
        const { openGrants } = await import(new URL("/modules/sots-extras/scripts/rules/grants.mjs", location.href).href);
        void openGrants({ reason: "end", adventure: id });
        const el = await new Promise((ok) => {
          const look = () => {
            const all = [...document.querySelectorAll(".sots-grants:not([data-test])")];
            if (all[0]?.querySelector("[data-reward]")) ok(all[0]);
            else setTimeout(look, 50);
          };
          look();
        });
        /** @type {HTMLElement} */ (el).dataset.test = "yes";
        for (const box of /** @type {NodeListOf<HTMLInputElement>} */ (/** @type {HTMLElement} */ (el).querySelectorAll("[data-reward] [data-g=on]"))) box.checked = on.includes(String(/** @type {HTMLElement} */ (box.closest(".sots-grant")).dataset.kind));
      }, [journal, ...kinds]);
      await give(["wealth"]);
      await give(["wealth"]);
      await expect(grants).toHaveCount(2);
      await gm.evaluate(() => {
        for (const el of document.querySelectorAll(".sots-grants button[data-action=ok]")) /** @type {HTMLElement} */ (el).click();
      });
      await expect(grants).toHaveCount(0);
      await expect(card(gm, "Wealth")).toContainText("Made-up Ana and Made-up Berin");
      await give(["advance"]);
      await grants.locator("button[data-action=ok]").click();
      await expect(card(gm, "Advancement")).toContainText("Made-up Ana and Made-up Berin");
      expect((await wealthOf()).map((n, i) => n - (had[i] ?? 0))).toEqual([3, 3]);
      // the first giving's Undo, with the second standing
      await gm.evaluate(() => {
        const { ui } = /** @type {any} */ (globalThis);
        ui.sidebar.expand?.();
        ui.sidebar.changeTab("chat", "primary");
      });
      await gm.locator("#sidebar .sots-band-card", { hasText: "Wealth: 3 each" }).last().getByRole("button", { name: "Undo" }).click();
      await expect(card(gm, "Wealth")).toContainText("Not given yet");
      await expect(card(gm, "Advancement")).toContainText("Given to Made-up Ana and Made-up Berin");
    });

    steps.step("two windows open on one end give the rules' Advancement once, and one opened later may give it again", async () => {
      // how many the rules give comes with a book, which this world may not have
      const n = 2;
      await gm.evaluate(async (advancePoints) => {
        const { settings } = /** @type {any} */ (game);
        await settings.set("sots-extras", "rules", { ...settings.get("sots-extras", "rules"), advancePoints });
      }, n);
      // without an Advancement of its own, the adventure gives the rules'
      await gm.evaluate((id) => /** @type {any} */ (game).journal.get(id).setFlag("sots-extras", "rewards", { rows: [{ key: "reward1", kind: "wealth", all: true, who: [], n: 3, when: "" }] }), journal);
      const earned = () => gm.evaluate((ids) => ids.map((id) => Number(/** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "sheet")?.advanceEarned ?? 0)), heroes);
      const open = (/** @type {number} */ many) => gm.evaluate(async ({ id, many }) => {
        const { openGrants } = await import(new URL("/modules/sots-extras/scripts/rules/grants.mjs", location.href).href);
        for (let i = 0; i < many; i++) void openGrants({ reason: "end", adventure: id });
      }, { id: journal, many });
      const ok = () => gm.evaluate(() => {
        for (const el of document.querySelectorAll(".sots-grants button[data-action=ok]")) /** @type {HTMLElement} */ (el).click();
      });
      const was0 = await earned();
      const rule = grants.locator('.sots-grant[data-rule="end_advance"]');
      await open(2);
      await expect(rule).toHaveCount(2);
      await expect(rule.first().locator("[data-g=n]")).toHaveValue(String(n));
      await ok();
      await expect(grants).toHaveCount(0);
      await expect(gm.locator("#notifications"), "the second window's press says why it gave nothing").toContainText("has just been given from another window");
      const cards = gm.locator("#sidebar .sots-band-card", { hasText: "Advancement" });
      await expect.poll(earned).toEqual(was0.map((x) => x + n));
      const told = await cards.count();
      // a window opened after that is the GM's own wish; once it is through, so is the second before it
      await open(1);
      await expect(rule).toHaveCount(1);
      await ok();
      await expect(cards).toHaveCount(told + 1);
      await expect.poll(earned).toEqual(was0.map((x) => x + 2 * n));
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

test("the Style window shows the board's cards as they change, and warns of a frame or an icon used twice", { tag: ["@antagonist.adventure-board.6", "@antagonist.adventure-board.10"] }, async ({ gm }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  await gm.setViewportSize({ width: 1366, height: 768 });
  await gm.evaluate(async () => {
    const { type: Style } = /** @type {any} */ (game).settings.menus.get("sots-extras.style");
    await new Style().render({ force: true });
  });
  const app = gm.locator("#sots-extras-style");
  await app.locator("[data-tab=board]").click();
  const cards = app.locator(".sots-style-preview .sots-board-card");
  await expect(cards).toHaveCount(4);
  const seen = (/** @type {string} */ kind, /** @type {string} */ what) => app.locator(`.sots-style-preview .sots-board-card.${kind}`).first().evaluate((el, name) => getComputedStyle(el).getPropertyValue(name), what);
  expect(await seen("is-reward", "border-bottom-width")).toBe("8px");
  await gm.screenshot({ path: `${SHOTS}/style.png` });
  // the clue takes the question's frame
  await app.locator("[data-shape=cardClue][data-value=twoSquare]").click();
  await expect.poll(() => seen("is-clue", "border-top-left-radius")).toBe("0px");
  await expect(app.locator("[data-row=cardClue] .fa-triangle-exclamation")).toHaveAttribute("aria-label", "An open question’s frame is the same");
  await expect(app.locator(".sots-style-warns")).toContainText("the same as An open question’s frame");
  // a colour shows there before it is saved, and nowhere else
  await app.locator("#sots-style-core-code").fill("#1f3d5c");
  await app.locator("#sots-style-core-code").press("Tab");
  await expect.poll(() => seen("is-question", "border-top-color")).toBe("rgb(31, 61, 92)");
  expect(await gm.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--sots-extras-c-core").trim())).not.toBe("#1f3d5c");
  await gm.screenshot({ path: `${SHOTS}/style-changed.png` });
});

test("a changed look, question or scene reaches a board that is open, on both seats", { tag: ["@antagonist.adventure-board.7", "@antagonist.adventure-board.9"] }, async ({ gm, player, steps }) => {
  for (const page of [gm, player]) await page.setViewportSize({ width: 1366, height: 768 });
  const was = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return { set: ["stage", "board", "dashboard", "rules", "style", "art"].map((key) => [key, g.settings.get("sots-extras", key)]), active: g.scenes.active?.id, tables: g.tables.map((/** @type {any} */ x) => x.id) };
  });
  await clearMade(gm, NAME);
  try {
    const { journal, scenes } = await makeAdventure(gm, NAME, SCENES);
    const uuidOf = (/** @type {string|undefined} */ id) => `Scene.${id}`;
    const asked = await makeQuestion(gm, journal, "What made-up season is it?", { who: "table", answer: "Spring", critical: true, seen: true, asked: uuidOf(scenes[1]) });
    await gm.evaluate(async ({ id, scene }) => {
      const g = /** @type {any} */ (game);
      const at = g.settings.get("sots-extras", "dashboard");
      await g.settings.set("sots-extras", "dashboard", { ...at, [id]: { found: { rope: {} }, led: {} } });
      await g.scenes.get(scene).activate();
    }, { id: journal, scene: scenes[0] });
    for (const page of [gm, player]) await rail(page, "board");
    const at = (/** @type {import("@playwright/test").Page} */ page) => page.locator(`.sots-board-card[data-asked="${asked}"]`);
    for (const page of [gm, player]) await expect(at(page)).toBeVisible();
    const disc = (/** @type {import("@playwright/test").Page} */ page, /** @type {string} */ key) => page.locator(`.sots-board-card [data-mark=${key}]`).first().evaluate((el) => getComputedStyle(el).getPropertyValue("--sots-extras-disc").trim());

    steps.step("a question changed in its window changes on both boards", async () => {
      const change = (/** @type {Record<string, unknown>} */ to) => gm.evaluate(([uuid, make]) => /** @type {any} */ (globalThis).fromUuidSync(uuid).update(make), /** @type {const} */ ([asked, to]));
      await expect(at(gm)).toHaveClass(/is-needed/u);
      await change({ "system.critical": false });
      await expect(at(gm)).not.toHaveClass(/is-needed/u);
      await change({ "system.answer": "" });
      for (const page of [gm, player]) await expect(at(page)).toHaveClass(/is-blank/u);
      await change({ "system.who": "gm", "system.seen": true, "system.answer": "Autumn" });
      for (const page of [gm, player]) await expect(at(page).locator("[data-mark=askGm]")).toHaveCount(1);
      await change({ "system.critical": true });
    });

    steps.step("a scene renamed, and one deleted, leaves every card somewhere", async () => {
      await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).update({ name: "Made-up pier" }), scenes[0]);
      await expect(gm.locator(".sots-board-band", { hasText: "Made-up pier" })).toHaveCount(1);
      await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).delete(), scenes[1]);
      for (const page of [gm, player]) {
        await expect(at(page)).toBeVisible();
        await expect(page.locator(".sots-board")).not.toContainText("undefined");
      }
    });

    steps.step("a saved look is on every open board, and one too pale for the paper is warned of", async () => {
      // a question's own window stands open under the Style window
      const sheet = gm.locator(".application.sots-question [data-mark=critical]").first();
      await gm.evaluate((uuid) => /** @type {any} */ (globalThis).fromUuidSync(uuid).sheet.render({ force: true, position: { left: 0, top: 0 } }), asked);
      await expect(sheet).toBeVisible();
      await gm.evaluate(async () => {
        const { type: Style } = /** @type {any} */ (game).settings.menus.get("sots-extras.style");
        await new Style().render({ force: true });
      });
      const app = gm.locator("#sots-extras-style");
      await app.locator("[data-tab=board]").click();
      const type = async (/** @type {string} */ value) => {
        await app.locator("#sots-style-core-code").fill(value);
        await app.locator("#sots-style-core-code").press("Tab");
      };
      await type("#efe6d8");
      await expect(app.locator("[data-row=core] .fa-triangle-exclamation")).toHaveAttribute("aria-label", /Hard to read/u);
      // what is no colour changes nothing
      await type("orange");
      expect(await app.locator(".sots-style-preview").evaluate((el) => getComputedStyle(el).getPropertyValue("--sots-extras-c-core").trim())).toBe("#efe6d8");
      await type("#1f5c3d");
      await app.locator("[data-shape=cardQuestion][data-value=foot]").click();
      await app.locator("[data-action=save]").click();
      await expect.poll(() => disc(gm, "critical")).toBe("#1f5c3d");
      await expect.poll(() => sheet.evaluate((el) => getComputedStyle(el).getPropertyValue("--sots-extras-disc").trim())).toBe("#1f5c3d");
      for (const page of [gm, player]) await expect.poll(() => at(page).evaluate((el) => getComputedStyle(el).borderBottomWidth)).toBe("8px");
      await expect.poll(() => at(gm).evaluate((el) => getComputedStyle(el).borderTopColor)).toBe("rgb(31, 92, 61)");
    });
    await steps.play();
  } finally {
    await gm.evaluate(async (w) => {
      const g = /** @type {any} */ (game);
      for (const [key, value] of w.set) await g.settings.set("sots-extras", key, value);
      for (const x of g.tables.filter((/** @type {any} */ y) => !w.tables.includes(y.id))) await x.delete();
      await (w.active ? g.scenes.get(w.active)?.activate() : g.scenes.viewed?.unview());
    }, was);
    await clearMade(gm, NAME);
  }
});
