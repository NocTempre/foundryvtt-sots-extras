/**
 * Brought to Light's four adventures, each played from its first scene to its
 * last by the six heroes the book prints for it, over an import of the user's
 * own PDF (named by SOTS_PDF_BTL; skipped without it). Only in a world without
 * the book, and it leaves none.
 */
import { test } from "./fixtures.mjs";
import { importBook } from "./lf.mjs";
import { playEach } from "./play-book.mjs";

const file = process.env.SOTS_PDF_BTL;
const HEROES = 6;
/** The heroes of the book's nth adventure, which it prints in order. */
const party = (/** @type {number} */ n) => Array.from({ length: HEROES }, (_, i) => `btl.hero${(n - 1) * HEROES + i + 1}`);

test.skip(!file, "SOTS_PDF_BTL names the user's own Brought to Light PDF");

playEach(test, { id: "btl", name: "Brought to Light", bring: (gm) => importBook(gm, { id: "btl", label: "Brought to Light", file }) }, [
  { adventure: "btl.adventure1", scenes: 7, heroes: party(1) },
  { adventure: "btl.adventure2", scenes: 5, heroes: party(2) },
  { adventure: "btl.adventure3", scenes: 11, heroes: party(3) },
  { adventure: "btl.adventure4", scenes: 7, heroes: party(4) },
]);
