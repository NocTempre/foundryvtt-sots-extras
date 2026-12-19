/**
 * A scene that goes round a house and one told as a montage, made by hand: the
 * rooms are opened in any order and keep which were seen, a step leaves them
 * all, and a montage's rounds go round the table and ask in the chat. What it
 * made is deleted.
 */
import fs from "node:fs";
import { expect, test } from "./fixtures.mjs";

const NAME = "sots-extras places";

test("rooms are opened in any order, and a montage goes round the table", async ({ gm }) => {
  const was = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return { dashboard: g.settings.get("sots-extras", "dashboard"), stage: g.settings.get("sots-extras", "stage"), active: g.scenes.active?.id ?? null };
  });
  const clean = () => gm.evaluate(async (name) => {
    const g = /** @type {any} */ (game);
    for (const list of [g.scenes, g.actors, g.journal]) for (const d of list.filter((/** @type {any} */ x) => x.name.startsWith(name))) await d.delete();
    for (const m of g.messages.filter((/** @type {any} */ x) => x.speaker.alias?.startsWith(name))) await m.delete();
  }, NAME);
  await clean();
  try {
    const ids = await gm.evaluate(async (name) => {
      const F = /** @type {any} */ (foundry).documents;
      const g = /** @type {any} */ (game);
      const journal = await F.JournalEntry.create({ name, flags: { "sots-extras": { adventure: "places" } } });
      for (const hero of ["Ash", "Birch"]) {
        const a = await F.Actor.create({ name: `${name} ${hero}`, type: "pc" });
        for (let i = 0; i < 100 && a.items.size < 35; i++) await new Promise((r) => setTimeout(r, 100));
      }
      const scene = (/** @type {string} */ title, /** @type {any} */ adventure) => F.Scene.create({ name: `${name} ${title}`, tokenVision: false, navigation: false, journal: journal.id, flags: { "sots-extras": { adventure: { journal: journal.id, book: "places", from: 0, page: "", readaloud: [], cast: [], foes: [], outs: [], ins: [], leads: false, kind: "", sections: [], ...adventure } } } });
      const beat = (/** @type {string} */ id, /** @type {any} */ more = {}) => ({ id, title: id, clues: [], note: `In ${id}`, ...more });
      const house = await scene("house", { n: 1, sections: [beat("Door"), beat("Attic", { place: true }), beat("Cellar", { place: true }), beat("Away")] });
      const trip = await scene("trip", { n: 2, kind: "Long montage" });
      await g.settings.set("sots-extras", "stage", { adventure: journal.id });
      const { openScreen } = await import(new URL("/modules/sots-extras/scripts/dashboard/dashboard.mjs", location.href).href);
      await openScreen();
      return { journal: journal.id, house: house.id, trip: trip.id };
    }, NAME);
    const dash = gm.locator("#sots-extras-dashboard");
    const tab = (/** @type {number} */ n) => dash.locator(".sots-dashboard-tabs button").nth(n);
    await expect(dash.locator(".sots-montage")).toHaveCount(0);
    await expect(tab(0)).toHaveClass(/is-current/);
    await expect(dash.locator(".sots-dashboard-tabs .fa-door-open")).toHaveCount(2);
    // the last room first: the one before it is not done for that
    await tab(2).click();
    await expect(tab(2)).toHaveClass(/is-current/);
    await expect(tab(1)).toHaveClass(/is-ahead/);
    await expect(dash.locator(".sots-screen-beat-note")).toHaveValue("In Cellar");
    await tab(1).click();
    await expect(tab(2)).toHaveClass(/is-done/);
    fs.mkdirSync("aia-tmp/shots", { recursive: true });
    await gm.screenshot({ path: "aia-tmp/shots/places.png" });
    // a step on leaves the rooms, and a step back comes to the first
    await dash.locator("[data-action=beatNext]").click();
    await expect(tab(3)).toHaveClass(/is-current/);
    await expect(tab(1)).toHaveClass(/is-done/);
    await dash.locator("[data-action=beatBack]").click();
    await expect(tab(1)).toHaveClass(/is-current/);
    // the GM makes it a step of the scene again
    await dash.locator("[data-action=beatPlace]").click();
    await expect(dash.locator(".sots-dashboard-tabs .fa-door-open")).toHaveCount(1);
    await expect.poll(() => gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).getFlag("sots-extras", "adventure").sections.map((/** @type {any} */ x) => Boolean(x.place)), ids.house)).toEqual([false, false, true, false]);

    // the montage: two heroes go round, the GM's own turn can be picked, and the chat asks
    await gm.evaluate(([journal]) => {
      const g = /** @type {any} */ (game);
      return g.settings.set("sots-extras", "dashboard", { ...g.settings.get("sots-extras", "dashboard"), [journal]: { found: {}, scene: 2 } });
    }, [ids.journal]);
    const montage = dash.locator(".sots-montage");
    await expect(montage).toBeVisible();
    await montage.locator("[data-action=montageAdd]").click();
    const who = montage.locator("fieldset").first().locator("select");
    await expect(who).toHaveCount(3);
    const picked = () => who.evaluateAll((els) => els.map((e) => /** @type {HTMLSelectElement} */ (e).selectedOptions[0].textContent?.split(" ").at(-1)));
    const first = await picked();
    expect(new Set(first).size).toBeGreaterThan(1);
    await who.nth(1).selectOption({ label: "The GM" });
    const rounds = () => gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).getFlag("sots-extras", "montage"), ids.trip);
    await expect.poll(async () => (await rounds())[0].who[1]).toBe("");
    await montage.locator("textarea").first().fill("The bridge is out.");
    await montage.locator("textarea").first().press("Tab");
    await expect.poll(async () => (await rounds())[0].said[0]).toBe("The bridge is out.");
    await montage.locator("[data-action=montageAsk]").nth(1).click();
    const asked = gm.locator("#sidebar .sots-montage-ask").last();
    await expect(asked).toContainText("The bridge is out.");
    await expect(asked).toContainText("The GM: how does it get worse?");
    // it fits the drawer, and its fields are the page's: dark ink on light paper
    expect(await dash.locator("[data-pane=clues] .sots-screen-scroll").evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    const ink = await montage.locator("select, textarea").evaluateAll((els) => els.map((el) => {
      const c = getComputedStyle(el);
      const sum = (/** @type {string} */ v) => (v.match(/[\d.]+/g) ?? []).slice(0, 3).reduce((n, x) => n + Number(x), 0);
      return sum(c.backgroundColor) - sum(c.color) > 300 && !c.backgroundColor.endsWith(", 0)");
    }));
    expect(ink).toEqual(ink.map(() => true));
    await gm.mouse.move(700, 400);
    await gm.screenshot({ path: "aia-tmp/shots/montage.png" });
    await montage.locator("[data-action=montageAdd]").click();
    await expect(montage.locator("fieldset")).toHaveCount(2);
    await montage.locator("[data-action=montageRemove]").first().click();
    await expect(montage.locator("fieldset")).toHaveCount(1);
  } finally {
    await gm.evaluate(async (w) => {
      const g = /** @type {any} */ (game);
      await /** @type {any} */ (foundry).applications.instances.get("sots-extras-dashboard")?.close();
      await g.settings.set("sots-extras", "dashboard", w.dashboard);
      await g.settings.set("sots-extras", "stage", w.stage);
    }, was);
    await clean();
  }
});
