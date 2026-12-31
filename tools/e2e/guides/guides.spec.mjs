/**
 * The user guide walked as written, one test for each section with numbered
 * steps, and what the steps leave in the world read back. E2E_SHOTS=1 also
 * takes the guide's pictures. tests/guides.test.mjs holds the guide to these.
 */
import { openReference, toTab } from "../fixtures.mjs";
import { expect, test, walkGuide } from "./page.mjs";

const DIFFICULTIES = [2, 4, 6].map((n, i) => ({ n, name: `Example ${i + 1}` }));

test("importer: open the importer", async ({ gm }) => {
  await walkGuide(gm, "importer", "open-the-importer");
  await expect(gm.locator("#sots-extras-importer .sots-importer-book")).not.toHaveCount(0);
});

test("rules values: type in a table", async ({ gm }) => {
  // the factions start as every Allegiance the world has imported, by the book's names
  await gm.evaluate(() => /** @type {any} */ (game).settings.set("sots-extras", "rules", { tables: { factions: [] } }));
  await walkGuide(gm, "rules-values", "type-in-a-table");
  await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "rules").tables?.fees)).toMatchObject([{ name: "Example", cost: 4 }]);
});

test("quick references: open a reference", async ({ gm }) => {
  await gm.evaluate((rows) => /** @type {any} */ (game).settings.set("sots-extras", "rules", { tables: { difficulty: rows } }), DIFFICULTIES);
  await walkGuide(gm, "quick-references", "open-a-reference");
  await expect(gm.locator("[data-reference=difficulty] tbody tr")).toHaveCount(DIFFICULTIES.length);
  await walkGuide(gm, "quick-references", "change-a-reference");
  await expect(gm.locator("[data-reference=difficulty] tbody tr").first()).toHaveText(/2\s*Example$/u);
  await gm.evaluate(async () => {
    const made = await /** @type {any} */ (foundry).documents.Actor.create({ name: "Example hero", type: "pc" });
    await /** @type {any} */ (foundry).documents.Actor.create({ name: "Example party", type: "party", system: { actorIds: [made.id] } }).then((/** @type {any} */ p) => /** @type {any} */ (game).settings.set("sots-extras", "party", p.id));
    for (let i = 0; i < 100 && made.items.size < 35; i++) {
      await new Promise((r) => {
        setTimeout(r, 100);
      });
    }
    await made.items.getName("Athletics").update({ "system.rating": 5, "system.pool": 5 });
  });
  await walkGuide(gm, "quick-references", "ask-for-a-test");
  await expect(gm.locator("#sidebar .chat-message [data-sots-asked]")).toHaveCount(1);
  // the picture of the board shut every other window
  await openReference(gm, "difficulty");
  await expect(gm.locator("[data-reference=difficulty]")).toBeVisible();
  await walkGuide(gm, "quick-references", "close-a-reference");
  await expect(gm.locator("[data-reference=difficulty]")).toHaveCount(0);
});

test("origins: make an origin", async ({ gm }) => {
  await walkGuide(gm, "origins", "make-an-origin");
  await expect.poll(() => gm.evaluate(() => {
    const made = /** @type {any} */ (game).items.getName("Example origin");
    return [made?.type, made?.system.kind, made?.system.armor, made?.system.note];
  })).toEqual(["sots-extras.origin", "profession", 1, "A note of your own."]);
});

test("origins: give it to a hero", async ({ gm }) => {
  await gm.evaluate(async () => {
    const { Actor, Item } = /** @type {any} */ (foundry).documents;
    // a Profession of one's own takes its optional rule
    await /** @type {any} */ (game).settings.set("sots-extras", "ownProfessions", true);
    await Item.create({ name: "Example origin", type: "sots-extras.origin", system: { kind: "profession" } });
    await Actor.create({ name: "Example hero", type: "pc" });
  });
  await walkGuide(gm, "origins", "give-it-to-a-hero");
  await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).actors.getName("Example hero").items.filter((/** @type {any} */ i) => i.type === "sots-extras.origin").map((/** @type {any} */ i) => i.name))).toEqual(["Example origin"]);
});

test("fonts: choose your fonts", async ({ gm }) => {
  const face = () => gm.evaluate(() => getComputedStyle(document.body).getPropertyValue("--sots-extras-serif"));
  expect(await face()).toContain("EB Garamond");
  await walkGuide(gm, "fonts", "choose-your-fonts");
  await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "fonts"))).toEqual({ all: "foundry", hero: "book" });
  await expect.poll(face).not.toContain("EB Garamond");
});

test("style window: change the look", async ({ gm }) => {
  await walkGuide(gm, "style-window", "change-the-look");
  await expect.poll(() => gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return Object.fromEntries((g.tables.get(g.settings.get("sots-extras", "style").used)?.results.contents ?? []).map((/** @type {any} */ r) => [r.name, r.description]));
  })).toEqual({ ink: "#1f3d5c", banner: "pointed", handle: "dots" });
  await expect.poll(() => gm.evaluate(() => getComputedStyle(document.body).getPropertyValue("--sots-extras-c-ink"))).toBe("#1f3d5c");
});

test("style window: wear another style", async ({ gm }) => {
  await walkGuide(gm, "style-window", "wear-another-style");
  await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).settings.get("sots-extras", "style"))).toEqual({ used: "foundry" });
  // and the style of one's own the step before made goes with the walk
  await gm.evaluate(async () => {
    const g = /** @type {any} */ (game);
    await g.settings.set("sots-extras", "style", {});
    for (const x of g.tables.filter((/** @type {any} */ t) => t.getFlag("sots-extras", "table") === "style" && t.name.startsWith("Swords of the Serpentine, changed"))) await x.delete();
  });
});

test("hero sheets: link the actors of one person", { tag: ["@core.217.2"] }, async ({ gm }) => {
  await gm.evaluate(() => /** @type {any} */ (foundry).documents.Actor.create({ name: "Example hero", type: "pc" }));
  await walkGuide(gm, "hero-sheets", "link-the-actors-of-one-person");
  const kept = () => gm.evaluate(() => /** @type {any} */ (game).actors.filter((/** @type {any} */ a) => a.name.startsWith("Example hero")).map((/** @type {any} */ a) => a.getFlag("sots-extras", "self")).filter(Boolean));
  await expect.poll(async () => (await kept()).map((s) => s.as).sort()).toEqual(["now", "younger"]);
  expect(new Set((await kept()).map((s) => s.id)).size).toBe(1);
  // the line opens the other's sheet, which names this one back
  await gm.evaluate(() => /** @type {any} */ (game).actors.getName("Example hero").sheet.render({ force: true }));
  await toTab(gm.locator(".sots-hero"), "hero");
  await gm.locator(".sots-hero .sots-same-name", { hasText: "Example hero (Copy)" }).click();
  const names = gm.locator(".sots-hero .sots-same-name");
  await expect(names).toHaveCount(2);
  // one taken off is nobody else again, on both sheets
  await toTab(gm.locator(".sots-hero").last(), "hero");
  await gm.locator(".sots-hero .sots-same-link").last().click();
  await gm.locator(".sots-same-board [data-same-off]").click();
  await gm.locator(".sots-same-board button[data-action=ok]").click();
  await expect(names).toHaveCount(0);
  expect(await kept()).toEqual([]);
});
