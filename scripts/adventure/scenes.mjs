/**
 * An imported adventure lives in documents the GM can open and edit: each of
 * its scenes is a Foundry Scene (its revelation and read-aloud lines in the
 * scene's settings), and each clue a Clue item in a folder for its scene. The
 * adventure's journal keeps the book's text and links them. This reads them
 * back as the typed scenes the scene screen and the clue board use; the
 * importer writes them (importer/scene-write.mjs).
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { clueOf, cluesOf, keyOf } from "./clue.mjs";
import { edgesOf, mapSvg } from "./scene-map.mjs";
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
  const clues = new Map(cluesOf(book).map((item) => [keyOf(item), item]));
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
  return (await foldersFor(type, book, [{ name, ...at }]))[0];
}

/**
 * Several folders for a book's documents of one type, those not there yet made in one save.
 * @param {string} type
 * @param {string} book
 * @param {{name: string, scene?: number, parent?: any, kind?: string}[]} list
 * @returns {Promise<any[]>} in the order of the list
 */
export async function foldersFor(type, book, list) {
  const find = (/** @type {{scene?: number, kind?: string}} */ at) => game.folders?.find((/** @type {any} */ f) => f.type === type && f.getFlag(MODULE_ID, "book") === book && (f.getFlag(MODULE_ID, "scene") ?? null) === (at.scene ?? null) && (f.getFlag(MODULE_ID, "kind") ?? null) === (at.kind ?? null));
  const fresh = list.filter((at) => !find(at)).map(({ name, scene, parent, kind }) => ({ name, type, folder: parent?.id ?? null, flags: { [MODULE_ID]: { book, ...(scene != null ? { scene } : {}), ...(kind ? { kind } : {}) } } }));
  if (fresh.length) await foundry.documents.Folder.createDocuments(/** @type {any} */ (fresh));
  return list.map(find);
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
