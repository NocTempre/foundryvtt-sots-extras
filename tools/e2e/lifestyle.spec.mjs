/**
 * The hero sheet's Lifestyle tab, with made-up levels and values: typed by
 * hand while the sheet is edited, then a life paid for and undone, one an Ally
 * pays, one the GM is asked for, Wealth spent on a thing and on a test, High
 * Repute spent, all of it over with the adventure, and Low Repute as something that finds a
 * clue. Shots at 1366 by 768. All it made is deleted.
 */
import { bring, expect, test } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";
import { undoLine } from "./undo-line.mjs";

const SHOTS = "aia-tmp/shots/lifestyle";
const LEVELS = [{ name: "Bare", cost: 1, repute: -2 }, { name: "Lean", cost: 2, repute: -1 }, { name: "Plain", cost: 3, repute: 0 }, { name: "Fine", cost: 4, repute: 1 }, { name: "Gilded", cost: 9, repute: 2 }];
const RULES = { wealthPoints: 3, allyLifestyle: "Plain", allyGrudge: 1, generalSpendBonus: 3, tables: { lifestyle: LEVELS, fees: [{ name: "A back room", cost: 2 }] } };

test("a hero pays for a life, spends Wealth and Repute, and every number can be typed", { tag: ["@core.99.11", "@core.127.2", "@core.129.2", "@core.130.2", "@core.205.3", "@core.223.1"] }, async ({ gm, player }) => {
  const sizes = [gm, player].map((p) => p.viewportSize());
  const ids = await stageFight(gm, player, "sots-extras lifestyle check", [
    { key: "hero", name: "Lifestyle hero", type: "pc", own: true, abilities: { Athletics: 6, Charm: 3 }, flags: { "sots-extras": { sheet: { allegiances: [{ id: "a", name: "Rope makers", side: "for", rating: 2, pool: 2 }] } } } },
  ]);
  const id = ids.actors.hero;
  const now = () => gm.evaluate((i) => {
    const a = /** @type {any} */ (game).actors.get(i);
    const s = a.getFlag("sots-extras", "sheet");
    return { wealth: Number(s.wealth ?? 0), level: Number(s.lifestyleLevel ?? 0), repute: s.repute, charm: a.items.getName("Charm").system.pool, athletics: a.items.getName("Athletics").system.pool, grudge: s.allegiances.find((/** @type {any} */ x) => x.side === "against")?.unranked ?? 0 };
  }, id);
  const sheet = player.locator(".sots-hero").first();
  const tab = sheet.locator(".sots-life");
  /** The window as it stands, with the last button of the tab in it. */
  const shot = async (/** @type {string} */ name) => {
    const buttons = tab.locator(".sots-life-buttons");
    await ((await buttons.count()) ? buttons : tab.locator(".sots-life-side section").last()).scrollIntoViewIfNeeded();
    await player.mouse.move(5, 5);
    await player.screenshot({ path: `${SHOTS}/${name}.png` });
  };
  /** What the sheet's header turns: the hero typed over, or play. */
  const edit = (/** @type {string} */ what) => player.evaluate(([i, w]) => /** @type {any} */ (game).actors.get(i).sheet.edit(w), /** @type {const} */ ([id, what]));
  const cards = () => gm.evaluate(() => /** @type {any} */ (game).messages.size);
  /** The card a press posts, by its id: it comes after the hero has changed. */
  const cardOf = async (/** @type {() => Promise<void>} */ press) => {
    const had = await cards();
    await press();
    await expect.poll(cards).toBe(had + 1);
    return gm.evaluate(() => String(/** @type {any} */ (game).messages.contents.at(-1).id));
  };
  const undo = (/** @type {string} */ card) => gm.locator(`#sidebar [data-message-id="${card}"]`).getByRole("button", { name: "Undo" }).click();
  try {
    for (const p of [gm, player]) await p.setViewportSize({ width: 1366, height: 768 });
    await player.locator('#sidebar-tabs [data-tab="chat"]').click();
    // before anything is imported or typed: no levels, no Wealth
    await player.evaluate(async (i) => {
      await /** @type {any} */ (game).actors.get(i).sheet.render({ force: true, position: { left: 60, top: 10, width: 900, height: 740 } });
    }, id);
    await sheet.locator(".sots-tabs [data-tab=lifestyle]").click();
    await expect(tab).toBeVisible();
    await expect(tab.locator(".sots-life-level")).toHaveCount(0);
    await shot("1-empty");

    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), RULES);
    await expect(tab.locator(".sots-life-level")).toHaveCount(5);

    // typed by hand
    await edit("character");
    const field = (/** @type {string} */ name) => tab.locator(`[name='flags.sots-extras.sheet.${name}']`);
    for (const [name, n] of /** @type {[string, string][]} */ ([["wealth", "6"], ["lifestyleFree", "1"]])) {
      await field(name).fill(n);
      await field(name).press("Tab");
      await expect(field(name)).toHaveValue(n);
    }
    await field("lifestyleLevel").selectOption("2");
    await expect.poll(async () => (await now()).repute).toMatchObject({ kind: "low", most: 1, now: 1 });
    await shot("2-typed");
    // a sheet that only ever had its level: another of the same kind still brings a whole Repute, and what is typed over keeps the rest
    await gm.evaluate((i) => /** @type {any} */ (game).actors.get(i).update({ "flags.sots-extras.sheet": { lifestyleLevel: 4, repute: new (/** @type {any} */ (foundry)).data.operators.ForcedDeletion() } }), id);
    await expect(field("repute.kind")).toHaveValue("high");
    await field("lifestyleLevel").selectOption("5");
    await expect.poll(async () => (await now()).repute).toEqual({ kind: "high", most: 2, now: 2 });
    await expect(field("repute.now")).toHaveValue("2");
    await field("repute.now").fill("1");
    await field("repute.now").press("Tab");
    await expect.poll(async () => (await now()).repute).toEqual({ kind: "high", most: 2, now: 1 });
    // the walk through making a hero writes the same, and its step put back takes both away
    const walked = (/** @type {string} */ level) => gm.evaluate(async ([i, n]) => {
      const { resetStep, writeField } = await import(new URL("/modules/sots-extras/scripts/sheet/hero-fields.mjs", location.href).href);
      const a = /** @type {any} */ (game).actors.get(i);
      const wealth = a.getFlag("sots-extras", "sheet").wealth;
      await (n ? writeField(a, "lifestyle", n, false) : resetStep(a, "start", "Put back"));
      await a.setFlag("sots-extras", "sheet", { wealth });
    }, /** @type {const} */ ([id, level]));
    await walked("1");
    await expect.poll(now).toMatchObject({ level: 1, repute: { kind: "low", most: 2, now: 2 } });
    await walked("");
    await expect.poll(now).toMatchObject({ level: 0, repute: { kind: "", most: 0, now: 0 } });
    await field("lifestyleLevel").selectOption("custom");
    await field("lifestyleOwn").fill("Like a hermit");
    await field("lifestyleOwn").press("Tab");
    await edit("");
    await expect(tab).toContainText("Like a hermit");

    // a life picked fills in what pays; free points come first
    await tab.locator(".sots-life-level", { hasText: "Fine" }).click();
    await expect(tab.locator("[data-life=free]")).toHaveValue("1");
    await expect(tab.locator("[data-life=wealth]")).toHaveValue("3");
    await tab.locator("[data-life=lived]").fill("A room above the harbour");
    // its cost is held back from the left, in rings
    const cost = tab.locator(".sots-life-cost");
    await expect(cost.locator(".is-ringed.filled")).toHaveCount(4);
    await expect(cost).toContainText("4 / 4");
    await shot("3-paying");
    const before = await now();
    const byWealth = await cardOf(() => tab.locator("[data-action=lifeLive]").click());
    await expect.poll(now).toMatchObject({ wealth: 3, level: 4, repute: { kind: "high", most: 1, now: 1 } });
    await expect(field("lifestyle")).toHaveValue("A room above the harbour");
    await expect(cost.locator(".sots-pip.is-ringed.spent")).toHaveCount(4);
    await shot("4-lived");
    await undo(byWealth);
    await expect.poll(now).toEqual(before);

    // an ability the table lets pay does so, a point for a point (core p. 223)
    await gm.evaluate((i) => {
      const c = /** @type {any} */ (game).actors.get(i).items.getName("Charm");
      return c.update({ "flags.sots-extras.role": { ...c.getFlag("sots-extras", "role"), lives: true } });
    }, id);
    await tab.locator(".sots-life-level", { hasText: "Fine" }).click();
    await tab.locator(".sots-life-pays", { hasText: "Charm" }).locator("[data-stack='1']").click();
    await expect(tab.locator("[data-life=wealth]")).toHaveValue("2");
    await shot("5-ability");
    const byAbility = await cardOf(() => tab.locator("[data-action=lifeLive]").click());
    await expect.poll(now).toMatchObject({ wealth: 4, level: 4, charm: 2 });
    await undo(byAbility);
    await expect.poll(now).toEqual(before);

    // an Ally pays, for a Grudge, and a free point goes on top
    await tab.locator(".sots-life-level", { hasText: "Fine" }).click();
    await tab.locator("[data-life=ally]").selectOption({ label: "Rope makers" });
    await expect(tab.locator("[data-life=wealth]")).toHaveValue("0");
    await shot("6-ally");
    await tab.locator("[data-action=lifeLive]").click();
    await expect.poll(now).toMatchObject({ wealth: 6, level: 4, grudge: 1 });

    // Wealth buys a thing on the GM's price list, which brings its price
    await tab.locator(".sots-life-side [data-stack='1']").first().click();
    await tab.locator("[data-life=what]").fill("A back room");
    await expect(tab.locator("[data-life=price]")).toHaveValue("2");
    await shot("9-spend");
    await tab.locator("[data-action=lifeSpend]").click();
    await expect.poll(now).toMatchObject({ wealth: 4 });

    // too dear: the GM is asked, and allows it
    await tab.locator(".sots-life-level", { hasText: "Gilded" }).click();
    await expect(tab.locator("[data-action=lifeLive]")).toBeDisabled();
    await expect(cost.locator(".sots-pip.is-ringed:not(.filled)").first()).toBeVisible();
    await shot("11-short");
    await tab.locator("[data-action=lifeAsk]").click();
    await gm.locator('#sidebar-tabs [data-tab="chat"]').click();
    const ask = gm.locator("#sidebar .chat-message", { hasText: "asks to live like this" });
    await expect(ask).toHaveCount(1);
    await gm.screenshot({ path: `${SHOTS}/7-asked.png` });
    await ask.locator("[data-sots-life-yes]").click();
    await expect.poll(now).toMatchObject({ level: 5, repute: { kind: "high", most: 2, now: 2 } });

    // High Repute sways someone
    await tab.locator(".sots-life-side [data-stack='1']").last().click();
    await expect(tab.locator("[data-action=lifeRepute]")).toBeVisible();
    await tab.locator("[data-life=does]").fill("The doorman lets us in.");
    await shot("8-repute");
    await tab.locator("[data-action=lifeRepute]").click();
    await expect.poll(async () => (await now()).repute.now).toBe(1);

    // Wealth on a test; High Repute adds nothing to one (core p. 127)
    await gm.evaluate((i) => /** @type {any} */ (game).actors.get(i).update({ "flags.sots-extras.sheet.wealth": 4 }), id);
    await player.evaluate(async (i) => {
      const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href);
      void rollTest(/** @type {any} */ (game).actors.get(i).items.getName("Athletics"), { board: true });
    }, id);
    const dialog = player.locator(".sots-roll-dialog");
    const money = await bring(dialog, "wealth");
    // two put down, points for one asked: the second is not spent, and the ability keeps its own
    await money.fill("2");
    await expect(dialog.locator("[name=spend]")).toHaveValue("6");
    await dialog.locator("[name=spend]").fill("3");
    await dialog.locator("[name=spend]").press("Tab");
    await expect(money).toHaveValue("1");
    // the ability's own six stay whole: no place of its row is empty
    await expect(dialog.locator(".sots-points .sots-stack-left .sots-coin")).toHaveCount(6);
    await expect(dialog.locator(".sots-points .sots-stack-left .is-gone")).toHaveCount(0);
    // and what Wealth pays is Wealth's colour on the pile
    const colour = (/** @type {string} */ name) => dialog.locator(`.sots-stack:has([name=${name}]) .sots-pile .sots-coin`).last().evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(await colour("spend")).toBe(await colour("wealth"));
    await expect(dialog).not.toContainText("High Repute");
    await shot("10-test");
    await dialog.locator("button[data-action=ok]").click();
    await expect.poll(now).toMatchObject({ wealth: 3, athletics: 6, repute: { now: 1 } });
    // the card says who paid: Wealth, and nothing by the ability
    const rolled = player.locator("#sidebar .chat-message").last().locator(".sots-card-how");
    await expect(rolled).toContainText("1 Wealth, for 3 points");
    await expect(rolled).not.toContainText("points of Athletics");
    // the roll's Undo gives Wealth back as Wealth; the hero then pays it again
    const card = player.locator(`#sidebar .chat-message[data-message-id="${await player.locator("#sidebar .chat-message").last().getAttribute("data-message-id")}"]`);
    await undoLine(gm, card, "Undo the points");
    await expect.poll(now).toMatchObject({ wealth: 4, athletics: 6 });
    await gm.evaluate((i) => /** @type {any} */ (game).actors.get(i).update({ "flags.sots-extras.sheet.wealth": 3 }), id);

    // the same where points are added once the die is seen: four asked of one Wealth, so the ability pays one
    const after = async (/** @type {boolean} */ on) => {
      await gm.evaluate((v) => /** @type {any} */ (game).settings.set("sots-extras", "pointsAfter", v), on);
      await player.waitForFunction((v) => /** @type {any} */ (game).settings.get("sots-extras", "pointsAfter") === v, on);
    };
    await after(true);
    try {
      await player.evaluate(async (i) => {
        const { rollTest } = await import(new URL("/modules/sots-extras/scripts/sheet/test-roll.mjs", location.href).href);
        void rollTest(/** @type {any} */ (game).actors.get(i).items.getName("Athletics"), { board: true });
      }, id);
      await dialog.locator("button[data-action=ok]").click();
      const add = player.locator(".sots-add-dialog");
      await add.locator("[name=wealth]").fill("1");
      await expect(add.locator("[name=n]")).toHaveValue("3");
      await add.locator("[name=n]").fill("4");
      await add.locator("[name=n]").press("Tab");
      await shot("12-after-the-die");
      await add.locator("button[data-action=ok]").click();
      await expect.poll(now).toMatchObject({ wealth: 2, athletics: 5 });
      await expect(player.locator("#sidebar .chat-message").last().locator(".sots-card-how")).toContainText("1 Wealth, for 3 points");
      expect(await player.evaluate(() => /** @type {any} */ (game).messages.contents.at(-1).system.spend)).toBe(4);
      await gm.locator("#sidebar .chat-message").last().getByRole("button", { name: "Undo the points" }).click();
      await expect.poll(now).toMatchObject({ wealth: 3, athletics: 6 });
    } finally {
      await after(false);
    }

    // Low Repute finds what the poor know
    const picks = await gm.evaluate(async () => (await import(new URL("/modules/sots-extras/scripts/adventure/clue.mjs", location.href).href)).clueChoices().map((/** @type {any} */ c) => c.label));
    expect(picks).toContain("Low Repute");

    // the adventure ends, and the life and its Repute with it (core p. 127)
    const lived = await now();
    await gm.evaluate(async (i) => {
      const { openGrants } = await import(new URL("/modules/sots-extras/scripts/rules/grants.mjs", location.href).href);
      void openGrants({ who: [/** @type {any} */ (game).actors.get(i)] });
    }, id);
    const grants = gm.locator(".sots-grants");
    await grants.locator("[name=reason]").selectOption("end");
    await expect(grants.locator('.sots-grant[data-kind="ends"] [data-g=pick]').first()).toHaveValue("lifestyle");
    const ended = await cardOf(() => grants.locator("button[data-action=ok]").click());
    await expect.poll(now).toMatchObject({ level: 0, repute: { kind: "", most: 0, now: 0 } });
    await expect(cost).toHaveCount(0);
    await undo(ended);
    await expect.poll(now).toMatchObject({ level: lived.level, repute: lived.repute });
  } finally {
    await strikeFight(gm, player, ids);
    for (const [i, p] of [gm, player].entries()) if (sizes[i]) await p.setViewportSize(sizes[i]);
  }
});
