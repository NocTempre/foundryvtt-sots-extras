/**
 * Bringing in a book walked as written, against the user's own Losing Face PDF
 * (SOTS_PDF_LF) on a world that holds none of that book: what an import wrote
 * is taken out after, by the guide's own steps and then by the specs' cleanup. No picture is taken, as every step shows the book.
 */
import { cleanup, pdf } from "../lf.mjs";
import { clearSite } from "../site.mjs";
import { expect, test, walkGuide } from "./page.mjs";

/** Reading or writing the whole book takes minutes. */
const LONG = { wait: 600_000 };
const BY_HAND = "Example change";

/** The first foe of the book with a tagline, or what it says now. */
const foe = (/** @type {import("@playwright/test").Page} */ page, change = "") => page.evaluate(async (said) => {
  const actor = /** @type {any} */ (game).actors.find((/** @type {any} */ a) => a.type === "npc" && a.getFlag("sots-extras", "import")?.book === "lf" && a.getFlag("sots-extras", "foe")?.tagline);
  if (said) await actor.update({ "flags.sots-extras.foe.tagline": said });
  return String(actor?.getFlag("sots-extras", "foe").tagline ?? "");
}, change);

/** How many documents of the book the world holds, heroes aside. */
const brought = (/** @type {import("@playwright/test").Page} */ page) => page.evaluate(() => {
  const g = /** @type {any} */ (game);
  return [...g.actors, ...g.journal, ...g.scenes, ...g.items].filter((/** @type {any} */ d) => d.type !== "pc" && [d.getFlag("sots-extras", "import")?.book, d.getFlag("sots-extras", "adventure")?.book, d.system?.book].includes("lf")).length;
});

/** The shared definitions of the attacks foes use and their folder: an import makes them where there are none, for no book, so taking the book out leaves them. */
const shared = (/** @type {import("@playwright/test").Page} */ page, /** @type {string[] | null} */ keep) => page.evaluate(async (kept) => {
  const g = /** @type {any} */ (game);
  const all = [...g.items.filter((/** @type {any} */ i) => i.type === "sots-extras.ability"), ...g.folders.filter((/** @type {any} */ f) => f.getFlag("sots-extras", "abilities"))];
  if (kept) for (const d of all) if (!kept.includes(d.id)) await d.delete();
  return all.map((d) => String(d.id));
}, keep);

const shut = (/** @type {import("@playwright/test").Page} */ page) => page.evaluate(() => /** @type {any} */ (foundry).applications.instances.get("sots-extras-importer").close());

test("importer: bring in an online article", async ({ gm }) => {
  test.setTimeout(LONG.wait);
  try {
    await walkGuide(gm, "importer", "bring-in-an-online-article", { wait: 60_000 });
    await expect.poll(() => gm.evaluate(() => /** @type {any} */ (game).actors.filter((/** @type {any} */ a) => a.type === "pc" && a.getFlag("sots-extras", "import")?.book === "web-critical-hits").length)).toBeGreaterThan(0);
    await shut(gm);
  } finally {
    await clearSite(gm, "web-critical-hits");
  }
});

test("importer: bring in a book, then again, and take it out", async ({ gm }) => {
  test.setTimeout(1_800_000);
  test.skip(!pdf, "SOTS_PDF_LF names the user's own Losing Face PDF");
  const held = await gm.evaluate(() => {
    const g = /** @type {any} */ (game);
    return [...g.actors, ...g.journal, ...g.scenes].some((/** @type {any} */ d) => d.getFlag("sots-extras", "import")?.book === "lf" || d.getFlag("sots-extras", "adventure")?.book === "lf");
  });
  test.skip(held, "this world holds the book already, and the walk would write over it");
  const before = await shared(gm, null);
  try {
    await walkGuide(gm, "importer", "open-the-importer");
    await walkGuide(gm, "importer", "bring-in-a-book", LONG);
    await expect.poll(() => foe(gm)).not.toBe("");
    const printed = await foe(gm);
    await foe(gm, BY_HAND);
    await shut(gm);
    await walkGuide(gm, "importer", "bring-it-in-again", LONG);
    await expect.poll(() => foe(gm)).toBe(printed);
    await shut(gm);
    const whole = await brought(gm);
    await walkGuide(gm, "importer", "take-it-back-out", LONG);
    // the foe changed by hand may stay, and what uses it
    await expect.poll(() => brought(gm), { timeout: 120_000 }).toBeLessThan(whole / 2);
    await expect.poll(() => gm.evaluate(() => "lf" in /** @type {any} */ (game).settings.get("sots-extras", "rulesBooks"))).toBe(false);
    // its card is the last thing it does: the cleanup must not delete folders it is still emptying
    await expect(gm.locator("#sidebar .chat-message").last()).toContainText("taken out", { timeout: 120_000 });
  } finally {
    await cleanup(gm);
    await shared(gm, before);
  }
});
