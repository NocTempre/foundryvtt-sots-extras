/**
 * One click for every roll: a click rolls with the values as they stand and
 * spends what the ability's own number says; a right click, the menu key or a
 * long press opens the window; an attack with nobody targeted opens it too.
 * A double click rolls once. Invented names and numbers.
 */
import fs from "node:fs";
import { expect, test, toTab } from "./fixtures.mjs";
import { aimAt, stageFight, strikeFight } from "./fight-stage.mjs";
import { undoLine } from "./undo-line.mjs";

const SHOTS = "aia-tmp/shots/one-click-live";

test("a click rolls, and a right click opens the window", { tag: ["@core.2.11", "@lf.3.6"] }, async ({ gm, player }) => {
  fs.mkdirSync(SHOTS, { recursive: true });
  const ids = await stageFight(gm, player, "sots-extras one click check", [
    { key: "hero", name: "Hero", type: "pc", own: true, abilities: { Warfare: 6, Athletics: 5, Charm: 2 } },
    { key: "brute", name: "brute", type: "npc", system: { stats: { hitThreshold: 3, armor: 0 }, resources: { health: { min: -12, value: 30, max: 30 } } }, items: [] },
  ]);
  const posted = () => player.evaluate(() => /** @type {any} */ (game).messages.size);
  const pool = (/** @type {string} */ name) => player.evaluate(([id, n]) => /** @type {any} */ (game).actors.get(id).items.getName(n).system.pool, /** @type {const} */ ([ids.actors.hero, name]));
  try {
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).sheet.render({ force: true, position: { left: 10, top: 10, width: 900, height: 900 } }), ids.actors.hero);
    const sheet = player.locator(".sots-hero:not(.sots-foe)");
    const row = (/** @type {string} */ name) => sheet.locator(".sots-grow-row", { hasText: name });
    await toTab(sheet, "general");
    const window = player.locator(".sots-roll-dialog");
    const close = async () => {
      await window.locator("[data-action=close]").first().click();
      await expect(window).toHaveCount(0);
    };
    const plan = row("Athletics").locator("[data-plan]");

    // a plain click spends nothing and asks nothing
    let was = await posted();
    await row("Athletics").locator(".sots-name").click();
    await expect.poll(posted).toBe(was + 1);
    await expect(window).toHaveCount(0);
    expect(await pool("Athletics")).toBe(5);

    // the points set beside it are spent by one roll, and then set back
    await plan.fill("2");
    await plan.press("Tab");
    await expect.poll(() => player.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Athletics").getFlag("sots-extras", "spend"), ids.actors.hero)).toBe(2);
    await player.screenshot({ path: `${SHOTS}/spend.png` });
    was = await posted();
    await row("Athletics").locator(".sots-name").click();
    await expect.poll(posted).toBe(was + 1);
    await expect.poll(() => pool("Athletics")).toBe(3);
    await expect(plan).toHaveValue("0");
    // its card says so, linked to the ability the player owns
    const mine = player.locator("#sidebar .chat-message .sots-card-how").last();
    await mine.locator("summary").click();
    await expect(mine.locator("li a.content-link")).toHaveText(["+2 on the die: points of Athletics"]);

    // the stack: + puts a point on and its dot empties, − takes it back, a click on the pile rolls with it
    const stack = row("Warfare").locator(".sots-stack");
    const flag = () => player.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Warfare").getFlag("sots-extras", "spend") ?? 0, ids.actors.hero);
    for (const n of [1, 2, 3]) {
      await stack.locator("[data-stack='1']").click();
      await expect.poll(flag).toBe(n);
    }
    await stack.locator("[data-stack='-1']").click();
    await expect.poll(flag).toBe(2);
    await expect(row("Warfare").locator(".sots-pip.staged")).toHaveCount(2);
    await expect(stack.locator(".sots-pile i").last()).toHaveText("2");
    await sheet.screenshot({ path: `${SHOTS}/stack-sheet.png` });
    // the sheet out of the way of what is under it
    const fold = (/** @type {string} */ how) => player.evaluate(([id, f]) => /** @type {any} */ (game).actors.get(id).sheet[f](), /** @type {const} */ ([ids.actors.hero, how]));
    const size = () => sheet.evaluate((el) => ({ width: /** @type {HTMLElement} */ (el).offsetWidth, height: /** @type {HTMLElement} */ (el).offsetHeight }));
    const full = await size();
    await fold("minimize");
    const card = player.locator(".sots-carousel .is-card");
    await expect(card.locator(".sots-pile i")).toHaveCount(2);
    // and it is drawn in the ability's own colour
    const paint = (/** @type {import("@playwright/test").Locator} */ at) => at.locator(".sots-pile").evaluate((el) => getComputedStyle(el).getPropertyValue("--sots-extras-token").trim());
    expect(await paint(card)).toBe(await paint(row("Warfare")));
    // nothing on the card runs past its edge
    expect(await card.evaluate((el) => {
      const edge = el.getBoundingClientRect().right;
      return [...el.querySelectorAll(".sots-carousel-sheet *")].filter((x) => x.getBoundingClientRect().right > edge + 1).map((x) => x.className);
    })).toEqual([]);
    await card.screenshot({ path: `${SHOTS}/stack-card.png` });
    const beside = player.locator(".sots-hero-mini .sots-mini-row", { hasText: "Warfare" }).first();
    await expect(beside.locator(".sots-pile i")).toHaveCount(2);
    await player.locator(".sots-hero-mini").first().screenshot({ path: `${SHOTS}/stack-small.png` });
    await fold("maximize");
    // opened again it is as large as it was, so nothing under it shows through
    await expect.poll(size, { message: `the sheet opened again: ${await sheet.evaluate((el) => `${el.getAttribute("class")} | ${el.getAttribute("style")}`)}` }).toEqual(full);
    was = await posted();
    await aimAt(player, ids.tokens.brute);
    await stack.locator(".sots-pile").click();
    await expect.poll(posted).toBe(was + 1);
    await expect(window).toHaveCount(0);
    await expect.poll(() => pool("Warfare")).toBe(4);
    await expect.poll(flag).toBe(0);
    await aimAt(player, "");

    // a double click is one roll
    was = await posted();
    await row("Athletics").locator(".sots-name").dblclick();
    await expect.poll(posted).toBe(was + 1);
    await player.waitForTimeout(1000);
    expect(await posted()).toBe(was + 1);

    // the right click opens the window, filled in with the number beside the ability, with what else can be done at its foot
    await plan.fill("1");
    await plan.press("Tab");
    await row("Athletics").locator(".sots-name").click({ button: "right" });
    await expect(window.locator("[name=spend]")).toHaveValue("1");
    await expect(player.locator("#context-menu")).toHaveCount(0);
    await expect(window.locator("[data-menu=sotsDoes]")).toBeVisible();
    await player.screenshot({ path: `${SHOTS}/window-foot.png` });
    await player.keyboard.press("Escape");
    // Escape may close the menu alone or the window with it, which takes a moment to go
    await expect(async () => {
      if (await window.count()) await window.locator("[data-action=close]").first().click({ timeout: 500 });
      expect(await window.count()).toBe(0);
    }).toPass();

    // so does the keyboard, on the button in focus
    await row("Athletics").locator(".sots-name").focus();
    await player.keyboard.press("Shift+F10");
    await expect(window).toHaveCount(1);
    await close();

    // and a finger held on it
    was = await posted();
    const at = await row("Athletics").locator(".sots-name").boundingBox();
    if (!at) throw new Error("the name is not on the page");
    const cdp = await player.context().newCDPSession(player);
    const point = { x: at.x + at.width / 2, y: at.y + at.height / 2 };
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [point] });
    await player.waitForTimeout(900);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await cdp.detach();
    await expect(window).toHaveCount(1);
    await close();
    expect(await posted()).toBe(was);

    // one point of an Investigative ability goes at a click, and the GM takes it back from its card
    was = await posted();
    await toTab(sheet, "abilities");
    await sheet.locator(".sots-row", { hasText: "Charm" }).locator(".sots-name").click();
    await expect.poll(() => pool("Charm")).toBe(1);
    await expect.poll(posted).toBe(was + 1);
    // by its own id: the last card is another one while a newer one comes and goes
    const spentId = await player.evaluate(() => /** @type {any} */ (game).messages.contents.at(-1).id);
    const spent = player.locator(`#sidebar .chat-message[data-message-id="${spentId}"]`);
    await spent.scrollIntoViewIfNeeded();
    // the card says of what, and has a line for what it does
    await expect(spent).toContainText("spends 1 point of Charm.");
    await expect(spent).not.toContainText("Point spend");
    await spent.screenshot({ path: `${SHOTS}/spent.png` });
    await spent.locator("input[type=text]").fill("The gate opens for us");
    await spent.locator("input[type=text]").press("Enter");
    await expect(gm.locator("#sidebar .chat-message").last().locator(".sots-told")).toContainText("The gate opens for us");
    // so does one the system posts by itself
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id).items.getName("Charm").system.spendAbility(0), ids.actors.hero);
    await expect.poll(posted).toBe(was + 2);
    await expect(player.locator("#sidebar .chat-message").last()).toContainText("spends 0 points of Charm.");
    await gm.evaluate(() => /** @type {any} */ (game).messages.contents.at(-1).delete());
    await expect.poll(posted).toBe(was + 1);
    await undoLine(gm, spent);
    await expect.poll(() => pool("Charm")).toBe(2);

    // an attack with nobody targeted has no Threshold to meet: the click opens the window and says so
    await toTab(sheet, "general");
    await row("Warfare").locator(".sots-name").click();
    await expect(window.locator(".sots-roll-missing")).toBeVisible();
    await player.screenshot({ path: `${SHOTS}/no-target.png` });
    await close();
    await aimAt(player, ids.tokens.brute);
    was = await posted();
    await row("Warfare").locator(".sots-name").click();
    await expect.poll(posted).toBeGreaterThan(was);
    await expect(window).toHaveCount(0);
    // the card says how it was made, each value on a row of its own that opens what holds it
    const how = player.locator("#sidebar .chat-message .sots-card-how").last();
    await expect(how.locator("summary")).toHaveText(/^Difficulty 3/u);
    await how.locator("summary").click();
    await expect(how.locator("li").first()).toHaveText(/^3: Health Threshold of /u);
    // the foe's sheet is not the player's to open
    await expect(how.locator("li").first().locator("a")).toHaveCount(0);
    await player.screenshot({ path: `${SHOTS}/attack.png` });

    // a Difficulty the GM keeps hidden is not given away by its working
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("investigator", "hideTestDifficulty", true));
    was = await posted();
    await gm.evaluate(async (id) => {
      const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href);
      await rollTest(/** @type {any} */ (game).actors.get(id).items.getName("Athletics"), { board: false });
    }, ids.actors.hero);
    await expect.poll(posted).toBe(was + 1);
    await expect(gm.locator("#sidebar .chat-message").last().locator(".sots-card-how")).toHaveCount(1);
    await expect(player.locator("#sidebar .chat-message").last().locator(".sots-card-how")).toHaveCount(0);
  } finally {
    await gm.evaluate(() => /** @type {any} */ (game).settings.set("investigator", "hideTestDifficulty", false));
    await player.evaluate(async () => {
      const F = /** @type {any} */ (foundry);
      for (const app of [...F.applications.instances.values()]) if (app instanceof F.applications.api.DocumentSheetV2 || app instanceof F.applications.api.DialogV2) await app.close();
    });
    await strikeFight(gm, player, ids);
  }
});
