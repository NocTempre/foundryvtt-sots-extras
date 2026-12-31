/**
 * The online articles' four adventures, each brought in from its own site and
 * played from its first scene to its last. Only in a world without imported
 * articles, and it leaves none.
 */
import { have } from "./books.mjs";
import { test } from "./fixtures.mjs";
import { playEach } from "./play-book.mjs";
import { SITE, clearSite, importArticles } from "./site.mjs";

playEach(test, { id: SITE, name: "The online articles", bring: (gm) => have(gm, SITE, () => importArticles(gm)), clear: (gm) => clearSite(gm, SITE) }, [
  { adventure: "web-pelgrane.adventure1", scenes: 6 },
  { adventure: "web-pelgrane.adventure2", scenes: 9 },
  { adventure: "web-pelgrane.adventure3", scenes: 6 },
  { adventure: "web-pelgrane.adventure4", scenes: 2 },
]);
