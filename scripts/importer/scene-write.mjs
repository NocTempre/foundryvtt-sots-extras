/** Writes an adventure's typed scenes as Scenes and their clues as Clue items, where scenes.mjs reads them. */
import { asksFrom } from "../rules/group-ask-math.mjs";
import { beatsOf, waysIn, listOf } from "../adventure/beats.mjs";
import { Keeper, idIn, itemFields, fieldsOf } from "./keep.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { CLUE, clueName, cluesOf, finderName, keyOf } from "../adventure/clue.mjs";
import { links, kindOf } from "../adventure/scene-flag.mjs";
import { montagePick } from "../adventure/montage-math.mjs";
import { words } from "../text.mjs";
import { folderFor, sceneDocs } from "../adventure/scenes.mjs";

/** @typedef {import("../adventure/scenes.mjs").SceneFlag} SceneFlag */

const t = words("Scene");

/**
 * What a clue's item holds.
 * @param {any} c the clue as the importer read it
 * @param {number} scene
 * @param {string} book
 */
const clueSystem = (c, scene, book) => ({
  key: c.id, book, scene, text: c.text, gm: c.gm ?? "", note: c.note ?? "", abilities: c.abilities, allegiances: c.allegiances, unlinked: c.unlinked ?? [], general: c.general, core: c.core, together: c.together, after: c.after ?? "",
  ...(c.scenes ? { scenes: c.scenes } : {}), ...(c.beats ? { beats: c.beats } : {}), ...(c.meant?.length ? { meant: c.meant } : {}), ...(c.costs ? { costs: c.costs } : {}),
});

/**
 * A beat as its Scene stores it. Its id is its row's key in the register, so it stays the same whatever a later import adds or drops beside it.
 * @param {any} x the beat as the importer read it
 * @param {import("../adventure/beats.mjs").Beat|undefined} was the same beat as the Scene had it: the ending picked, its spot, what the GM put in it and a montage's own parts stay
 */
const beatFor = (x, was) => ({
  id: x.id, title: x.title, clues: x.clues.map((/** @type {any} */ c) => c.id), note: String(x.note ?? ""),
  ...(x.n ? { n: x.n } : {}), ...(x.place ? { place: true } : {}), ...(x.montage ? { montage: x.montage } : {}), ...(x.either ? { either: true } : {}), ...(x.asks?.length ? { asks: asksFrom(x.asks) } : {}), ...(x.spot ? { spot: x.spot } : {}),
  ...Object.fromEntries(/** @type {const} */ (["out", "spot", "holds", "montageParts"]).flatMap((k) => (was?.[k] ? [[k, was[k]]] : []))),
});

/**
 * What a Scene holds of the book's scene.
 * @param {any} s the scene as the importer read it
 * @param {SceneFlag|undefined} before what it held
 * @returns {Omit<SceneFlag, "journal"|"book">}
 */
function flagFor(s, before) {
  const had = beatsOf(before);
  // a line left unchecked keeps what the last import gave it, and a line the GM added by hand stays, after the book's
  const old = Object.values(before?.readaloud ?? {});
  const kept = s.readaloud.map((/** @type {any} */ l) => (l.kept ? old.find((o) => o.key === l.key) : l)).filter(Boolean);
  const added = old.filter((o) => o.text && s.readaloud.every((/** @type {any} */ l) => l.key !== o.key));
  return {
    n: s.n,
    from: s.from,
    page: s.page,
    ...(s.revelation ? { revelation: s.revelation } : {}),
    sections: s.sections.map((/** @type {any} */ x) => beatFor(x, had.find((b) => b.id === x.id))),
    ways: s.ways ?? [],
    readaloud: [...kept, ...added],
    outs: s.outs,
    ins: s.ins ?? [],
    leads: Boolean(s.leads),
    kind: s.kind,
    starts: String(s.starts ?? ""),
    montage: String(s.montage ?? ""),
  };
}

/**
 * Writes the typed scenes as Scenes and their clues as Clue items. A second
 * import corrects the book's values in place and keeps what play and the GM
 * added or changed: a scene or clue left unchecked in the review stays as it is.
 * @param {{id: string, label: string}} book
 * @param {any} journal
 * @param {any[]} typed the scenes as the importer read them
 * @param {Set<string>} skip review keys left unchecked: `scene:<n>`, `clue:<key>`
 * @param {Keeper} [keeper] lists what was left as the GM has it
 */
export async function writeScenes(book, journal, typed, skip, keeper = new Keeper()) {
  await journal.setFlag(MODULE_ID, "adventure", book.id);
  const folder = await folderFor("Scene", book.id, t("Folder", { book: book.label }));
  const clueRoot = await folderFor("Item", book.id, game.i18n?.format("SOTS-EXTRAS.Clue.Folder", { book: book.label }) ?? book.label, { kind: "clues" });
  const had = new Map(sceneDocs(journal).map((s) => [Number(s.getFlag(MODULE_ID, "adventure").n), s]));
  const items = new Map(cluesOf(book.id).map((item) => [keyOf(item), item]));
  /** @type {import("./keep.mjs").Entry[]} */
  const clueEntries = [];
  /** @type {import("./keep.mjs").Entry[]} */
  const sceneEntries = [];
  for (const s of typed) {
    const clueFolder = await folderFor("Item", book.id, s.title, { scene: s.n, parent: clueRoot, kind: "clues" });
    for (const c of s.sections.flatMap((/** @type {any} */ x) => x.clues).filter((/** @type {any} */ x) => !skip.has(`clue:${x.id}`))) {
      const system = clueSystem(c, s.n, book.id);
      const name = clueName(c, finderName);
      const known = items.get(c.id);
      const item = known ?? (await foundry.documents.Item.create(/** @type {any} */ ({ ...idIn(game.items, `${book.id}.clue.${c.id}`), name, type: CLUE, folder: clueFolder.id, system, ownership: { default: 0 } }), { keepId: true }));
      items.set(c.id, item);
      clueEntries.push({ doc: item, made: !known, fields: itemFields(name, system) });
    }
    if (skip.has(`scene:${s.n}`)) continue;
    const was = had.get(s.n);
    const flag = { journal: journal.id, book: book.id, ...flagFor(s, was?.getFlag(MODULE_ID, "adventure")) };
    // a scene of the story, not a map: off the navigation bar, for the GM, and seen whole by the players, with no token of their own needed (the GM can turn vision on in its settings)
    const scene = was ?? (await foundry.documents.Scene.create(/** @type {any} */ ({ ...idIn(game.scenes, `${book.id}.scene.${s.n}`), name: s.title, tokenVision: false, folder: folder.id, navigation: false, ownership: { default: 0 }, journal: journal.id, journalEntryPage: s.page || null, flags: { [MODULE_ID]: { adventure: flag } } }), { keepId: true }));
    sceneEntries.push({ doc: scene, made: !was, fields: sceneBook(flag, s.title, new Set(s.readaloud.map((/** @type {any} */ l) => String(l.key)))) });
  }
  await keeper.keep(clueEntries);
  await keeper.keep(sceneEntries);
}

/**
 * What the book says of a scene, value by value, each read back as the module
 * reads it, whichever way a form stored it.
 * @param {SceneFlag} flag
 * @param {string} title
 * @param {Set<string>} own the keys of the book's own read-aloud lines
 * @returns {import("./keep.mjs").Field[]}
 */
function sceneBook(flag, title, own) {
  const at = `flags.${MODULE_ID}.adventure`;
  /** @type {Record<string, (a: any) => unknown>} */
  const parts = {
    revelation: (a) => String(a.revelation ?? ""),
    // the ending picked, a pin moved and what the GM put in a beat are not the book's to say
    sections: (a) => beatsOf(a).map((b) => ({ id: b.id, n: b.n ?? "", title: b.title, clues: b.clues, note: b.note ?? "", place: Boolean(b.place), montage: b.montage ?? "", either: Boolean(b.either), asks: b.asks ?? [] })),
    ways: waysIn,
    // a line the GM added is theirs, and stays whatever the book says
    readaloud: (a) => listOf(a.readaloud).filter((l) => own.has(String(l?.key))).map((l) => ({ text: String(l.text ?? ""), speaker: String(l.speaker ?? ""), key: String(l.key) })),
    outs: (a) => links(a.outs),
    ins: (a) => links(a.ins),
    leads: (a) => a.leads !== false,
    kind: (a) => kindOf(a.kind),
    starts: (a) => kindOf(a.starts),
    montage: (a) => montagePick(a.montage),
  };
  const values = /** @type {Record<string, unknown>} */ (/** @type {unknown} */ (flag));
  return [
    // which page a scene is told on is the import's to find
    ...fieldsOf({ name: title, journalEntryPage: flag.page || null, [`${at}.page`]: flag.page }).map((f) => ({ ...f, quiet: f.key !== "name" })),
    ...Object.entries(parts).map(([key, read]) => ({ key: `${at}.${key}`, change: { [`${at}.${key}`]: values[key] ?? "" }, read: (/** @type {any} */ s) => read(s.flags?.[MODULE_ID]?.adventure ?? {}) })),
  ];
}
