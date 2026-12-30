/**
 * A small adventure made up for a spec, as a GM builds one by hand: a journal,
 * its scenes, and their clues in one beat each. Never a book's words.
 */

/** The parts of a made-up montage, as Custom keeps them on a scene or a beat. */
export const PARTS = [
  { label: "Snag", asks: "What is in the way?", who: "playerOrGm" },
  { label: "Snarl", asks: "How does it get harder?", who: "playerOrGm" },
  { label: "Way out", asks: "How did you get past it?", who: "nextPlayer" },
];

/** Two made-up kinds of montage, as the table in Rules values holds them. */
export const KINDS = [
  { key: "madeUpRound", name: "Made-up round", page: "", parts: PARTS },
  { key: "madeUpPair", name: "Made-up pair", page: "", parts: [{ label: "Bother", asks: "What do you run into?", who: "nextPlayer" }, { label: "Answer", asks: "What do you do about it?", who: "samePlayer" }] },
];

/**
 * Lays these made-up kinds out in the world's rules.
 * @param {import("@playwright/test").Page} gm
 * @param {unknown[]} kinds
 * @returns {Promise<() => Promise<void>>} puts the world's own rules back
 */
export async function withKinds(gm, kinds) {
  const was = await gm.evaluate(async (montage) => {
    const { settings } = /** @type {any} */ (game);
    const before = settings.get("sots-extras", "rules");
    await settings.set("sots-extras", "rules", { ...before, tables: { ...before.tables, montage } });
    return before;
  }, kinds);
  return async () => {
    await gm.evaluate((rules) => /** @type {any} */ (game).settings.set("sots-extras", "rules", rules), was);
  };
}

/**
 * @param {import("@playwright/test").Page} gm
 * @param {string} name
 * @param {{n: number, title: string, clues: any[]}[]} scenes
 * @returns {Promise<{journal: string, scenes: string[]}>}
 */
export const makeAdventure = (gm, name, scenes) =>
  gm.evaluate(async ([title, list]) => {
    const d = /** @type {any} */ (foundry).documents;
    const journal = await d.JournalEntry.create({ name: title, ownership: { default: 0 } });
    await journal.setFlag("sots-extras", "adventure", journal.id);
    const ids = [];
    for (const x of list) {
      await d.Item.createDocuments(x.clues.map((c) => ({ name: `${title} ${c.key}`, type: "sots-extras.clue", system: { book: journal.id, scene: x.n, ...c } })));
      const flag = { journal: journal.id, book: journal.id, n: x.n, from: 0, page: "", sections: [{ id: `beat${x.n}`, title: x.title, clues: x.clues.map((c) => c.key), note: "" }], readaloud: [], outs: [], ins: [], leads: false, kind: "" };
      ids.push((await d.Scene.create({ name: x.title, tokenVision: false, journal: journal.id, flags: { "sots-extras": { adventure: flag } } })).id);
    }
    return { journal: journal.id, scenes: ids };
  }, /** @type {const} */ ([name, scenes]));

/**
 * Adds an open question to a made adventure, as the module itself files one.
 * @param {import("@playwright/test").Page} gm
 * @param {string} journal the adventure's id
 * @param {string} name what is asked
 * @param {Record<string, any>} system `asked`: the Scene's uuid, none for before play
 * @returns {Promise<string>} its uuid
 */
export const makeQuestion = (gm, journal, name, system) =>
  gm.evaluate(async ([id, asks, more]) => {
    const { newQuestion } = await import(new URL("/modules/sots-extras/scripts/adventure/question.mjs", location.href).href);
    const item = await newQuestion(/** @type {any} */ (game).journal.get(id), more);
    await item.update({ name: asks });
    return String(item.uuid);
  }, /** @type {const} */ ([journal, name, system]));

/**
 * Deletes the adventure of this name with its scenes, clues, questions, leads and heroes.
 * @param {import("@playwright/test").Page} gm
 * @param {string} name
 * @param {string} [hero]
 */
export const clearMade = (gm, name, hero = "") =>
  gm.evaluate(async ([title, pc]) => {
    const g = /** @type {any} */ (game);
    for (const a of g.actors.filter((/** @type {any} */ x) => pc && x.name === pc)) await a.delete();
    for (const j of g.journal.filter((/** @type {any} */ x) => x.name === title)) {
      for (const s of g.scenes.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "adventure")?.journal === j.id)) await s.delete();
      for (const i of g.items.filter((/** @type {any} */ x) => ["sots-extras.clue", "sots-extras.question"].includes(x.type) && x.system.book === j.id)) await i.delete();
      for (const f of g.folders.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "book") === j.id)) await f.delete();
      for (const l of g.journal.filter((/** @type {any} */ x) => x.getFlag("sots-extras", "leads") === j.id)) await l.delete();
      await j.delete();
    }
  }, /** @type {const} */ ([name, hero]));

/**
 * Makes these heroes the party that plays, in a Party actor of the test's own.
 * @param {import("@playwright/test").Page} gm
 * @param {string[]} ids
 * @returns {Promise<() => Promise<void>>} gives the world its own party back
 */
export async function asParty(gm, ids) {
  const [made, was] = await gm.evaluate(async (actorIds) => {
    const g = /** @type {any} */ (game);
    const before = g.settings.get("sots-extras", "party");
    const { makeParty } = await import(new URL("/modules/sots-extras/scripts/party.mjs", location.href).href);
    const party = await makeParty(actorIds);
    await g.settings.set("sots-extras", "party", party.id);
    return [party.id, before];
  }, ids);
  return () =>
    gm.evaluate(async ([id, before]) => {
      const g = /** @type {any} */ (game);
      await g.settings.set("sots-extras", "party", before);
      await g.actors.get(id)?.delete();
    }, /** @type {const} */ ([made, was]));
}
