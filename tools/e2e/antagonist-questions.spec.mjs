/**
 * What the antagonist asked of the open questions: words of one's own beside
 * the suggestions, a secret that no window of a player's gives away, two seats
 * at one answer, long words, a crowd of questions on the smallest screen, what
 * an answer points at gone, and the first adventure's own questions, brought
 * in twice over a GM's changes. Made-up things, but for that; all deleted.
 */
import fs from "node:fs";
import { expect, test, toPageOf } from "./fixtures.mjs";
import { haveBook } from "./books.mjs";
import { cleanup, drawer, importBook, pdf, rail } from "./lf.mjs";
import { clearMade, makeAdventure, makeQuestion } from "./made.mjs";

/** @typedef {import("@playwright/test").Page} Page */
const NAME = "sots-extras antagonist questions";
const SHOTS = "aia-tmp/shots/antagonist-questions";
const LONG = "The made-up opera of the seven made-up rivers. A miller drowns his made-up brother, a ferryman sings of it to the wrong widow, and the last act floods the made-up stage while the whole house weeps.";
const SCENES = [
  { n: 0, title: "Made-up opening", clues: [] },
  { n: 1, title: "Made-up quay", clues: Array.from({ length: 10 }, (_, i) => ({ key: `clue${i}`, text: `Made-up clue ${i}.`, abilities: ["charm"] })) },
];

/** Runs a test on the made-up adventure, its title scene in play on the smallest screen, and cleans up. */
async function onAdventure(/** @type {Page} */ gm, /** @type {Page} */ player, /** @type {(made: {journal: string, scenes: string[]}) => Promise<void>} */ work) {
  fs.mkdirSync(SHOTS, { recursive: true });
  const sizes = [gm.viewportSize(), player.viewportSize()];
  for (const page of [gm, player]) await page.setViewportSize({ width: 1366, height: 768 });
  const was = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return { set: ["stage", "board", "dashboard"].map((key) => [key, g.settings.get("sots-extras", key)]), active: g.scenes.active?.id };
  });
  await clearMade(gm, NAME);
  try {
    const made = await makeAdventure(gm, NAME, SCENES);
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).update({ "flags.sots-extras.adventure.start": [] }), made.scenes[0]);
    await enter(gm, made.scenes[0]);
    // a test before may have left a seat on the board, and Foundry opens a player with no hero on their own settings
    for (const page of [gm, player]) {
      await page.evaluate(async () => {
        const all = /** @type {any} */ (foundry).applications.instances;
        for (const app of [...all.values()]) if (app.id.startsWith("UserConfig")) await app.close({ animate: false });
        await all.get("sots-extras-dashboard").setView("stage");
      });
    }
    await work(made);
  } finally {
    await gm.evaluate(async (w) => {
      const g = /** @type {any} */ (game);
      for (const app of [.../** @type {any} */ (foundry).applications.instances.values()]) if (app.document?.type === "sots-extras.question") await app.close();
      await /** @type {any} */ (foundry).applications.instances.get("sots-extras-clue-manager")?.close();
      for (const [key, value] of w.set) await g.settings.set("sots-extras", key, value);
      await (w.active ? g.scenes.get(w.active)?.activate() : g.scenes.viewed?.unview());
    }, was);
    await clearMade(gm, NAME);
    for (const [i, page] of [gm, player].entries()) if (sizes[i]) await page.setViewportSize(sizes[i]);
  }
}

/** The table goes to a scene, and the canvas is drawn. */
async function enter(/** @type {Page} */ gm, /** @type {string} */ id) {
  await gm.evaluate((x) => /** @type {any} */ (game).scenes.get(x).activate(), id);
  await gm.waitForFunction((x) => {
    const c = /** @type {any} */ (globalThis).canvas;
    return c.ready && !c.loading && c.scene?.id === x;
  }, id);
}

const system = (/** @type {Page} */ gm, /** @type {string} */ uuid) => gm.evaluate((u) => /** @type {any} */ (globalThis).fromUuidSync(u).system.toObject(), uuid);
/** Whether all of an element's words show, with nothing cut off or left to scroll to. */
const whole = (/** @type {import("@playwright/test").Locator} */ el) => el.evaluate((e) => e.scrollHeight <= e.clientHeight + 1 && e.scrollWidth <= e.clientWidth + 1);

test("a secret question gives nothing away, and an answer is the GM's own words, changed and taken back", { tag: ["@should-fail", "@antagonist.questions.2", "@antagonist.questions.4", "@antagonist.questions.8", "@antagonist.questions.9", "@antagonist.questions.10", "@antagonist.questions.17"] }, async ({ gm, player }) => {
  await onAdventure(gm, player, async ({ journal, scenes }) => {
    const clue = await gm.evaluate((b) => String(/** @type {any} */ (game).items.find((/** @type {any} */ i) => i.type === "sots-extras.clue" && i.system.book === b && i.system.key === "clue0").uuid), journal);
    const secret = await makeQuestion(gm, journal, "SECRET made-up traitor?", { who: "gm", critical: true, options: [{ name: "SECRET mate", uuid: "" }, { name: "SECRET cook", uuid: "" }], returns: [{ uuid: `Scene.${scenes[1]}`, beat: "" }, { uuid: clue, beat: "" }] });
    const did = await makeQuestion(gm, journal, "SECRET what did the made-up heroes burn?", { who: "heroes", critical: true, asked: `Scene.${scenes[1]}` });
    const opening = gm.locator("#sots-extras-dashboard .sots-screen-opening");
    await expect(opening.locator(".sots-question-left"), "what the heroes will do is not due yet").toContainText("1 core question still blank");
    await expect(opening.locator(".sots-question-left")).toContainText("Only you");
    // its button leads to where they are written
    await opening.locator("[data-action=questions]").click();
    const written = gm.locator("#sots-extras-clue-manager");
    await expect(written).toContainText("SECRET made-up traitor?");
    await written.locator(".window-header [data-action=close]").click();
    await expect(written).toHaveCount(0);
    await expect(opening).toContainText("Nothing for the table to answer yet. Turn on the pen");
    const theirs = player.locator("#sots-extras-dashboard .sots-screen-opening");
    await expect(theirs).toContainText("Nothing for the table to answer yet.");
    await expect(theirs, "a player has no pen here").not.toContainText("Turn on the pen");
    await gm.screenshot({ path: `${SHOTS}/opening.png` });

    await enter(gm, scenes[1]);
    await drawer(gm, "clues");
    const needed = gm.locator(`#sots-extras-dashboard .sots-needed[data-asked="${secret}"]`);
    await toPageOf(needed);
    // what the heroes will do here is put to the GM here, who writes it down
    const deed = gm.locator(`#sots-extras-dashboard .sots-needed[data-asked="${did}"]`);
    await expect(deed).toContainText("This scene settles it.");
    await expect(deed.locator("textarea[data-answer]")).toBeVisible();
    await expect(needed).toHaveClass(/is-owed/u);
    await needed.locator("select[data-answer]").selectOption({ label: "Your own…" });
    const own = needed.locator("textarea[data-answer]");
    await expect(own).toBeVisible();
    await gm.keyboard.type("SECRET made-up stranger");
    await gm.keyboard.press("Tab");
    await expect.poll(async () => (await system(gm, secret)).answer).toBe("SECRET made-up stranger");
    await expect(needed).toContainText("SECRET made-up stranger");

    // the clue it returns in is found: the player reads the clue, and nothing of the question
    await gm.evaluate(async (id) => {
      const g = /** @type {any} */ (game);
      const all = g.settings.get("sots-extras", "dashboard");
      await g.settings.set("sots-extras", "dashboard", { ...all, [id]: { ...all[id], found: { clue0: {} } } });
    }, journal);
    for (const page of [gm, player]) await rail(page, "board");
    await expect(player.locator(".sots-board-card", { hasText: "Made-up clue 0." })).toBeVisible();
    await expect(player.locator("body")).not.toContainText("SECRET");
    await expect(player.locator("body")).not.toContainText("core question");

    // one press on its name opens the window that changes it
    await needed.locator("[data-action=question]").click();
    const sheet = gm.locator(".sots-question");
    await sheet.locator("select[data-answer]").selectOption({ label: "SECRET cook" });
    await expect(needed).toContainText("SECRET cook");
    await sheet.locator("select[data-answer]").selectOption({ label: "Not decided" });
    await expect(needed).toHaveClass(/is-owed/u);
    expect((await system(gm, secret)).answer).toBe("");
  });
});

test("the GM and a player at one answer lose no words, and end with the same", { tag: ["@antagonist.questions.7"] }, async ({ gm, player }) => {
  await onAdventure(gm, player, async ({ journal }) => {
    const asked = await makeQuestion(gm, journal, "What made-up season is it?", { who: "table" });
    const field = (/** @type {Page} */ page) => page.locator("#sots-extras-dashboard .sots-screen-opening textarea[data-answer]");
    await field(player).click();
    await player.keyboard.type("Made-up aut");
    await gm.evaluate((u) => /** @type {any} */ (globalThis).fromUuidSync(u).update({ "system.answer": "Made-up spring" }), asked);
    await expect(field(gm)).toHaveValue("Made-up spring");
    await player.keyboard.type("umn");
    await expect(field(player)).toHaveValue("Made-up autumn");
    await player.keyboard.press("Tab");
    await expect(field(gm)).toHaveValue("Made-up autumn");
    await expect(field(player)).toHaveValue("Made-up autumn");
  });
});

test("long words show whole, and a crowd of questions fits the smallest screen", { tag: ["@antagonist.questions.5", "@antagonist.questions.15", "@antagonist.questions.18", "@antagonist.questions.19"] }, async ({ gm, player }) => {
  test.setTimeout(240_000);
  await onAdventure(gm, player, async ({ journal, scenes }) => {
    const told = await makeQuestion(gm, journal, "Which made-up opera does the whole made-up city hum, and why does nobody dare to say so?", { who: "table", answer: LONG });
    const secret = await makeQuestion(gm, journal, "SECRET made-up guest?", { who: "gm", critical: true });
    for (let i = 0; i < 10; i++) await makeQuestion(gm, journal, `Which of the made-up doors of the old quay was left open on night ${i + 1}?`, { who: "gm", options: Array.from({ length: 6 }, (_, k) => ({ name: `Made-up door ${k + 1}`, uuid: "" })), returns: i < 5 ? [{ uuid: `Scene.${scenes[1]}`, beat: "" }] : [] });
    const seen = (/** @type {Page} */ page) => page.locator("#sots-extras-dashboard .sots-screen-opening textarea[data-answer]");
    for (const page of [gm, player]) {
      await expect(seen(page)).toHaveValue(LONG);
      expect(await whole(seen(page)), "in the title scene").toBe(true);
    }
    // the GM's board opens for all
    await rail(gm, "board");
    for (const page of [gm, player]) {
      const card = page.locator(`.sots-board-card[data-asked="${told}"]`);
      await expect(card).toBeVisible();
      expect(await whole(card.locator("textarea")), "on the board").toBe(true);
      expect(await whole(card), "the card").toBe(true);
    }
    const strip = gm.locator(`.sots-board-card[data-asked="${secret}"] .sots-question-strip`);
    expect(await whole(strip.locator("small")), "Only you").toBe(true);
    await strip.locator("button").hover();
    await expect(gm.locator("#tooltip")).toContainText("the question and its answer");
    await gm.mouse.move(700, 4);
    // no two cards on top of each other
    const clash = await gm.locator(".sots-board-card").evaluateAll((all) => {
      const at = all.map((e) => e.getBoundingClientRect());
      return at.some((a, i) => at.some((b, k) => k > i && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom));
    });
    expect(clash).toBe(false);
    await gm.screenshot({ path: `${SHOTS}/board-gm.png` });
    await player.screenshot({ path: `${SHOTS}/board-player.png` });

    await gm.evaluate(async () => (await import(new URL("/modules/sots-extras/scripts/dashboard/clue-manager.mjs", location.href).href)).openClueManager(null));
    const manager = gm.locator("#sots-extras-clue-manager");
    await manager.locator("[data-view=questions]").click();
    await expect(manager.locator("tbody tr")).toHaveCount(12);
    await gm.screenshot({ path: `${SHOTS}/manager.png` });
    const inSight = (/** @type {import("@playwright/test").Locator} */ el) => el.evaluate((e) => {
      const r = e.getBoundingClientRect();
      return r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
    });
    expect(await inSight(manager), "the manager").toBe(true);
    await manager.locator("[data-action=questionAdd]").scrollIntoViewIfNeeded();
    await expect(manager.locator("[data-action=questionAdd]")).toBeInViewport({ ratio: 1 });
    await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-clue-manager").close());

    await enter(gm, scenes[1]);
    await rail(gm, "stage");
    await drawer(gm, "clues");
    const pane = gm.locator("#sots-extras-dashboard [data-pane=clues]");
    await toPageOf(pane.locator(".sots-needed").first());
    await expect(pane.locator(".sots-needed")).toHaveCount(5);
    await gm.screenshot({ path: `${SHOTS}/scene.png` });
    const last = pane.locator("[data-clue]").last();
    await last.scrollIntoViewIfNeeded();
    await expect(last.locator("button").first()).toBeInViewport();
  });
});

test("what a question points at may go: it says so, and can still be changed", { tag: ["@antagonist.questions.13"] }, async ({ gm, player }) => {
  await onAdventure(gm, player, async ({ journal, scenes }) => {
    const who = await gm.evaluate(async () => String((await /** @type {any} */ (foundry).documents.Actor.create({ name: "Made-up guest", type: "npc" })).uuid));
    const uuid = await makeQuestion(gm, journal, "Who is the made-up guest?", { who: "gm", critical: true, asked: `Scene.${scenes[1]}`, answer: "Made-up guest", about: who, returns: [{ uuid: `Scene.${scenes[1]}`, beat: "" }] });
    await gm.evaluate(async ([actor, scene]) => {
      await /** @type {any} */ (globalThis).fromUuidSync(actor).delete();
      await /** @type {any} */ (game).scenes.get(scene).delete();
    }, [who, scenes[1]]);
    await gm.evaluate((u) => /** @type {any} */ (globalThis).fromUuidSync(u).sheet.render(true), uuid);
    const sheet = gm.locator(".sots-question");
    await expect(sheet.locator("[data-drop=returns]")).toContainText("Not in this world");
    await expect(sheet.locator("textarea[data-answer]")).toHaveValue("Made-up guest");
    // it does not claim to be asked somewhere else
    await expect(sheet.locator("[data-asked-in] option:checked")).toHaveText("Pick where it is asked");
    await sheet.locator("textarea[data-answer]").fill("Made-up nobody");
    await sheet.locator("textarea[data-answer]").press("Tab");
    await expect.poll(async () => (await system(gm, uuid)).answer).toBe("Made-up nobody");
    await rail(gm, "board");
    await expect(gm.locator(".sots-board")).toBeVisible();
  });
});

test("the first adventure asks who and why, and a second import keeps what the GM changed", { tag: ["@antagonist.questions.1", "@antagonist.questions.12", "@antagonist.questions.16"] }, async ({ gm }) => {
  test.skip(!pdf, "SOTS_PDF_LF names the user's own Losing Face PDF");
  test.setTimeout(600_000);
  const all = () => gm.evaluate(() => /** @type {any} */ (game).items.filter((/** @type {any} */ i) => i.type === "sots-extras.question" && i.system.book === "lf").map((/** @type {any} */ i) => ({ key: i.system.key, name: i.name, critical: i.system.critical, options: i.system.options.length, answer: i.system.answer, back: i.system.returns.map((/** @type {any} */ r) => {
    const doc = /** @type {any} */ (globalThis).fromUuidSync(r.uuid);
    return doc?.getFlag("sots-extras", "adventure")?.n ?? doc?.system.key ?? null;
  }) })));
  const one = async (/** @type {string} */ key) => (await all()).find((/** @type {any} */ q) => q.key === key);
  await cleanup(gm);
  try {
    await haveBook(gm);
    const target = await one("question1");
    expect(target).toMatchObject({ critical: true, options: 5, answer: "" });
    expect(target.back).toEqual(expect.arrayContaining([4, 5]));
    expect(target.back).not.toContain(null);
    const before = await all();
    expect(before.filter((/** @type {any} */ q) => q.critical).map((/** @type {any} */ q) => q.key).sort()).toEqual(["question1", "question2"]);
    await gm.evaluate(async () => {
      const { newQuestion } = await import(new URL("/modules/sots-extras/scripts/adventure/question.mjs", location.href).href);
      const g = /** @type {any} */ (game);
      const by = (/** @type {string} */ key) => g.items.find((/** @type {any} */ i) => i.type === "sots-extras.question" && i.system.book === "lf" && i.system.key === key);
      await by("question1").update({ "system.answer": "Made-up answer" });
      await by("question2").update({ "system.critical": false });
      await by("question3").update({ name: "Made-up wording?" });
      const made = await newQuestion(g.journal.find((/** @type {any} */ j) => j.getFlag("sots-extras", "adventure") === "lf"));
      await made.update({ name: "Made-up question?" });
    });
    await importBook(gm);
    const after = await all();
    expect(after).toHaveLength(before.length + 1);
    expect(await one("question1")).toMatchObject({ answer: "Made-up answer", critical: true });
    expect(await one("question2")).toMatchObject({ critical: false });
    expect(await one("question3")).toMatchObject({ name: "Made-up wording?" });
    expect(after.filter((/** @type {any} */ q) => q.name === "Made-up question?")).toHaveLength(1);
  } finally {
    await cleanup(gm);
  }
});
