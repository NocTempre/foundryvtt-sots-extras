/**
 * The core book's own adventure, played from its first scene to its last over
 * an import of the user's own PDF (named by SOTS_PDF_CORE; skipped without
 * it), as adventure.spec.mjs plays Losing Face. What it made is deleted and
 * the world put back after.
 */
import { expect, test } from "./fixtures.mjs";
import { haveBook } from "./books.mjs";
import { cleanup } from "./lf.mjs";
import { playThrough } from "./play-book.mjs";

const file = process.env.SOTS_PDF_CORE;

test("the core book's adventure plays from its first scene to its last", { tag: ["@core.329.1", "@core.342.1", "@core.357.1"] }, async ({ gm, player, steps }) => {
  test.skip(!file, "SOTS_PDF_CORE names the user's own core book PDF");
  test.setTimeout(1_800_000);
  // a world that has the book already keeps it
  const had = await gm.evaluate(() => /** @type {any} */ (game).journal.some((/** @type {any} */ j) => j.getFlag("sots-extras", "adventure") && j.getFlag("sots-extras", "import")?.book === "core"));
  try {
    const { shown } = await playThrough({ gm, player, steps }, { adventure: "core", scenes: 8 }, { bands: true, ...(had ? {} : { bring: () => haveBook(gm, { id: "core", label: "Swords of the Serpentine", file }) }) });
    expect(shown).toBeGreaterThan(0);
  } finally {
    if (!had) await cleanup(gm, "core");
  }
});
