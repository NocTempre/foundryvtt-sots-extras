/**
 * An imported adventure lives in documents the GM can open and edit: each of
 * its scenes is a Foundry Scene (its revelation and read-aloud lines in the
 * scene's settings), and each clue a Clue item in a folder for its scene. The
 * adventure's journal keeps the book's text and links them. This reads them
 * back as the typed scenes the scene screen and the clue board use, and
 * writes them on import.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { CLUE, clueName, clueOf, finderName } from "./clue.mjs";
import { edgesOf, mapSvg } from "../importer/scene-map.mjs";
import { fieldsOf, itemFields, Keeper } from "../importer/keep.mjs";
import { asksFrom } from "../rules/group-ask-math.mjs";
import { beatsOf, inPlace, listOf, waysIn } from "./beats.mjs";
import { montagePick, partsFrom } from "./montage-math.mjs";
import { isTitle, kindOf, kindsOf, links, questionsOf, tidy } from "./scene-flag.mjs";
import { kindHtml, linksHtml, montageHtml, numberHtml, startsHtml } from "./scene-parts.mjs";
import { peopleIn } from "./who.mjs";
import { esc, words } from "../text.mjs";

const t = words("Scene");

/**
 * @typedef {object} SceneFlag what a Foundry Scene holds of its adventure scene
 * @property {string} journal the adventure journal's id
 * @property {string} book the book's id
 * @property {number|string} n the scene's number in the book
 * @property {number|string} from its first page
 * @property {string} page the journal page it is told on
 * @property {string} [revelation] what the scene reveals, for the GM
 * @property {import("./beats.mjs").Beat[]|Record<string, import("./beats.mjs").Beat>} sections the scene's beats, in the book's order
 * @property {import("./ways.mjs").Way[]|Record<string, import("./ways.mjs").Way>} [ways] the paths between its places
 * @property {{text: string, speaker: string, key?: string}[]|Record<string, {text: string, speaker: string, key?: string}>|undefined} readaloud lines read aloud; the scene's settings save them keyed by place
 * @property {number[]} outs the scenes it leads to
 * @property {number[]} [ins] the scenes that lead to it
 * @property {boolean} [leads] whether its links were given, by the book or by hand; without them the map links it in book order
 * @property {string} [starts] what starts a scene no lead goes to, for the GM
 * @property {string} kind its type, shown on the map and the scene screen
 * @property {string} [montage] the kind of montage the whole scene is told as: a key of the montage table, "custom" for its own parts, empty for none
 * @property {import("./montage-math.mjs").Part[]} [montageParts] the parts of its own
 * @property {import("./scene-flag.mjs").Question[]} [start] the title scene's questions (scene 0 only)
 */

/** An adventure's key in the table's progress: the import's, or its journal's own id. */
export const idOf = (/** @type {any} */ journal) => String(journal?.getFlag(MODULE_ID, "import")?.id ?? journal?.id);

/** @returns {any[]} the imported adventures: journals whose scenes are Scenes */
export const adventures = () => (game.journal?.contents ?? []).filter((/** @type {any} */ j) => j.getFlag(MODULE_ID, "adventure"));

/**
 * An adventure's scenes as Scenes, in the book's order.
 * @param {any} journal
 * @returns {any[]}
 */
export const sceneDocs = (journal) =>
  (game.scenes?.contents ?? [])
    .filter((/** @type {any} */ s) => s.getFlag(MODULE_ID, "adventure")?.journal === journal?.id)
    .sort((/** @type {any} */ a, /** @type {any} */ b) => Number(a.getFlag(MODULE_ID, "adventure").n) - Number(b.getFlag(MODULE_ID, "adventure").n));

/**
 * The adventure's typed scenes, read from its Scenes and Clue items: a clue
 * the GM deleted is gone, one they edited reads edited.
 * @param {any} journal
 * @returns {any[]}
 */
export function scenesOf(journal) {
  if (!journal) return [];
  const book = String(journal.getFlag(MODULE_ID, "adventure"));
  /** @type {Map<string, any>} */
  const clues = new Map();
  for (const item of /** @type {any[]} */ (game.items?.contents ?? [])) if (item.type === CLUE && item.system.book === book) clues.set(String(item.system.key || item.id), item);
  return sceneDocs(journal).map((scene) => {
    const a = /** @type {SceneFlag} */ (scene.getFlag(MODULE_ID, "adventure"));
    const lines = Array.isArray(a.readaloud) ? a.readaloud : Object.values(a.readaloud ?? {});
    const people = peopleIn(scene);
    return {
      n: Number(a.n),
      title: String(scene.name),
      from: Number(a.from),
      // the Scene's own journal page, which its settings choose; the import sets both
      page: String(scene.journalEntryPage || a.page || ""),
      scene: String(scene.id),
      ...(a.revelation ? { revelation: a.revelation } : {}),
      sections: beatsOf(a).map((x) => ({ id: x.id, title: x.title, note: x.note ?? "", place: Boolean(x.place), montage: x.montage ?? "", montageParts: x.montageParts ?? [], either: Boolean(x.either), out: Boolean(x.out), asks: x.asks ?? [], n: x.n ?? "", holds: x.holds ?? [], spot: x.spot ?? null, clues: x.out ? [] : x.clues.map((k) => clues.get(k)).filter(Boolean).map(clueOf) })),
      ways: waysIn(a),
      readaloud: lines.filter((l) => l.text),
      // whoever stands on the Scene: its people, and those of them who are foes
      cast: people.filter((p) => !p.foe).map((p) => p.uuid),
      foes: people.filter((p) => p.foe).map((p) => p.uuid),
      outs: links(a.outs),
      ins: links(a.ins),
      leads: a.leads !== false,
      kind: kindOf(a.kind),
      starts: kindOf(a.starts),
      montage: montagePick(a.montage),
      montageParts: partsFrom(a.montageParts),
      // the questions for the table, and what it answered: the title scene shows its own on the stage
      titled: isTitle(a),
      questions: questionsOf(a.start),
    };
  });
}

/**
 * A folder for a book's documents of one type, made once.
 * @param {string} type
 * @param {string} book
 * @param {string} name
 * @param {{scene?: number, parent?: any, kind?: string}} [at] a folder for one scene, inside the book's; the kind tells apart a book's folders of one type, such as its clues and its foe specials
 * @returns {Promise<any>}
 */
export async function folderFor(type, book, name, at = {}) {
  const found = game.folders?.find((/** @type {any} */ f) => f.type === type && f.getFlag(MODULE_ID, "book") === book && (f.getFlag(MODULE_ID, "scene") ?? null) === (at.scene ?? null) && (f.getFlag(MODULE_ID, "kind") ?? null) === (at.kind ?? null));
  if (found) return found;
  return foundry.documents.Folder.create(/** @type {any} */ ({ name, type, folder: at.parent?.id ?? null, flags: { [MODULE_ID]: { book, ...(at.scene != null ? { scene: at.scene } : {}), ...(at.kind ? { kind: at.kind } : {}) } } }));
}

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
 * @param {import("./beats.mjs").Beat|undefined} was the same beat as the Scene had it: the ending picked, its spot, what the GM put in it and a montage's own parts stay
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
  /** @type {Map<string, any>} */
  const items = new Map();
  for (const item of /** @type {any[]} */ (game.items?.contents ?? [])) if (item.type === CLUE && item.system.book === book.id) items.set(String(item.system.key), item);
  /** @type {import("../importer/keep.mjs").Entry[]} */
  const clueEntries = [];
  /** @type {import("../importer/keep.mjs").Entry[]} */
  const sceneEntries = [];
  for (const s of typed) {
    const clueFolder = await folderFor("Item", book.id, s.title, { scene: s.n, parent: clueRoot, kind: "clues" });
    for (const c of s.sections.flatMap((/** @type {any} */ x) => x.clues).filter((/** @type {any} */ x) => !skip.has(`clue:${x.id}`))) {
      const system = clueSystem(c, s.n, book.id);
      const name = clueName(c, finderName);
      const known = items.get(c.id);
      const item = known ?? (await foundry.documents.Item.create(/** @type {any} */ ({ name, type: CLUE, folder: clueFolder.id, system, ownership: { default: 0 } })));
      items.set(c.id, item);
      clueEntries.push({ doc: item, made: !known, fields: itemFields(name, system) });
    }
    if (skip.has(`scene:${s.n}`)) continue;
    const was = had.get(s.n);
    const flag = { journal: journal.id, book: book.id, ...flagFor(s, was?.getFlag(MODULE_ID, "adventure")) };
    // a scene of the story, not a map: off the navigation bar, for the GM, and seen whole by the players, with no token of their own needed (the GM can turn vision on in its settings)
    const scene = was ?? (await foundry.documents.Scene.create(/** @type {any} */ ({ name: s.title, tokenVision: false, folder: folder.id, navigation: false, ownership: { default: 0 }, journal: journal.id, journalEntryPage: s.page || null, flags: { [MODULE_ID]: { adventure: flag } } })));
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
 * @returns {import("../importer/keep.mjs").Field[]}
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

/**
 * The scene's own settings show its revelation and read-aloud lines, for the
 * GM to edit where the import put them.
 * @param {any} app
 * @param {HTMLElement} element
 */
function sceneFields(app, element) {
  const scene = app.document;
  const a = /** @type {SceneFlag|undefined} */ (scene?.getFlag(MODULE_ID, "adventure"));
  if (!a || element.querySelector(".sots-scene-fields")) return;
  const lines = listOf(a.readaloud);
  // who may speak a line: whoever is in the scene, and whoever a line already names
  const cast = [...new Set([...peopleIn(scene).map((p) => p.uuid), ...lines.map((l) => l.speaker).filter(Boolean)])];
  const people = cast.map((uuid) => ({ uuid, name: String(/** @type {any} */ (foundry.utils.fromUuidSync(uuid, { strict: false }))?.name ?? t("Missing")) }));
  const set = document.createElement("fieldset");
  set.className = "sots-extras sots-scene-fields";
  const { all, others } = besides(a);
  set.innerHTML = `<legend>${esc(t("Adventure"))}</legend>
    ${numberHtml(Number(a.n))}${kindHtml(kindOf(a.kind), kindsOf(all), `sots-kinds-${scene.id}`)}${startsHtml(kindOf(a.starts))}${montageHtml(montagePick(a.montage))}${linksHtml({ outs: links(a.outs), ins: links(a.ins) }, others)}
    <div class="form-group stacked"><label>${esc(t("Revelation"))}</label><textarea name="flags.${MODULE_ID}.adventure.revelation" rows="3">${esc(a.revelation ?? "")}</textarea></div>
    <ol class="sots-scene-lines">${lines.map((l, i) => lineRow(l, i, people)).join("")}</ol>
    <button type="button" data-sots-line="add"><i class="fa-solid fa-plus"></i> ${esc(t("AddLine"))}</button>
    <input type="hidden" name="flags.${MODULE_ID}.adventure.linesShown" value="1">`;
  const list = /** @type {HTMLElement} */ (set.querySelector(".sots-scene-lines"));
  set.addEventListener("click", (event) => {
    const button = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (event.target).closest("[data-sots-line]"));
    if (!button) return;
    if (button.dataset.sotsLine === "add") list.insertAdjacentHTML("beforeend", lineRow({ text: "", speaker: "", key: foundry.utils.randomID() }, list.children.length, people));
    else button.closest("li")?.remove();
    // the form saves the lines in order, by their place
    inPlace(list, "readaloud");
    app.setPosition?.({ height: "auto" });
  });
  const basics = element.querySelector('.tab[data-tab="basics"]') ?? element.querySelector("form .window-content, form") ?? element;
  basics.append(set);
}

/**
 * One read-aloud line in the scene's settings: its words, who speaks it
 * (the narrator when no one), and a button to remove it.
 * @param {{text: string, speaker?: string, key?: string}} l
 * @param {number} i
 * @param {{uuid: string, name: string}[]} people
 * @returns {string}
 */
function lineRow(l, i, people) {
  const at = `flags.${MODULE_ID}.adventure.readaloud.${i}`;
  const options = [{ uuid: "", name: t("Narrator") }, ...people].map((p) => `<option value="${esc(p.uuid)}" ${p.uuid === (l.speaker ?? "") ? "selected" : ""}>${esc(p.name)}</option>`).join("");
  return `<li class="sots-scene-line">
    <div class="form-group"><label>${esc(t("Speaker"))}</label><select name="${at}.speaker">${options}</select><button type="button" class="icon fa-solid fa-trash" data-sots-line="remove" aria-label="${esc(t("RemoveLine"))}"></button></div>
    <div class="form-group stacked"><label>${esc(t("ReadAloud"))}</label><textarea name="${at}.text" rows="3">${esc(l.text)}</textarea></div>
    <input type="hidden" name="${at}.key" value="${esc(l.key ?? "")}">
  </li>`;
}

/**
 * The adventure's scene map, drawn from its Scenes as they are now: a
 * picture of the plot, redrawn when a link changes.
 * @param {any} journal
 * @returns {string}
 */
export function liveMap(journal) {
  const scenes = scenesOf(journal);
  const book = game.i18n?.format("SOTS-EXTRAS.Scene.Map", { book: String(journal.name) }) ?? "";
  return mapSvg(scenes, edgesOf(scenes), { solid: t("MapSolid"), faded: t("MapFaded"), dashed: t("MapDashed"), waiting: t("MapWaiting"), starts: t("Starts") }, book);
}

/**
 * Puts the live map on the journal's map page.
 * @param {any} app
 * @param {HTMLElement} element
 */
function drawMap(app, element) {
  const page = app.document;
  if (!page?.getFlag?.(MODULE_ID, "sceneMap")) return;
  const journal = page.parent;
  const host = element.querySelector(".journal-page-content") ?? element;
  host.querySelector(".sots-scene-map")?.remove();
  const box = document.createElement("div");
  box.className = "sots-extras sots-scene-map";
  box.innerHTML = liveMap(journal);
  host.prepend(box);
}

export function registerScenes() {
  // every write of a scene's links or type stores them as data, whoever makes it
  Hooks.on("preUpdateScene", (/** @type {any} */ scene, /** @type {any} */ change) => {
    const before = scene.getFlag(MODULE_ID, "adventure") ?? {};
    const flags = change.flags?.[MODULE_ID];
    // the settings send the lines by place: they become the whole list, so a removed line is gone
    if (flags?.adventure && "linesShown" in flags.adventure) {
      delete flags.adventure.linesShown;
      flags.adventure.readaloud = listOf(flags.adventure.readaloud).map((/** @type {any} */ l) => ({ text: String(l?.text ?? ""), speaker: String(l?.speaker ?? ""), key: String(l?.key ?? "") || foundry.utils.randomID() }));
    }
    if (flags) tidy(flags, before);
    // an update by path, `flags.sots-extras.adventure.outs`, tidied the same way
    const prefix = `flags.${MODULE_ID}.`;
    const paths = Object.fromEntries(Object.keys(change).filter((k) => k.startsWith(prefix)).map((k) => [k.slice(prefix.length), change[k]]));
    if (Object.keys(paths).length) for (const [k, v] of Object.entries(tidy(paths, before))) change[prefix + k] = v;
  });
  Hooks.on("renderSceneConfig", (/** @type {any} */ app, /** @type {HTMLElement} */ element) => {
    sceneFields(app, element);
  });
  Hooks.on("renderJournalEntryPageSheet", (/** @type {any} */ app, /** @type {HTMLElement} */ element) => {
    drawMap(app, element);
  });
  // a scene's links or name changed: open journals of its adventure redraw
  Hooks.on("updateScene", (/** @type {any} */ scene) => {
    const journal = scene.getFlag(MODULE_ID, "adventure")?.journal;
    if (!journal) return;
    for (const app of foundry.applications.instances.values()) if (/** @type {any} */ (app).document?.id === journal) void (/** @type {any} */ (app).render());
  });
}

/**
 * Every scene of the adventure a scene is in, and the others by number and title, for its links.
 * @param {any} a the scene's flag
 */
export function besides(a) {
  const all = scenesOf(game.journal?.get(a.journal));
  const others = all.filter((x) => x.n !== Number(a.n)).map((x) => ({ n: x.n, title: x.title }));
  return { all, others };
}
