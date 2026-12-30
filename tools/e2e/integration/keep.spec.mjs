/**
 * A second import leaves what the table changed, lists it with the book's
 * word, and writes the rest; that word can be taken, and taken back. Made-up values, no book.
 */
import { expect, test } from "./page.mjs";

const NAME = "sots-extras kept foe";

test("a second import writes what nobody changed, and lists what somebody did", async ({ gm }) => {
  try {
    const got = await gm.evaluate(async (name) => {
      const at = (/** @type {string} */ file) => import(new URL(`/modules/sots-extras/scripts/${file}`, location.href).href);
      const { fieldsOf, Keeper, putBack, useBook } = await at("importer/keep.mjs");
      const doc = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "npc" });
      const flag = "flags.sots-extras.foe";
      const bring = async (/** @type {string} */ tagline, /** @type {string} */ danger, fresh = false) => {
        const keeper = new Keeper();
        await keeper.keep([{ doc, fresh, fields: fieldsOf({ [`${flag}.tagline`]: tagline, [`${flag}.danger`]: danger }) }]);
        return keeper.kept;
      };
      const foe = () => {
        const { tagline, danger } = doc.getFlag("sots-extras", "foe");
        return { tagline, danger };
      };
      const first = await bring("one", "low", true);
      const made = foe();
      await doc.update({ [`${flag}.tagline`]: "by hand" });
      const second = await bring("two", "high");
      const after = foe();
      const row = { yours: second[0]?.yours, book: second[0]?.book };
      // as the report keeps it in the world
      const plain = (/** @type {unknown} */ kept) => JSON.parse(JSON.stringify(kept));
      const used = plain(await useBook(plain(second[0])));
      const taken = foe();
      const again = plain(await putBack(used));
      const back = foe();
      const listed = await bring("two", "high");
      await useBook(again);
      const third = await bring("three", "high");
      return { first: first.length, made, second: second.length, row, after, taken, back, listed: listed.length, third: third.length, last: foe() };
    }, NAME);
    expect(got).toEqual({
      first: 0,
      made: { tagline: "one", danger: "low" },
      second: 1,
      row: { yours: "by hand", book: "two" },
      after: { tagline: "by hand", danger: "high" },
      taken: { tagline: "two", danger: "high" },
      back: { tagline: "by hand", danger: "high" },
      listed: 1,
      third: 0,
      last: { tagline: "three", danger: "high" },
    });
  } finally {
    await gm.evaluate(async (name) => {
      for (const a of /** @type {any} */ (game).actors.filter((/** @type {any} */ x) => x.name === name)) await a.delete();
    }, NAME);
  }
});

test("a document nobody worked on takes all of the book's words, marked or not", async ({ gm }) => {
  try {
    const got = await gm.evaluate(async (name) => {
      const at = (/** @type {string} */ file) => import(new URL(`/modules/sots-extras/scripts/importer/${file}`, location.href).href);
      const { fieldsOf, Keeper } = await at("keep.mjs");
      const { stampBook, workedOn } = await at("take-out.mjs");
      const book = "made-up-book";
      const doc = await /** @type {any} */ (foundry).documents.Actor.create({ name, type: "npc", items: [{ name, type: "sots-extras.ability", system: { note: "one" } }], flags: { "sots-extras": { import: { id: `${book}.one`, book }, foe: { tagline: "one" } } } });
      const item = doc.items.contents[0];
      const bring = async (/** @type {string} */ word, touch = () => Promise.resolve()) => {
        const keeper = new Keeper();
        const worked = await workedOn(book, keeper.asLeft);
        await touch();
        await keeper.keep([{ doc, fields: fieldsOf({ "prototypeToken.name": word, "flags.sots-extras.foe.tagline": word }) }]);
        await keeper.keep([{ doc: item, fields: fieldsOf({ "system.note": word }) }]);
        await stampBook(book, worked);
        return { kept: keeper.kept.length, token: doc.prototypeToken.name, tagline: doc.getFlag("sots-extras", "foe").tagline, note: item.system.note };
      };
      await stampBook(book, new Set());
      const all = await bring("two");
      // typed while the import runs
      const during = await bring("three", () => doc.update({ "prototypeToken.name": "by hand" }));
      return { all, during };
    }, NAME);
    expect(got).toEqual({
      all: { kept: 0, token: "two", tagline: "two", note: "two" },
      during: { kept: 1, token: "by hand", tagline: "three", note: "three" },
    });
  } finally {
    await gm.evaluate(async (name) => {
      for (const a of /** @type {any} */ (game).actors.filter((/** @type {any} */ x) => x.name === name)) await a.delete();
    }, NAME);
  }
});

test("new documents come in one go, with steady ids and their marks, and an id in use is left to whoever has it", async ({ gm }) => {
  try {
    const got = await gm.evaluate(async (name) => {
      const at = (/** @type {string} */ file) => import(new URL(`/modules/sots-extras/scripts/${file}`, location.href).href);
      const [{ fieldsOf, Keeper }, { fixedId }] = await Promise.all([at("importer/keep.mjs"), at("rules/effect-math.mjs")]);
      const { Actor } = /** @type {any} */ (foundry).documents;
      const others = await Actor.create({ _id: fixedId("made-up.three"), name, type: "npc" }, { keepId: true });
      const calls = /** @type {number[]} */ ([]);
      /** @type {boolean[]} */
      const marked = [];
      const hook = Hooks.on(/** @type {any} */ ("preCreateActor"), (/** @type {any} */ actor) => {
        marked.push(Boolean(actor.getFlag("sots-extras", "said")?.length));
      });
      /** @type {Map<string, any>} */
      let had = new Map();
      const bring = async (/** @type {string} */ word) => {
        const keeper = new Keeper();
        had = await keeper.bring(Actor, ["one", "two", "three"].map((key) => ({ stamp: `made-up.${key}`, known: had.get(`made-up.${key}`), data: () => ({ name, type: "npc", flags: { "sots-extras": { foe: { tagline: word } } } }), fields: fieldsOf({ "flags.sots-extras.foe.tagline": word }) })));
        calls.push(keeper.kept.length);
        return [...had.values()].map((a) => a.getFlag("sots-extras", "foe").tagline);
      };
      const first = await bring("one");
      Hooks.off(/** @type {any} */ ("preCreateActor"), hook);
      const ids = [...had].map(([stamp, a]) => a.id === fixedId(stamp));
      await had.get("made-up.two").setFlag("sots-extras", "foe", { tagline: "by hand" });
      return { first, ids, marked, second: await bring("two"), kept: calls, left: others.getFlag("sots-extras", "foe")?.tagline ?? null };
    }, NAME);
    expect(got).toEqual({ first: ["one", "one", "one"], ids: [true, true, false], marked: [true, true, true], second: ["two", "by hand", "two"], kept: [0, 1], left: null });
  } finally {
    await gm.evaluate(async (name) => {
      for (const a of /** @type {any} */ (game).actors.filter((/** @type {any} */ x) => x.name === name)) await a.delete();
    }, NAME);
  }
});

test("two things of one name in a book stay two, each with its own words, at every import", async ({ gm }) => {
  try {
    const got = await gm.evaluate(async (label) => {
      const at = (/** @type {string} */ file) => import(new URL(`/modules/sots-extras/scripts/importer/${file}`, location.href).href);
      const [{ Keeper }, { putItems }] = await Promise.all([at("keep.mjs"), at("book-docs.mjs")]);
      const reg = { book: { id: "made-up-twice", label } };
      const bring = async (/** @type {string} */ word) => {
        const keeper = new Keeper();
        const { pack } = await putItems({ reg, keeper }, { id: "general", label: "Gear" }, [3, 9].map((page) => ({ name: "Brass coin", type: "equipment", page, system: { notes: `<p>${word} ${page}</p>` } })));
        const docs = await /** @type {any} */ (game).packs.get(pack).getDocuments();
        return { kept: keeper.kept.length, ids: docs.map((/** @type {any} */ d) => d.id).sort(), notes: docs.map((/** @type {any} */ d) => `${d.getFlag("sots-extras", "import").page}: ${d.system.notes}`).sort() };
      };
      const first = await bring("one");
      const second = await bring("two");
      const third = await bring("two");
      await /** @type {any} */ (game).packs.get("world.sots-made-up-twice-equipment").deleteCompendium();
      return { first, second, third, anew: (await bring("one")).ids };
    }, NAME);
    const notes = (/** @type {string} */ word) => [`3: <p>${word} 3</p>`, `9: <p>${word} 9</p>`];
    const { ids } = got.first;
    expect(got).toEqual({ first: { kept: 0, ids, notes: notes("one") }, second: { kept: 0, ids, notes: notes("two") }, third: { kept: 0, ids, notes: notes("two") }, anew: ids });
    expect(new Set(ids).size).toBe(2);
  } finally {
    await gm.evaluate(() => /** @type {any} */ (game).packs.get("world.sots-made-up-twice-equipment")?.deleteCompendium());
  }
});
