/**
 * The official sheet's guide walked as written, on a made-up blank. No picture
 * is taken: the real sheet is the book's, and the made-up one shows nothing.
 */
import path from "node:path";
import { makeSheet } from "../made-sheet.mjs";
import { expect, test, walkGuide } from "./page.mjs";

const BLANK = path.resolve("aia-tmp", "official", "Example sheet.pdf");
const FILLED = path.resolve("aia-tmp", "official", "Example filled.pdf");

test("official sheets: save a hero on one, and read it onto a hero", async ({ gm }) => {
  await makeSheet(BLANK);
  const rank = (/** @type {number | undefined} */ set) => gm.evaluate(async (n) => {
    const charm = /** @type {any} */ (game).actors.getName("Example hero").items.getName("Charm");
    if (n !== undefined) await charm.update({ "system.rating": n, "system.pool": n });
    return charm.system.rating;
  }, set);
  await gm.evaluate(async () => {
    const pc = await /** @type {any} */ (foundry).documents.Actor.create({ name: "Example hero", type: "pc" });
    for (let i = 0; i < 100 && !pc.items.getName("Charm"); i++) {
      await new Promise((r) => {
        setTimeout(r, 100);
      });
    }
  });
  await rank(2);
  const saved = gm.waitForEvent("download", { timeout: 90_000 }); // the whole walk comes before it
  await walkGuide(gm, "official-sheets", "save-a-hero-on-an-official-sheet", { wait: 60_000, pdf: BLANK });
  await (await saved).saveAs(FILLED);
  await gm.evaluate(async () => {
    for (const app of [...foundry.applications.instances.values()]) if (app.hasFrame) await app.close({ animate: false });
  });
  await rank(1);
  await walkGuide(gm, "official-sheets", "read-an-official-sheet-onto-a-hero", { wait: 60_000, pdf: FILLED });
  await expect.poll(() => rank(undefined)).toBe(3);
});
