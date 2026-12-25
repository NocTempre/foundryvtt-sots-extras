/**
 * Pillars Built on Sand's five adventures, each played from its first scene to
 * its last over an import of the user's own PDF (named by SOTS_PDF_PBOS;
 * skipped without it): their maps walked room by room, what their beats ask
 * answered, and both of two endings picked. Only in a world without the book,
 * and it leaves none.
 */
import { test } from "./fixtures.mjs";
import { importBook } from "./lf.mjs";
import { playEach } from "./play-book.mjs";

const file = process.env.SOTS_PDF_PBOS;

test.skip(!file, "SOTS_PDF_PBOS names the user's own Pillars Built on Sand PDF");

playEach(test, { id: "pbos", name: "Pillars Built on Sand", bring: (gm) => importBook(gm, { id: "pbos", label: "Pillars Built on Sand", file }) }, [
  { adventure: "pbos.adventure1", scenes: 9 },
  { adventure: "pbos.adventure2", scenes: 14 },
  { adventure: "pbos.adventure3", scenes: 8 },
  { adventure: "pbos.adventure4", scenes: 8 },
  { adventure: "pbos.adventure5", scenes: 11 },
]);
