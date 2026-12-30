/**
 * Quick changes to one scene's beats all stay, whoever makes them, and a clue
 * has one home: one beat of one scene, the one its item names, in that
 * scene's folder. A made-up adventure; all it made is deleted.
 */
import { expect, test } from "./fixtures.mjs";

/** @typedef {import("@playwright/test").Page} Page */

const NAME = "sots-extras scene record";
const BOOK = "made-up-record";

/** An adventure of two scenes, the first of two beats, with two clues in its first beat. */
const stage = (/** @type {Page} */ gm) => gm.evaluate(async ([name, book]) => {
  const g = /** @type {any} */ (game);
  const d = /** @type {any} */ (foundry).documents;
  // Foundry turns the first scene of an empty world on: that one is the table's own
  if (!g.scenes.active) await (await d.Scene.create({ name: `${name} table`, tokenVision: false })).activate();
  const journal = await d.JournalEntry.create({ name, flags: { "sots-extras": { adventure: book } } });
  const beat = (/** @type {string} */ id, /** @type {string[]} */ clues) => ({ id, title: id.toUpperCase(), clues });
  const sections = [[beat("a", ["k1", "k2"]), beat("b", [])], [beat("c", [])]];
  const scenes = await d.Scene.createDocuments(sections.map((x, i) => ({ name: `${name} ${i + 1}`, navigation: false, tokenVision: false, flags: { "sots-extras": { adventure: { journal: journal.id, book, n: i + 1, sections: x, outs: [], ins: [], kind: "" } } } })));
  const clues = await d.Item.createDocuments(["k1", "k2"].map((key) => ({ name: `${name} ${key}`, type: "sots-extras.clue", system: { book, key, scene: 1, text: "Made up." } })));
  // made together, they come back in any order
  const inOrder = (/** @type {any[]} */ docs) => docs.toSorted((x, y) => x.name.localeCompare(y.name)).map((x) => x.id);
  return { scenes: inOrder(scenes), clues: inOrder(clues) };
}, /** @type {const} */ ([NAME, BOOK]));

/** @typedef {Awaited<ReturnType<typeof stage>>} Ids */

/** Each beat as "title:clues", scene by scene, and where each clue says it is, with its folder's scene. */
const seen = (/** @type {Page} */ gm, /** @type {Ids} */ ids) => gm.evaluate(({ scenes, clues }) => {
  const g = /** @type {any} */ (game);
  return {
    beats: scenes.map((id) => g.scenes.get(id).getFlag("sots-extras", "adventure").sections.map((/** @type {any} */ b) => `${b.title}:${b.clues.join("+")}`)),
    clues: clues.map((id) => [g.items.get(id)?.system.scene, g.items.get(id)?.folder?.getFlag("sots-extras", "scene") ?? null]),
  };
}, ids);

/** Runs a few changes at once in the GM's page. */
const atOnce = (/** @type {Page} */ gm, /** @type {Ids} */ ids, /** @type {string[]} */ which) => gm.evaluate(async ([{ scenes, clues }, names]) => {
  const { editScene, placeClue } = await import(new URL("/modules/sots-extras/scripts/adventure/scene-record.mjs", location.href).href);
  const { deleteClue } = await import(new URL("/modules/sots-extras/scripts/adventure/clue-delete.mjs", location.href).href);
  const g = /** @type {any} */ (game);
  const [one, two] = scenes.map((id) => g.scenes.get(id));
  const [k1, k2] = clues.map((id) => g.items.get(id));
  const rename = (/** @type {any} */ scene, /** @type {string} */ id, /** @type {string} */ title) => editScene(scene, (/** @type {any} */ { beats }) => ({ beats: beats.map((/** @type {any} */ b) => (b.id === id ? { ...b, title } : b)) }));
  /** @type {Record<string, () => Promise<unknown>>} */
  const does = {
    renameA: () => rename(one, "a", "First"),
    renameB: () => rename(one, "b", "Second"),
    renameC: () => rename(two, "c", "Third"),
    k1Away: () => placeClue(k1, { n: 2 }),
    k2Down: () => placeClue(k2, { n: 1, beat: "b" }),
    // as its own sheet or a macro of the GM's would
    k1Typed: () => k1.update({ "system.scene": 1 }),
    k1Loose: () => placeClue(k1, { n: null }),
    path: () => editScene(one, () => ({ ways: [{ a: "a", b: "b", needs: ["k2"] }] })),
    k2Gone: () => deleteClue(k2),
  };
  await Promise.all(names.map((n) => does[n]()));
}, /** @type {const} */ ([ids, which]));

test("two quick changes to a scene both stay, and a clue has one home", async ({ gm }) => {
  try {
    const ids = await stage(gm);
    await atOnce(gm, ids, ["renameA", "k1Away", "renameC", "k2Down", "renameB"]);
    expect(await seen(gm, ids)).toEqual({ beats: [["First:", "Second:k2"], ["Third:k1"]], clues: [[2, 2], [1, 1]] });

    await atOnce(gm, ids, ["k1Typed", "renameC"]);
    await expect.poll(() => seen(gm, ids)).toEqual({ beats: [["First:k1", "Second:k2"], ["Third:"]], clues: [[1, 1], [1, 1]] });

    await atOnce(gm, ids, ["k1Loose"]);
    expect(await seen(gm, ids)).toEqual({ beats: [["First:", "Second:k2"], ["Third:"]], clues: [[null, null], [1, 1]] });

    // a clue a path needs goes with its place in the scene, and so does the path that needed nothing else: it would stand open
    await atOnce(gm, ids, ["path"]);
    const gone = atOnce(gm, ids, ["k2Gone"]);
    await gm.locator(".sots-roll-dialog button[data-action=yes]").click();
    await gone;
    expect((await seen(gm, ids)).beats).toEqual([["First:", "Second:"], ["Third:"]]);
    expect(await gm.evaluate((id) => /** @type {any} */ (game).scenes.get(id).getFlag("sots-extras", "adventure").ways.map((/** @type {any} */ w) => w.needs), ids.scenes[0])).toEqual([]);
  } finally {
    await gm.evaluate(async ([name, book]) => {
      const g = /** @type {any} */ (game);
      for (const w of document.querySelectorAll(".sots-roll-dialog")) await /** @type {any} */ (foundry).applications.instances.get(w.id)?.close();
      for (const doc of [...g.scenes, ...g.items, ...g.journal].filter((x) => x.name.startsWith(name))) await doc.delete();
      for (const f of g.folders.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "book") === book).reverse()) await f.delete();
    }, /** @type {const} */ ([NAME, BOOK]));
  }
});
