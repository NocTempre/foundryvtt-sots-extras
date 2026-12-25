/**
 * What the antagonist found between adventures: what an Undo takes back once
 * some of it is spent, days of rest that add up, a second Lifestyle undone in
 * the wrong order, rows of the grants window lost or doubled by another
 * reason, a hero's journal that was deleted, an Ally's limit, and a window of
 * many rows on a small screen. Made-up values; all it made is deleted.
 */
import { expect, test, toTab } from "./fixtures.mjs";
import { stageFight, strikeFight } from "./fight-stage.mjs";
import { asParty, clearMade, makeAdventure } from "./made.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const rules = (/** @type {Page} */ gm, /** @type {any} */ values) => gm.evaluate((r) => /** @type {any} */ (game).settings.set("sots-extras", "rules", r), values);
const openGrants = async (/** @type {Page} */ gm) => {
  await expect(gm.locator(".sots-grants")).toHaveCount(0);
  await gm.evaluate(async () => {
    const { openGrants: show } = await import(new URL("/modules/sots-extras/scripts/rules/grants.mjs", location.href).href);
    void show();
  });
  await expect(gm.locator(".sots-grants")).toBeVisible();
};
const rowOf = (/** @type {Page} */ gm, /** @type {string} */ kind) => gm.locator(`.sots-grants .sots-grant[data-kind="${kind}"]`);
/** Adds a row of a kind to the window. */
const more = async (/** @type {Page} */ gm, /** @type {string} */ kind) => {
  const rows = gm.locator(".sots-grants .sots-grant");
  const n = await rows.count();
  await gm.locator(".sots-grants [data-grant-more]").click();
  await rows.nth(n).locator("[data-g=kind]").selectOption(kind);
  return rows.nth(n);
};
const pressGive = async (/** @type {Page} */ gm) => {
  const cards = () => gm.evaluate(() => /** @type {any} */ (game).messages.size);
  const had = await cards();
  await gm.locator(".sots-grants button[data-action=ok]").click();
  await expect(gm.locator(".sots-grants")).toHaveCount(0);
  await expect.poll(cards).toBeGreaterThan(had);
};
const card = (/** @type {Page} */ page, /** @type {string} */ text) => page.locator("#sidebar .chat-message", { hasText: text }).last();
const undoOn = (/** @type {Page} */ gm, /** @type {string} */ text) => card(gm, text).getByRole("button", { name: "Undo" });
const setTrack = (/** @type {Page} */ gm, /** @type {string} */ id, /** @type {number} */ n) => gm.evaluate(([a, to]) => /** @type {any} */ (game).actors.get(a).items.getName("Health").update({ "system.pool": to }).then(() => undefined), /** @type {const} */ ([id, n]));

test("a gift partly spent is taken back, and a deleted journal is made anew", { tag: ["@antagonist.between.3", "@antagonist.between.4", "@antagonist.between.18"] }, async ({ gm, player }) => {
  const ids = await stageFight(gm, player, "sots-extras gift spent", [
    { key: "one", name: "Mira", type: "pc", own: true, abilities: { Health: 8 } },
    { key: "two", name: "Oren", type: "pc", own: true, abilities: { Health: 8 } },
  ]);
  const { one, two } = ids.actors;
  let leave = () => Promise.resolve();
  const now = () => gm.evaluate((all) => all.map((id) => {
    const s = /** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "sheet") ?? {};
    return [Number(s.wealth ?? 0), Number(s.advanceEarned ?? 0)];
  }), [one, two]);
  /** The lines of each hero's page of grants, null without a journal. */
  const pages = () => gm.evaluate(async (all) => {
    const out = [];
    for (const id of all) {
      const entry = await /** @type {any} */ (foundry).utils.fromUuid(String(/** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "journal") ?? ""));
      const page = entry?.pages.find((/** @type {any} */ p) => p.getFlag("sots-extras", "granted"));
      const body = document.createElement("div");
      body.innerHTML = page?.text.content ?? "";
      out.push(entry ? body.querySelectorAll("li").length : null);
    }
    return out;
  }, [one, two]);
  try {
    leave = await asParty(gm, [one, two]);
    await rules(gm, { advanceGeneral: 1 });
    // the second hero's journal is made, and thrown away
    await gm.evaluate(async (id) => {
      const { makeJournal } = await import(new URL("/modules/sots-extras/scripts/sheet/hero-journal.mjs", location.href).href);
      await (await makeJournal(/** @type {any} */ (game).actors.get(id))).delete();
    }, two);
    await openGrants(gm);
    await gm.locator(".sots-grants [name=reason]").selectOption("treasure");
    await rowOf(gm, "wealth").locator("[data-g=n]").fill("4");
    await expect(rowOf(gm, "wealth").locator(".sots-grant-says")).toHaveText("For each hero. Wealth in all: 8.");
    await (await more(gm, "advance")).locator("[data-g=n]").fill("3");
    await pressGive(gm);
    await expect.poll(now).toEqual([[4, 3], [4, 3]]);
    await expect(card(gm, "Treasure")).toContainText("Wealth: 4 each. All heroes.");
    await expect.poll(pages).toEqual([1, 1]);

    // the first hero, who never had Wealth before, spends some of it
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).update({ "flags.sots-extras.sheet.wealth": 3 }).then(() => undefined), one);
    await undoOn(gm, "Treasure").click();
    await expect(card(gm, "Treasure")).toContainText("Undone.");
    // what was spent stays spent: nothing of the gift is left to anyone
    const shown = await gm.evaluate(async (id) => {
      const { sheetOf, wealthOf } = await import(new URL("/modules/sots-extras/scripts/sheet/homes.mjs", location.href).href);
      return wealthOf(sheetOf(/** @type {any} */ (game).actors.get(id)).wealth);
    }, one);
    expect(shown).toBe(0);
    await expect.poll(async () => (await now()).map(([, earned]) => earned)).toEqual([0, 0]);
    await expect.poll(async () => (await now())[1][0]).toBe(0);
    await expect.poll(pages).toEqual([0, 0]);
  } finally {
    await leave();
    await strikeFight(gm, player, ids);
  }
});

test("days of rest add up to clear a lasting rise, until the next bad wound", { tag: ["@antagonist.between.14"] }, async ({ gm, player }) => {
  const ids = await stageFight(gm, player, "sots-extras rests in parts", [
    { key: "hero", name: "Mira", type: "pc", own: true, abilities: { Health: 10 } },
  ]);
  const { hero } = ids.actors;
  let leave = () => Promise.resolve();
  const now = () => gm.evaluate((id) => {
    const a = /** @type {any} */ (game).actors.get(id);
    return [a.items.getName("Health").system.pool, Number(a.getFlag("sots-extras", "lasting")?.health ?? 0)];
  }, hero);
  const rest = async (/** @type {number} */ days) => {
    await openGrants(gm);
    await gm.locator(".sots-grants [name=reason]").selectOption("rest");
    await rowOf(gm, "days").locator("[data-g=n]").fill(String(days));
    await pressGive(gm);
  };
  try {
    leave = await asParty(gm, [hero]);
    await rules(gm, { restHeals: 1, restClears: 5, healthLasting: 1, tables: { healthBands: [{ name: "Hale" }, { name: "Scuffed", edge: 1, penalty: 1 }, { name: "Battered", edge: 6, penalty: 2 }, { name: "Felled", edge: 11 }] } });
    await setTrack(gm, hero, -7);
    await expect.poll(now).toEqual([-7, 1]);
    await rest(2);
    await expect.poll(now).toEqual([-5, 1]);
    // the rest that makes them enough, taken back, leaves the rise as it was
    await rest(3);
    await expect.poll(now).toEqual([-2, 0]);
    await undoOn(gm, "Days of rest: 3").click();
    await expect.poll(now).toEqual([-5, 1]);
    // a new bad wound starts the count anew
    await setTrack(gm, hero, 4);
    await setTrack(gm, hero, -7);
    await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "rested")?.health, hero)).toBe(0);
    await rest(3);
    await expect.poll(now).toEqual([-4, 1]);
    await rest(2);
    await expect.poll(now).toEqual([-2, 0]);
  } finally {
    await leave();
    await strikeFight(gm, player, ids);
  }
});

test("a second Lifestyle is undone before the first, and an Ally pays up to its limit", { tag: ["@antagonist.between.9", "@antagonist.between.10"] }, async ({ gm, player }) => {
  const ids = await stageFight(gm, player, "sots-extras lives twice", [
    { key: "hero", name: "Mira", type: "pc", own: true, abilities: { Health: 10 }, flags: { "sots-extras": { sheet: { wealth: 7, allegiances: [{ id: "a", name: "Kite flyers", side: "for", rating: 1, pool: 1 }] } } } },
  ]);
  const { hero } = ids.actors;
  const now = () => gm.evaluate((id) => {
    const s = /** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "sheet");
    return { wealth: Number(s.wealth), kind: s.repute?.kind ?? "", left: Number(s.repute?.now ?? 0), level: Number(s.lifestyleLevel ?? 0), grudge: s.allegiances.find((/** @type {any} */ x) => x.side === "against")?.unranked ?? 0 };
  }, hero);
  const sheet = player.locator(".sots-hero").first();
  const tab = sheet.locator(".sots-life");
  const level = (/** @type {string} */ name) => tab.locator(".sots-life-level", { hasText: name });
  const live = tab.locator("[data-action=lifeLive]");
  try {
    await rules(gm, { allyLifestyle: "Plain", allyGrudge: 1, tables: { lifestyle: [{ name: "Bare", cost: 1, repute: -2 }, { name: "Plain", cost: 3, repute: 0 }, { name: "Gilded", cost: 5, repute: 2 }] } });
    await player.evaluate(async (id) => {
      await /** @type {any} */ (game).actors.get(id).sheet.render({ force: true, position: { left: 20, top: 10, width: 900, height: 740 } });
    }, hero);
    await toTab(sheet, "lifestyle");
    await level("Bare").click();
    await live.click();
    await expect.poll(now).toEqual({ wealth: 6, kind: "low", left: 2, level: 1, grudge: 0 });
    await level("Gilded").click();
    await live.click();
    await expect.poll(now).toEqual({ wealth: 1, kind: "high", left: 2, level: 3, grudge: 0 });
    // the older one first: it waits for the newer
    await undoOn(gm, "lives like this: Bare").click();
    await expect(gm.locator("#notifications .notification", { hasText: "has changed again since" })).toBeVisible();
    expect(await now()).toEqual({ wealth: 1, kind: "high", left: 2, level: 3, grudge: 0 });
    await undoOn(gm, "lives like this: Gilded").click();
    await expect.poll(now).toEqual({ wealth: 6, kind: "low", left: 2, level: 1, grudge: 0 });
    await undoOn(gm, "lives like this: Bare").click();
    await expect.poll(now).toEqual({ wealth: 7, kind: "", left: 0, level: 0, grudge: 0 });

    // an Ally carries a hero with no Wealth so far and no further
    await gm.evaluate((id) => /** @type {any} */ (game).actors.get(id).update({ "flags.sots-extras.sheet.wealth": 0 }).then(() => undefined), hero);
    await player.waitForFunction((id) => /** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "sheet").wealth === 0, hero);
    await level("Gilded").click();
    await expect(live).toBeDisabled();
    await tab.locator("[data-life=ally]").selectOption({ label: "Kite flyers" });
    await expect(level("Plain")).toHaveAttribute("aria-pressed", "true");
    await expect(tab).toContainText("adds a Grudge (1)");
    await live.click();
    await expect.poll(now).toEqual({ wealth: 0, kind: "", left: 0, level: 2, grudge: 1 });
    await undoOn(gm, "lives like this: Plain").click();
    await expect.poll(now).toEqual({ wealth: 0, kind: "", left: 0, level: 0, grudge: 0 });
  } finally {
    await player.evaluate((id) => /** @type {any} */ (game).actors.get(id)?.sheet.close(), hero);
    await strikeFight(gm, player, ids);
  }
});

test("another reason and back keeps the rows as the GM left them, on a small screen too", { tag: ["@antagonist.between.16", "@antagonist.between.17"] }, async ({ gm, player }) => {
  const size = gm.viewportSize();
  const BOOK = "sots-extras rewards kept";
  const ids = await stageFight(gm, player, "sots-extras rows kept", [
    { key: "one", name: "Mira", type: "pc", own: true, abilities: { Health: 8 } },
    { key: "two", name: "Oren", type: "pc", own: true, abilities: { Health: 8 } },
  ]);
  const { one, two } = ids.actors;
  let leave = () => Promise.resolve();
  const grants = gm.locator(".sots-grants");
  const reason = (/** @type {string} */ key) => grants.locator("[name=reason]").selectOption(key);
  const now = () => gm.evaluate((all) => all.map((id) => {
    const s = /** @type {any} */ (game).actors.get(id).getFlag("sots-extras", "sheet") ?? {};
    return [Number(s.wealth ?? 0), Number(s.advanceEarned ?? 0)];
  }), [one, two]);
  try {
    await gm.setViewportSize({ width: 1366, height: 768 });
    leave = await asParty(gm, [one, two]);
    await rules(gm, { advancePoints: 1, restTokens: 0 });
    const { journal } = await makeAdventure(gm, BOOK, [{ n: 1, title: `${BOOK} yard`, clues: [] }]);
    await gm.evaluate((id) => /** @type {any} */ (game).journal.get(id).setFlag("sots-extras", "rewards", { rows: [{ kind: "wealth", n: 9, all: true, name: "Mill wages", when: "the mill still stands" }] }).then(() => undefined), journal);

    await openGrants(gm);
    await reason("end");
    await grants.locator("[name=adventure]").selectOption(journal);
    await expect(rowOf(gm, "wealth")).toHaveCount(1);
    await expect(rowOf(gm, "wealth").locator("[data-g=on]")).not.toBeChecked();
    const points = rowOf(gm, "advance");
    await points.locator("[data-g=n]").fill("2");
    await points.locator("[data-g=n]").press("Tab");
    await points.locator("[data-g=all]").uncheck();
    await points.locator(`[data-g=who][value="${one}"]`).check();
    const pay = await more(gm, "wealth");
    await pay.locator("[data-g=n]").fill("3");
    await pay.locator("[data-g=n]").press("Tab");

    await reason("rest");
    await expect(rowOf(gm, "wealth")).toHaveCount(0);
    await reason("end");
    // the points once, as they were left, and the adventure's own rows with the one added
    await expect(points).toHaveCount(1);
    await expect(points.locator("[data-g=n]")).toHaveValue("2");
    await expect(rowOf(gm, "wealth")).toHaveCount(2);
    await expect(rowOf(gm, "wealth").nth(0).locator("[data-g=on]")).not.toBeChecked();
    await expect(rowOf(gm, "wealth").nth(1).locator("[data-g=n]")).toHaveValue("3");

    // more rows than the screen holds: each is reached, and so is Give
    const rows = grants.locator(".sots-grant");
    const had = await rows.count();
    for (let i = 0; i < 12; i++) await grants.locator("[data-grant-more]").click();
    await expect(rows).toHaveCount(had + 12);
    const frame = await grants.boundingBox();
    expect((frame?.y ?? 0) + (frame?.height ?? 0)).toBeLessThanOrEqual(768);
    await rows.last().scrollIntoViewIfNeeded();
    await expect(rows.last().locator("[data-g=kind]")).toBeInViewport({ ratio: 1 });
    await gm.screenshot({ path: "aia-tmp/shots/antagonist-between-rows.png" });
    await grants.locator("button[data-action=ok]").scrollIntoViewIfNeeded();
    await expect(grants.locator("button[data-action=ok]")).toBeInViewport({ ratio: 1 });
    // the rows left blank give nothing, and nor does the one that did not happen
    await pressGive(gm);
    await expect.poll(now).toEqual([[3, 2], [3, 0]]);
  } finally {
    // left open only where the test broke off
    if (await grants.count()) await grants.locator("[data-action=close]").click();
    await leave();
    await clearMade(gm, BOOK);
    await strikeFight(gm, player, ids);
    if (size) await gm.setViewportSize(size);
  }
});
