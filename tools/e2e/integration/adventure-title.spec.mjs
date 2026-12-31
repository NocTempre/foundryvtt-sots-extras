/**
 * An adventure whose title the GM types over in the import's review: its
 * journal and folders follow at the next import, back to the book's too, and a
 * name the GM gave the journal by hand stays. Made-up values, no book.
 */
import { expect, test } from "./page.mjs";

const NAME = "sots-extras title";
const BOOK = "made-up-title";

test("a title typed over reaches an adventure's journal and folders, and a journal renamed by hand keeps its name", async ({ gm }) => {
  try {
    const got = await gm.evaluate(async ([name, book]) => {
      const at = (/** @type {string} */ file) => import(new URL(`/modules/sots-extras/scripts/importer/${file}`, location.href).href);
      const [{ Keeper }, { putAdventure }] = await Promise.all(["keep.mjs", "book-adventure.mjs"].map(at));
      const g = /** @type {any} */ (game);
      const entries = { adventure1: { kind: "adventure" }, adventure2: { kind: "adventure" } };
      const reg = { book: { id: book, label: `${name} book` }, entries };
      const printed = `${name} as printed`;
      const bring = async (/** @type {string} */ title) => {
        const keeper = new Keeper();
        const { uuid } = await putAdventure(reg, "adventure1", { title, printed, blocks: [{ text: "Made up.", page: 1 }], links: [], scenes: [], foes: new Map() }, new Set(), keeper);
        const folders = g.folders.filter((/** @type {any} */ f) => f.getFlag("sots-extras", "book") === `${book}.adventure1`);
        return { uuid, name: (await /** @type {any} */ (foundry).utils.fromUuid(uuid)).name, folders: folders.map((/** @type {any} */ f) => f.name.includes(title)), kept: keeper.kept.length };
      };
      const first = await bring(printed);
      const typed = await bring(`${name} typed`);
      const again = await bring(`${name} typed again`);
      const back = await bring(printed);
      await (await /** @type {any} */ (foundry).utils.fromUuid(first.uuid)).update({ name: `${name} by hand` });
      const own = await bring(`${name} typed`);
      return { all: [first, typed, again, back].map((x) => [x.name, x.folders, x.kept]), one: new Set([first, typed, again, back, own].map((x) => x.uuid)).size, own: [own.name, own.kept] };
    }, /** @type {const} */ ([NAME, BOOK]));
    expect(got).toEqual({
      all: ["as printed", "typed", "typed again", "as printed"].map((x) => [`${NAME} ${x}`, [true, true], 0]),
      one: 1,
      own: [`${NAME} by hand`, 1],
    });
  } finally {
    await gm.evaluate(async (book) => {
      const g = /** @type {any} */ (game);
      for (const j of g.journal.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "import")?.book === book)) await j.delete();
      for (const f of g.folders.filter((/** @type {any} */ x) => String(x.getFlag("sots-extras", "book") ?? "").startsWith(book)).reverse()) await f.delete();
    }, BOOK);
  }
});
