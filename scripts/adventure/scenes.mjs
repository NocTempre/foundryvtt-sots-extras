/**
 * An imported adventure lives in documents the GM can open and edit: each of
 * its scenes is a Foundry Scene (its revelation and read-aloud lines in the
 * scene's settings), and each clue a Clue item in a folder for its scene. The
 * adventure's journal keeps the book's text and links them. This reads them
 * back as the typed scenes the scene screen and the Leads journal use, and
 * writes them on import.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { CLUE, clueName, clueOf, finderName } from "./clue.mjs";
import { edgesOf, mapSvg } from "../importer/adventure.mjs";
import { beatsOf, listOf } from "./beats.mjs";
import { isTitle, kindOf, kindsOf, links, questionsOf, tidy } from "./scene-flag.mjs";
import { kindHtml, linksHtml, numberHtml, opener } from "./scene-parts.mjs";

/**
 * @param {string} key
 * @param {Record<string, string>} [data]
 */
const t = (key, data) => (data ? game.i18n?.format(`SOTS-EXTRAS.Scene.${key}`, data) : game.i18n?.localize(`SOTS-EXTRAS.Scene.${key}`)) ?? key;

/**
 * @typedef {object} SceneFlag what a Foundry Scene holds of its adventure scene
 * @property {string} journal the adventure journal's id
 * @property {string} book the book's id
 * @property {number} n the scene's number in the book
 * @property {number} from its first page
 * @property {string} page the journal page it is told on
 * @property {string} [revelation] what the scene reveals, for the GM
 * @property {import("./beats.mjs").Beat[]|Record<string, import("./beats.mjs").Beat>} sections the scene's beats, in the book's order
 * @property {{text: string, speaker: string, key?: string}[]|Record<string, {text: string, speaker: string, key?: string}>} readaloud lines read aloud; the scene's settings save them keyed by place
 * @property {string[]} cast the people's actor uuids
 * @property {any[]} foes the foes it brings
 * @property {number[]} outs the scenes it leads to
 * @property {number[]} [ins] the scenes that lead to it
 * @property {boolean} [leads] whether its links were given, by the book or by hand; without them the map links it in book order
 * @property {string} kind its type, shown on the map and the scene screen
 * @property {import("./scene-flag.mjs").Question[]} [start] the title scene's questions (scene 0 only)
 */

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
    return {
      n: Number(a.n),
      title: String(scene.name),
      from: Number(a.from),
      // the Scene's own journal page, which its settings choose; the import sets both
      page: String(scene.journalEntryPage || a.page || ""),
      scene: String(scene.id),
      ...(a.revelation ? { revelation: String(a.revelation) } : {}),
      sections: beatsOf(a).map((x) => ({ id: x.id, title: x.title, note: x.note ?? "", place: Boolean(x.place), clues: x.clues.map((k) => clues.get(k)).filter(Boolean).map(clueOf) })),
      readaloud: lines.filter((l) => l?.text),
      cast: a.cast ?? [],
      foes: a.foes ?? [],
      outs: links(a.outs),
      ins: links(a.ins),
      leads: a.leads !== false,
      kind: kindOf(a.kind),
      // the title scene's questions for the table, and what it answered
      ...(isTitle(a) ? { start: questionsOf(a.start) } : {}),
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
 * Writes the typed scenes as Scenes and their clues as Clue items. A second
 * import corrects the book's values in place and keeps what play and the GM
 * added: a scene or clue left unchecked in the review stays as it is.
 * @param {{id: string, label: string}} book
 * @param {any} journal
 * @param {any[]} typed the scenes as the importer read them
 * @param {Set<string>} skip review keys left unchecked: `scene:<n>`, `clue:<key>`
 */
export async function writeScenes(book, journal, typed, skip) {
  await journal.setFlag(MODULE_ID, "adventure", book.id);
  const folder = await folderFor("Scene", book.id, t("Folder", { book: book.label }));
  const clueRoot = await folderFor("Item", book.id, game.i18n?.format("SOTS-EXTRAS.Clue.Folder", { book: book.label }) ?? book.label, { kind: "clues" });
  const had = new Map(sceneDocs(journal).map((s) => [Number(s.getFlag(MODULE_ID, "adventure").n), s]));
  /** @type {Map<string, any>} */
  const items = new Map();
  for (const item of /** @type {any[]} */ (game.items?.contents ?? [])) if (item.type === CLUE && item.system.book === book.id) items.set(String(item.system.key), item);
  for (const s of typed) {
    const clueFolder = await folderFor("Item", book.id, s.title, { scene: s.n, parent: clueRoot, kind: "clues" });
    for (const x of s.sections) {
      for (const c of x.clues) {
        if (skip.has(`clue:${c.id}`)) continue;
        const system = { key: c.id, book: book.id, scene: s.n, text: c.text, gm: c.gm ?? "", note: c.note ?? "", abilities: c.abilities, allegiances: c.allegiances, unlinked: c.unlinked ?? [], general: c.general, core: c.core, together: c.together, after: c.after ?? "" };
        const name = clueName(c, finderName);
        const known = items.get(c.id);
        if (known) await known.update({ name, system });
        else items.set(c.id, await foundry.documents.Item.create(/** @type {any} */ ({ name, type: CLUE, folder: clueFolder.id, system, ownership: { default: 0 } })));
      }
    }
    if (skip.has(`scene:${s.n}`)) continue;
    const was = had.get(s.n);
    const before = /** @type {SceneFlag|undefined} */ (was?.getFlag(MODULE_ID, "adventure"));
    /** @type {SceneFlag} */
    const flag = {
      journal: journal.id,
      book: book.id,
      n: s.n,
      from: s.from,
      page: s.page,
      ...(s.revelation ? { revelation: s.revelation } : {}),
      // each beat's id stays the same on a second import: the book's order numbers it
      sections: s.sections.map((/** @type {any} */ x, /** @type {number} */ i) => ({ id: `b${i + 1}`, title: x.title, clues: x.clues.map((/** @type {any} */ c) => c.id), note: String(x.note ?? ""), ...(x.place ? { place: true } : {}) })),
      readaloud: s.readaloud,
      cast: s.cast,
      foes: s.foes,
      outs: s.outs,
      ins: s.ins ?? [],
      leads: Boolean(s.leads),
      kind: s.kind,
    };
    // a line left unchecked keeps what the last import gave it
    const old = before ? (Array.isArray(before.readaloud) ? before.readaloud : Object.values(before.readaloud ?? {})) : [];
    // and a line the GM added by hand stays, after the book's
    flag.readaloud = [...s.readaloud.map((/** @type {any} */ l) => (l.kept ? old.find((o) => o.key === l.key) : l)).filter(Boolean), ...old.filter((o) => o?.text && !s.readaloud.some((/** @type {any} */ l) => l.key === o.key))];
    if (was) {
      await was.unsetFlag(MODULE_ID, "adventure");
      await was.update({ name: s.title, journal: journal.id, journalEntryPage: s.page || null, [`flags.${MODULE_ID}.adventure`]: flag });
    } else {
      // a scene of the story, not a map: off the navigation bar, for the GM, and seen whole by the players, with no token of their own needed (the GM can turn vision on in its settings)
      await foundry.documents.Scene.create(/** @type {any} */ ({ name: s.title, tokenVision: false, folder: folder.id, navigation: false, ownership: { default: 0 }, journal: journal.id, journalEntryPage: s.page || null, flags: { [MODULE_ID]: { adventure: flag } } }));
    }
  }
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
  const esc = (/** @type {string} */ s) => foundry.utils.escapeHTML(String(s ?? ""));
  const lines = listOf(a.readaloud);
  // who may speak a line: the scene's cast, and whoever a line already names
  const cast = [...new Set([...(a.cast ?? []), ...lines.map((l) => String(l?.speaker ?? "")).filter(Boolean)])];
  const people = cast.map((uuid) => ({ uuid, name: String(/** @type {any} */ (foundry.utils.fromUuidSync(uuid, { strict: false }))?.name ?? t("Missing")) }));
  const set = document.createElement("fieldset");
  set.className = "sots-extras sots-scene-fields";
  const all = scenesOf(game.journal?.get(a.journal));
  const others = all.filter((x) => x.n !== Number(a.n)).map((x) => ({ n: x.n, title: x.title }));
  set.innerHTML = `<legend>${esc(t("Adventure"))}</legend>
    ${numberHtml(Number(a.n))}${kindHtml(kindOf(a.kind), kindsOf(all), `sots-kinds-${scene.id}`)}${linksHtml({ outs: links(a.outs), ins: links(a.ins) }, others)}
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
    [...list.children].forEach((li, i) => {
      for (const f of li.querySelectorAll("[name]")) f.setAttribute("name", String(f.getAttribute("name")).replace(/\.readaloud\.\d+\./, `.readaloud.${i}.`));
    });
    app.setPosition?.({ height: "auto" });
  });
  const basics = element.querySelector('.tab[data-tab="basics"]') ?? element.querySelector("form .window-content, form") ?? element;
  basics.append(set);
}

/**
 * One read-aloud line in the scene's settings: its words, who speaks it
 * (the narrator when no one), and a button to remove it.
 * @param {{text: string, speaker: string, key?: string}} l
 * @param {number} i
 * @param {{uuid: string, name: string}[]} people
 * @returns {string}
 */
function lineRow(l, i, people) {
  const esc = (/** @type {string} */ s) => foundry.utils.escapeHTML(String(s ?? ""));
  const at = `flags.${MODULE_ID}.adventure.readaloud.${i}`;
  const options = [{ uuid: "", name: t("Narrator") }, ...people].map((p) => `<option value="${esc(p.uuid)}" ${p.uuid === (l.speaker ?? "") ? "selected" : ""}>${esc(p.name)}</option>`).join("");
  return `<li class="sots-scene-line">
    <div class="form-group"><label>${esc(t("Speaker"))}</label><select name="${at}.speaker">${options}</select><button type="button" class="icon fa-solid fa-trash" data-sots-line="remove" aria-label="${esc(t("RemoveLine"))}"></button></div>
    <div class="form-group stacked"><label>${esc(t("ReadAloud"))}</label><textarea name="${at}.text" rows="3">${esc(l.text)}</textarea></div>
    <input type="hidden" name="${at}.key" value="${esc(l.key ?? "")}">
  </li>`;
}

/**
 * The adventure's scene map, drawn from its Scenes as they are now: each
 * box opens its Scene, and a changed link redraws it.
 * @param {any} journal
 * @returns {string}
 */
export function liveMap(journal) {
  const scenes = scenesOf(journal);
  const book = game.i18n?.format("SOTS-EXTRAS.Scene.Map", { book: String(journal.name) }) ?? "";
  return mapSvg(scenes, edgesOf(scenes), { solid: t("MapSolid"), faded: t("MapFaded"), dashed: t("MapDashed") }, book);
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
  const byN = new Map(sceneDocs(journal).map((x) => [Number(x.getFlag(MODULE_ID, "adventure").n), x]));
  for (const g of box.querySelectorAll("[data-sots-scene]")) {
    const scene = byN.get(Number(g.getAttribute("data-sots-scene")));
    if (!scene || !game.user?.isGM) continue;
    g.setAttribute("role", "button");
    g.setAttribute("tabindex", "0");
    g.setAttribute("aria-label", t("Open", { n: g.getAttribute("data-sots-scene") ?? "" }));
    const open = () => opener.open(scene);
    g.addEventListener("click", open);
    g.addEventListener("keydown", (/** @type {Event} */ e) => {
      if (/** @type {KeyboardEvent} */ (e).key === "Enter") open();
    });
  }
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
  Hooks.on("renderSceneConfig", (/** @type {any} */ app, /** @type {HTMLElement} */ element) => sceneFields(app, element));
  Hooks.on("renderJournalEntryPageSheet", (/** @type {any} */ app, /** @type {HTMLElement} */ element) => drawMap(app, element));
  // a scene's links or name changed: open journals of its adventure redraw
  Hooks.on("updateScene", (/** @type {any} */ scene) => {
    const journal = scene.getFlag(MODULE_ID, "adventure")?.journal;
    if (!journal) return;
    for (const app of foundry.applications.instances.values()) if (/** @type {any} */ (app).document?.id === journal) void (/** @type {any} */ (app).render());
  });
}
