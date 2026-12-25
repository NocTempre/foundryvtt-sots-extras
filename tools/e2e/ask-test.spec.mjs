/**
 * A reference is a Rollable Table of the world, typed on its own sheet, and a
 * row of the Difficulty one asks the heroes for a test: all of them or some,
 * each for themselves or one for the rest, told the number or only how it
 * compares. Invented rows.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";
import { asParty, clearMade } from "./made.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const SHOTS = "aia-tmp/shots/ask-test";
const SCENE = "sots-extras asking scene";
const NAMES = ["sots-extras asked Ada", "sots-extras asked Bo", "sots-extras asked Cy"];
const ROWS = [{ n: 2, name: "Breezy" }, { n: 4, name: "Fair", example: "A made-up wall in the rain" }, { n: 7, name: "Grim" }];

test("a reference's row asks some or all of the heroes for a test", { tag: "@antagonist.adv-btl.20" }, async ({ gm, player }) => {
  test.setTimeout(240_000);
  fs.mkdirSync(SHOTS, { recursive: true });
  const was = await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"));
  const active = await gm.evaluate(() => /** @type {any} */ (game).scenes.active?.id ?? "");
  const user = await player.evaluate(() => /** @type {any} */ (game).user.id);
  const setRules = (/** @type {unknown} */ to) => gm.evaluate((v) => /** @type {any} */ (game).settings.set("sots-extras", "rules", v), to);
  const table = () => gm.evaluate(() => {
    const doc = /** @type {any} */ (game).tables.find((/** @type {any} */ x) => x.getFlag("sots-extras", "table") === "difficulty");
    return doc && { id: doc.id, formula: doc.formula, results: doc.results.contents.toSorted((/** @type {any} */ a, /** @type {any} */ b) => a.range[0] - b.range[0]).map((/** @type {any} */ r) => [r.range[0], r.name, r.getFlag("sots-extras", "row").n, r.description]) };
  });
  const sheet = (/** @type {Page} */ page) => page.locator("#sots-extras-reference-difficulty");
  const board = gm.locator(".sots-ask-dialog");
  const card = (/** @type {Page} */ page) => page.locator("#sidebar #chat .chat-message:has(.sots-ask-head)").last();
  const face = (/** @type {number} */ i) => board.locator(".sots-who label").filter({ hasText: NAMES[i] });
  /** @type {(() => Promise<void>)|undefined} */
  let back;
  try {
    for (const h of NAMES) await clearMade(gm, "sots-extras no such adventure", h);
    const ids = await gm.evaluate(async ([names, owner]) => {
      const made = [];
      for (const [i, name] of names.entries()) {
        const pc = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "pc", ownership: { default: 0, [owner]: i ? 3 : 0 } });
        for (let n = 0; n < 100 && pc.items.size < 35; n++) {
          await new Promise((r) => {
            setTimeout(r, 100);
          });
        }
        // the last hero has no rank
        await pc.items.getName("Athletics").update({ "system.rating": [5, 8, 0][i], "system.pool": [5, 8, 0][i], "system.max": 15 });
        made.push(pc.id);
      }
      return made;
    }, /** @type {const} */ ([NAMES, user]));
    back = await asParty(gm, ids);
    // a plain scene, so that no imported adventure shows through a window's bar
    await gm.evaluate(async (name) => {
      const made = await /** @type {any} */ (foundry).documents.Scene.create({ name, width: 1000, height: 800, tokenVision: false });
      await made.activate();
    }, SCENE);
    for (const page of [gm, player]) {
      await expect.poll(() => page.evaluate((name) => {
        const c = /** @type {any} */ (globalThis).canvas;
        return Boolean(c.ready && !c.loading && c.scene?.name === name);
      }, SCENE), { timeout: 30_000 }).toBe(true);
    }

    // typed by hand on the table's own sheet, opened from Foundry's sidebar, it is what an import of the same rows writes
    await setRules({ tables: { difficulty: ROWS } });
    const imported = await table();
    await setRules({ tables: { difficulty: [ROWS[2]] } });
    await gm.evaluate(async () => {
      const { sidebar, tables } = /** @type {any} */ (globalThis).ui;
      sidebar.expand();
      sidebar.changeTab("tables", "primary");
      await tables.render();
    });
    const { id } = /** @type {any} */ (await table());
    const entry = gm.locator(`#sidebar #tables [data-entry-id="${id}"]`);
    if (!(await entry.isVisible())) await gm.locator("#sidebar #tables .folder", { hasText: "Quick references" }).locator("header").first().click();
    await entry.locator(".entry-name").click();
    await expect(sheet(gm)).toBeVisible();
    await sheet(gm).locator("[data-action=editTable]").click();
    const cell = (/** @type {number} */ r, /** @type {string} */ key) => sheet(gm).locator(`[name="tables.difficulty.${r}.${key}"]`);
    for (const [r, row] of [ROWS[0], ROWS[1]].entries()) {
      await sheet(gm).locator("[data-action=addRow]").click();
      await cell(r + 1, "n").fill(String(row.n));
      await cell(r + 1, "name").fill(row.name);
      if (row.example) await cell(r + 1, "example").fill(row.example);
      await cell(r + 1, "name").press("Tab");
      await expect.poll(async () => /** @type {any} */ (await table()).results[r + 1]).toEqual([r + 2, row.name, row.n, row.example ?? ""]);
    }
    await sheet(gm).screenshot({ path: `${SHOTS}/edit.png` });
    // a field left before the grid shows the one before it saved: each is kept, whatever the others say on the grid
    const typeAll = (/** @type {string[]} */ names) => gm.evaluate((all) => {
      for (const [r, name] of all.entries()) {
        const field = /** @type {HTMLInputElement} */ (document.querySelector(`#sots-extras-reference-difficulty [name="tables.difficulty.${r}.name"]`));
        const drawn = field.value;
        field.value = name;
        field.dispatchEvent(new Event("change", { bubbles: true }));
        field.value = drawn;
      }
    }, names);
    const named = async () => /** @type {any} */ (await table()).results.map((/** @type {any[]} */ r) => r[1]);
    const names = await named();
    await typeAll(["One", "Two", "Three"]);
    await expect.poll(named).toEqual(["One", "Two", "Three"]);
    await typeAll(names);
    await expect.poll(named).toEqual(names);
    // the row typed first is dragged to the end, one at a time
    const grip = (/** @type {number} */ r) => sheet(gm).locator(`[data-table-row="${r}"] .sots-table-grip`);
    await grip(0).dragTo(grip(2));
    await expect.poll(async () => /** @type {any} */ (await table()).results).toEqual(imported?.results);
    expect((await table())?.formula).toBe(imported?.formula);
    await sheet(gm).locator("[data-action=addRow]").click();
    await expect(sheet(gm).locator("tbody tr")).toHaveCount(4);
    await sheet(gm).locator("[data-action=removeRow][data-row='3']").click();
    await expect(sheet(gm).locator("tbody tr")).toHaveCount(3);
    await sheet(gm).locator("[data-action=editTable]").click();
    await expect(sheet(gm).locator("tbody tr")).toHaveText([/2\s*Breezy/u, /4\s*Fair\s*A made-up wall in the rain/u, /7\s*Grim/u]);
    await sheet(gm).screenshot({ path: `${SHOTS}/reference.png` });

    // a player reads it, with nothing to press
    await player.evaluate(async (t) => {
      await /** @type {any} */ (game).tables.get(t).sheet.render({ force: true });
    }, id);
    await expect(sheet(player).locator("tbody tr")).toHaveCount(3);
    await expect(sheet(player).locator("[data-action=askTest], [data-action=editTable]")).toHaveCount(0);
    await player.evaluate((t) => /** @type {any} */ (game).tables.get(t).sheet.close(), id);

    // a row opens the board at its Difficulty: whoever has a rank is picked, and one is left out by hand
    for (const page of [gm, player]) {
      await page.evaluate(() => {
        const { sidebar } = /** @type {any} */ (globalThis).ui;
        sidebar.changeTab("chat", "primary");
        sidebar.expand();
      });
    }
    await sheet(gm).locator("tbody tr").nth(2).click();
    await expect(board.locator("[name=difficulty]")).toHaveValue("7");
    await expect(board.locator("[name=ability]")).toHaveValue("athletics");
    await expect(face(0).locator("input")).toBeChecked();
    await expect(face(1).locator("input")).toBeChecked();
    await expect(face(2).locator("input")).not.toBeChecked();
    await board.locator("[data-who-all]").click();
    await expect(face(2).locator("input")).toBeChecked();
    // the row's hint fades as the board opens
    await expect.poll(() => gm.locator("#tooltip").evaluate((el) => !el.checkVisibility() || getComputedStyle(el).opacity === "0")).toBe(true);
    await board.screenshot({ path: `${SHOTS}/board.png` });
    await face(0).click();
    await board.locator("button[data-action=ok]").click();
    await expect(board).toHaveCount(0);
    await expect(card(gm).locator("li")).toHaveCount(2);
    // the players read words alone; the GM both
    await expect(card(gm).locator(".sots-ask-says")).toContainText("7");
    await expect(card(player).locator(".sots-ask-says")).not.toContainText("7");
    await expect(card(player).locator(".sots-ask-says")).toContainText("Difficulty:");
    await card(gm).screenshot({ path: `${SHOTS}/card-gm.png` });
    await card(player).screenshot({ path: `${SHOTS}/card-player.png` });

    // a click rolls at once; a right-click opens the player's own board, which does not tell the number, and the card says how it went
    await card(player).locator("[data-sots-asked]").first().click({ button: "right" });
    const mine = player.locator(".sots-roll-dialog");
    await expect(mine).toHaveCount(1);
    await expect(mine.locator("[name=difficulty]:visible")).toHaveCount(0);
    expect(await mine.innerHTML()).not.toMatch(/value="7"/u);
    await mine.screenshot({ path: `${SHOTS}/player-board.png` });
    await mine.locator("[name=spend]").evaluate((el) => {
      const input = /** @type {HTMLInputElement} */ (el);
      input.value = "8";
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await mine.locator("button[data-action=ok]").click();
    for (const page of [gm, player]) await expect(card(page).locator("li").first()).toContainText("Passed");
    const rolled = player.locator("#sidebar #chat .chat-message").last();
    await expect(rolled).not.toContainText(/Difficulty:? *7|vs\.? *7/iu);
    await player.locator("#sidebar #chat").screenshot({ path: `${SHOTS}/chat-player.png` });
    await gm.locator("#sidebar #chat").screenshot({ path: `${SHOTS}/chat-gm.png` });

    // told the number, the card has it for all
    await sheet(gm).locator("tbody tr").nth(1).locator(".sots-reference-ask").click();
    await board.locator("[data-switch=number]").click();
    await board.locator("button[data-action=ok]").click();
    await expect(board).toHaveCount(0);
    await expect(card(player).locator(".sots-ask-says")).toContainText("4");

    // two Difficulties, one roll: the card that asks and the roll both say which it met
    await sheet(gm).locator("tbody tr").nth(1).locator(".sots-reference-ask").click();
    await board.locator("[name=difficulty]").fill("0");
    await expect(board.locator("[name=gives]")).toBeHidden();
    await board.locator("[data-ask-more]").click();
    await board.locator("[name=gives]").fill("Made-up lock opens");
    await board.locator("[name=also]").fill("40");
    await board.locator("[name=alsoSays]").fill("Made-up needle misses");
    await expect(board.locator("[data-switch=one]")).toBeHidden();
    // one under the other, their words whole
    const [first, second] = await Promise.all(["gives", "alsoSays"].map((n) => board.locator(`[name=${n}]`).evaluate((/** @type {HTMLInputElement} */ el) => ({ x: Math.round(el.getBoundingClientRect().x), over: el.scrollWidth - el.clientWidth }))));
    expect([second.x - first.x, first.over, second.over]).toEqual([0, 0, 0]);
    await board.screenshot({ path: `${SHOTS}/two.png` });
    await board.locator("[data-switch=number]").click();
    await board.locator("button[data-action=ok]").click();
    await expect(board).toHaveCount(0);
    await expect(card(player).locator(".sots-ask-steps li")).toHaveText([/0\s*Made-up lock opens/u, /40\s*Made-up needle misses/u]);
    await card(player).locator("[data-sots-asked]").first().click();
    for (const page of [gm, player]) {
      await expect(page.locator("#sidebar #chat .sots-ask-card ul li", { hasText: "Met 1 of 2" })).toHaveCount(1);
      const steps = page.locator("#sidebar #chat .chat-message").last().locator(".sots-ask-steps li");
      await expect(steps.nth(0)).toHaveAttribute("data-passed", "true");
      await expect(steps.nth(1)).toHaveAttribute("data-passed", "false");
    }
    await player.locator("#sidebar #chat").screenshot({ path: `${SHOTS}/two-player.png` });

    // one leads for the rest: the hero with the most points left is picked, and the call for help goes out
    await gm.evaluate(async (hero) => {
      const pc = /** @type {any} */ (game).actors.get(hero);
      await pc.items.getName("Athletics").update({ "system.pool": 8 });
    }, ids[1]);
    await setRules({ ...(await gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules"))), piggyback: 2, helpLost: 1 });
    await sheet(gm).locator("tbody tr").first().click();
    await board.locator("[data-switch=one]").click();
    await expect(board.locator("input[name=who]:checked")).toHaveCount(1);
    await expect(face(1).locator("input")).toBeChecked();
    await board.locator("button[data-action=ok]").click();
    await expect(board).toHaveCount(0);
    await expect(gm.locator("#sidebar #chat .chat-message").last()).toContainText(`${NAMES[1]} leads a test of Athletics`);
    await expect(player.locator("#sidebar #chat .chat-message").last()).not.toContainText("Difficulty 2");
  } finally {
    for (const page of [gm, player]) {
      await page.evaluate(async () => {
        const F = /** @type {any} */ (foundry);
        for (const app of [...F.applications.instances.values()]) if (app instanceof F.applications.api.DialogV2 || app.element?.matches(".sots-table-sheet")) await app.close();
      });
    }
    await back?.();
    await gm.evaluate(async ([name, before]) => {
      const { scenes } = /** @type {any} */ (game);
      await scenes.get(before)?.activate();
      for (const s of scenes.filter((/** @type {any} */ x) => x.name === name)) await s.delete();
    }, /** @type {const} */ ([SCENE, active]));
    for (const h of NAMES) await clearMade(gm, "sots-extras no such adventure", h);
    await setRules(was);
  }
});
