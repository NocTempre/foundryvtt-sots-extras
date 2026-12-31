/**
 * Open questions, on a small adventure made up here, from both seats: one is
 * written by hand with every field an import fills, a critical blank is told
 * where it is asked for and where it is needed, a secret one is in no window
 * of the players' and takes no answer from them, and a world from before
 * questions were items keeps what its table answered. Everything the spec
 * made is deleted after.
 */
import fs from "node:fs";
import { expect, penOn, test, toPageOf } from "./fixtures.mjs";
import { drawer, rail } from "./lf.mjs";
import { clearMade, makeAdventure, makeQuestion } from "./made.mjs";

/** @typedef {import("@playwright/test").Page} Page */
const NAME = "sots-extras questions adventure";
const SHOTS = "aia-tmp/shots/questions";
const SCENES = [
  { n: 0, title: "Made-up opening", clues: [] },
  { n: 1, title: "Made-up quay", clues: [{ key: "rope", text: "Made-up rope.", abilities: ["charm"] }] },
  { n: 2, title: "Made-up attic", clues: [{ key: "chest", text: "Made-up chest.", abilities: ["charm"] }] },
];

/** Runs a test on the made-up adventure, its title scene in play, and cleans up. */
async function onAdventure(/** @type {Page} */ gm, /** @type {(made: {journal: string, scenes: string[]}) => Promise<void>} */ work) {
  fs.mkdirSync(SHOTS, { recursive: true });
  const was = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return { set: ["stage", "board", "dashboard"].map((key) => [key, g.settings.get("sots-extras", key)]), active: g.scenes.active?.id };
  });
  await clearMade(gm, NAME);
  try {
    const made = await makeAdventure(gm, NAME, SCENES);
    await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).update({ "flags.sots-extras.adventure.start": [] }), made.scenes[0]);
    await enter(gm, made.scenes[0]);
    await work(made);
  } finally {
    await gm.evaluate(async (w) => {
      const g = /** @type {any} */ (game);
      for (const [key, value] of w.set) await g.settings.set("sots-extras", key, value);
      await (w.active ? g.scenes.get(w.active)?.activate() : g.scenes.viewed?.unview());
    }, was);
    await clearMade(gm, NAME);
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

const held = (/** @type {Page} */ gm, /** @type {string} */ name) => gm.evaluate((n) => /** @type {any} */ (game).items.getName(n)?.system.toObject(), name);

/** Lets something of the world go over a list, as a drag from the sidebar does. */
async function dropOn(/** @type {import("@playwright/test").Locator} */ list, /** @type {{type: string, uuid: string}} */ what) {
  const dataTransfer = await list.page().evaluateHandle((data) => {
    const dt = new DataTransfer();
    dt.setData("text/plain", JSON.stringify(data));
    return dt;
  }, what);
  await list.dispatchEvent("drop", { dataTransfer });
}

test("an open question is written by hand, answered, and asked for where it is needed", async ({ gm, player, steps }) => {
  await onAdventure(gm, async ({ scenes }) => {
    await gm.evaluate(async () => (await import(new URL("/modules/sots-extras/scripts/dashboard/clue-manager.mjs", location.href).href)).openClueManager(null));
    const manager = gm.locator("#sots-extras-clue-manager");
    await manager.locator("[data-view=questions]").click();
    await expect(manager).toContainText("No open questions yet.");
    await manager.locator("[data-action=questionAdd]").click();
    const sheet = gm.locator(".sots-question");
    await penOn(sheet);
    await sheet.locator(".sots-bar-name").fill("Who hid the made-up rope?");
    await sheet.locator(".sots-bar-name").press("Tab");
    for (const [i, name] of ["The made-up mate", "The made-up cook"].entries()) {
      await sheet.locator("[data-action=addOption]").click();
      const row = sheet.locator("[data-drop=options] [data-row-field]").nth(i);
      await row.fill(name);
      await row.press("Tab");
    }
    await sheet.locator("[data-asked-in]").selectOption({ label: "Made-up quay" });
    await sheet.locator("[name='system.who'][value=heroes]").check();
    await dropOn(sheet.locator("[data-drop=returns]"), { type: "Scene", uuid: `Scene.${scenes[2]}` });
    await sheet.locator("[data-row-field='returns.beat']").selectOption({ label: "Made-up attic" });
    const chest = await gm.evaluate((name) => String(/** @type {any} */ (game).items.getName(`${name} chest`).uuid), NAME);
    await dropOn(sheet.locator("[data-drop=returns]"), { type: "Item", uuid: chest });
    await sheet.locator("[name='system.critical']").check();
    await sheet.locator("[name='system.ref']").fill("p. 1");
    await sheet.locator("[name='system.ref']").press("Tab");
    const name = "Who hid the made-up rope?";
    // every field an import fills, but for the key it knows its own row by
    await expect.poll(() => held(gm, name)).toMatchObject({
      asked: `Scene.${scenes[1]}`, who: "heroes", critical: true, seen: null, answer: "", about: "", ref: "p. 1",
      options: [{ name: "The made-up mate", uuid: "" }, { name: "The made-up cook", uuid: "" }],
      returns: [{ uuid: `Scene.${scenes[2]}`, beat: "beat2" }, { uuid: chest, beat: "" }],
    });
    await sheet.screenshot({ path: `${SHOTS}/sheet.png` });
    // the GM settles it: due at once, which what the heroes will do is not
    await sheet.locator("[name='system.who'][value=gm]").check();
    await gm.evaluate((n) => /** @type {any} */ (game).items.getName(n).sheet.close(), name);
    await expect(manager).toContainText("1 critical question still blank");
    await expect(manager.locator("tr.has-gaps")).toContainText("Needed in Made-up attic");
    await manager.screenshot({ path: `${SHOTS}/manager.png` });
    await gm.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-clue-manager").close());

    steps.step("the title scene counts it for the GM alone", async () => {
      await expect(gm.locator("#sots-extras-dashboard .sots-screen-opening")).toContainText("1 critical question still blank");
      await expect(player.locator("#sots-extras-dashboard .sots-screen-opening")).toBeVisible();
      await expect(player.locator("#sots-extras-dashboard")).not.toContainText("critical");
      await gm.screenshot({ path: `${SHOTS}/title.png` });
    });

    steps.step("the scene that needs it asks for it, and takes the answer there", async () => {
      await enter(gm, scenes[2]);
      await drawer(gm, "clues");
      const needed = gm.locator("#sots-extras-dashboard .sots-needed");
      await toPageOf(needed);
      await expect(needed).toHaveClass(/is-owed/u);
      await expect(needed).toContainText("This scene needs an answer.");
      await gm.screenshot({ path: `${SHOTS}/needed.png` });
      await needed.locator("select[data-answer]").selectOption({ label: "The made-up cook" });
      await expect.poll(async () => (await held(gm, name)).answer).toBe("The made-up cook");
      await expect(needed).toHaveClass(/is-known/u);
      await expect(needed).toContainText("The made-up cook");
      await expect(gm.locator("#sots-extras-dashboard .sots-clue-told")).toContainText("The made-up cook");
      await gm.screenshot({ path: `${SHOTS}/known.png` });
      await expect(player.locator("#sots-extras-dashboard")).not.toContainText("made-up rope");
    });
    await steps.play();
  });
});

test("a secret question is in no player's window and takes no player's answer; one shown is read", { tag: ["@should-fail"] }, async ({ gm, player }) => {
  await onAdventure(gm, async ({ journal }) => {
    const secret = await makeQuestion(gm, journal, "SECRET made-up traitor?", { who: "gm", critical: true });
    const open = await makeQuestion(gm, journal, "What made-up season is it?", { who: "table" });
    const theirs = player.locator("#sots-extras-dashboard");
    const field = theirs.locator(".sots-screen-opening textarea[data-answer]");
    await expect(field).toHaveCount(1);
    await expect(theirs).not.toContainText("SECRET");
    // a hand-typed request for the secret one is heard and changes nothing; the one after it is the table's
    await player.evaluate(async (uuid) => {
      const { relay } = await import(new URL("/modules/sots-extras/scripts/relay.mjs", location.href).href);
      await relay("question", { uuid, said: { text: "The made-up player" } });
    }, secret);
    await field.fill("Made-up spring");
    await field.press("Tab");
    const answer = (/** @type {string} */ uuid) => gm.evaluate((u) => /** @type {any} */ (globalThis).fromUuidSync(u).system.answer, uuid);
    await expect.poll(() => answer(open)).toBe("Made-up spring");
    expect(await answer(secret)).toBe("");

    // on the board: a card of its own look, hidden until the GM shows it
    for (const page of [gm, player]) await rail(page, "board");
    const card = (/** @type {Page} */ page, /** @type {string} */ uuid) => page.locator(`.sots-board-card.is-question[data-asked="${uuid}"]`);
    await expect(card(gm, secret)).toHaveClass(/is-blank/u);
    await expect(card(player, open)).toBeVisible();
    await expect(card(player, secret)).toHaveCount(0);
    await gm.screenshot({ path: `${SHOTS}/board-gm.png` });
    await player.screenshot({ path: `${SHOTS}/board-player.png` });
    await card(gm, secret).locator("[data-action=boardAsk]").click();
    await expect(card(player, secret)).toBeVisible();
    // seen, but not theirs to answer
    await expect(card(player, secret).locator("[data-answer]")).toHaveCount(0);
  });
});

test("suggestions another GM moves meanwhile keep what is typed, taken away and picked on the right one", async ({ gm, player }) => {
  await onAdventure(gm, async ({ journal }) => {
    const [ada, bo, cy] = ["Made-up Ada", "Made-up Bo", "Made-up Cy"].map((name) => ({ name, uuid: "" }));
    const uuid = await makeQuestion(gm, journal, "Who rang the made-up bell?", { who: "table", options: [ada, bo, cy] });
    const reorder = (/** @type {{name: string, uuid: string}[]} */ options) => gm.evaluate(([u, list]) => /** @type {any} */ (globalThis).fromUuidSync(u).update({ "system.options": list }), /** @type {const} */ ([uuid, options]));
    const names = () => gm.evaluate((u) => /** @type {any} */ (globalThis).fromUuidSync(u).system.options.map((/** @type {any} */ o) => o.name), uuid);
    await gm.evaluate((u) => /** @type {any} */ (globalThis).fromUuidSync(u).sheet.render(true), uuid);
    const sheet = gm.locator(".sots-question");
    await penOn(sheet);
    const rows = sheet.locator("[data-drop=options] [data-row-field]");
    await rows.nth(0).click();
    await gm.keyboard.press("End");
    await gm.keyboard.type(" the bold");
    await reorder([cy, ada, bo]);
    await expect(rows.nth(1)).toHaveValue("Made-up Ada the bold");
    await expect(rows.nth(1)).toBeFocused();
    await gm.keyboard.press("Tab");
    await expect.poll(names).toEqual(["Made-up Cy", "Made-up Ada the bold", "Made-up Bo"]);
    await sheet.locator("[data-drop=options] [data-does='1'] [data-action=removeRow]").click();
    await expect.poll(names).toEqual(["Made-up Cy", "Made-up Bo"]);

    // sent by a window that showed another order: a pick is the one it named, and one no longer offered is no answer
    const pick = (/** @type {{name: string, uuid: string}} */ one) => player.evaluate(async ([u, said]) => {
      const { relay } = await import(new URL("/modules/sots-extras/scripts/relay.mjs", location.href).href);
      await relay("question", { uuid: u, said: { pick: said } });
    }, /** @type {const} */ ([uuid, one]));
    const answer = () => gm.evaluate((u) => /** @type {any} */ (globalThis).fromUuidSync(u).system.answer, uuid);
    await player.locator("#sots-extras-dashboard .sots-screen-opening select[data-answer]").selectOption({ label: "Made-up Bo" });
    await expect.poll(answer).toBe("Made-up Bo");
    await pick(ada);
    await pick(cy);
    await expect.poll(answer).toBe("Made-up Cy");
    // a player who may not edit the question changes none of its rows
    await player.evaluate(async ([u, row]) => {
      const { relay } = await import(new URL("/modules/sots-extras/scripts/relay.mjs", location.href).href);
      await relay("questionRows", { uuid: u, list: "options", what: { does: "remove", at: 0, row } });
      await relay("question", { uuid: u, said: { text: "Made-up nobody" } });
    }, /** @type {const} */ ([uuid, cy]));
    await expect.poll(answer).toBe("Made-up nobody");
    expect(await names()).toEqual(["Made-up Cy", "Made-up Bo"]);
    await gm.evaluate((u) => /** @type {any} */ (globalThis).fromUuidSync(u).sheet.close(), uuid);
  });
});

test("a question of a scene the table has yet to reach is on no player's board, until it is reached or shown", { tag: ["@should-fail"] }, async ({ gm, player }) => {
  await onAdventure(gm, async ({ journal, scenes }) => {
    const quay = await makeQuestion(gm, journal, "Who waits on the made-up quay?", { who: "table", asked: `Scene.${scenes[1]}` });
    const attic = await makeQuestion(gm, journal, "Who hid in the made-up attic?", { who: "table", asked: `Scene.${scenes[2]}` });
    for (const page of [gm, player]) await rail(page, "board");
    const card = (/** @type {Page} */ page, /** @type {string} */ uuid) => page.locator(`.sots-board-card.is-question[data-asked="${uuid}"]`);
    for (const uuid of [quay, attic]) await expect(card(gm, uuid)).toContainText("Only you");
    await expect(player.locator(".sots-board")).toBeVisible();
    for (const uuid of [quay, attic]) await expect(card(player, uuid)).toHaveCount(0);

    await card(gm, attic).locator("[data-action=boardAsk]").click();
    await expect(card(player, attic).locator("[data-answer]")).toHaveCount(1);
    await expect(card(player, quay)).toHaveCount(0);

    await enter(gm, scenes[1]);
    for (const page of [gm, player]) await rail(page, "board");
    await expect(card(player, quay).locator("[data-answer]")).toHaveCount(1);
    await expect(card(gm, quay)).not.toContainText("Only you");
    // back in the title scene, a scene the table has been to keeps its question on the board
    await enter(gm, scenes[0]);
    for (const page of [gm, player]) await rail(page, "board");
    await expect(card(player, quay)).toBeVisible();
  });
});

test("what a table answered before questions were items is carried over once", async ({ gm }) => {
  await onAdventure(gm, async ({ scenes }) => {
    await gm.evaluate(([title, quay]) => Promise.all([[title, "Which made-up year?", "The first"], [quay, "Which made-up tide?", ""]].map(([id, text, answer]) => /** @type {any} */ (game).scenes.get(id).update({ "flags.sots-extras.adventure.start": [{ text, answer }] }))), scenes);
    const now = () => gm.evaluate((ids) => {
      const g = /** @type {any} */ (game);
      return {
        left: ids.map((id) => g.scenes.get(id).getFlag("sots-extras", "adventure").start),
        items: g.items.filter((/** @type {any} */ i) => i.type === "sots-extras.question" && i.name.startsWith("Which made-up")).map((/** @type {any} */ i) => [i.name, i.system.answer, i.system.asked, i.system.who]).sort(),
      };
    }, scenes.slice(0, 2));
    const carried = { left: [[], []], items: [["Which made-up tide?", "", `Scene.${scenes[1]}`, "table"], ["Which made-up year?", "The first", "", "table"]] };
    for (const _time of ["once", "and not again"]) {
      await gm.reload();
      await gm.waitForFunction(() => /** @type {any} */ (globalThis).game?.ready && document.querySelector(".sots-dashboard"));
      await expect.poll(now).toEqual(carried);
    }
  });
});
