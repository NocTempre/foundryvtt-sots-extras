/**
 * Editing an adventure scene by hand: its number, type and links, the clues
 * found in it, and the people and foes it brings, each list a drop target.
 * The scene screen draws these as its Scene pane and the Scene's settings
 * carry them too; both read the Scene's flag and the Clue items and write
 * straight back, keeping nothing of their own. A scene not yet in an
 * adventure can join one from its settings, and a journal can be made an
 * adventure, so a GM can build by hand anything the import builds.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { CLUE } from "./clue.mjs";
import { adventures, folderFor, sceneDocs, scenesOf } from "./scenes.mjs";
import { beatsOf } from "./beats.mjs";
import { findersOf } from "./found.mjs";
import { kindOf, kindsOf, links, withClue, withoutClue } from "./scene-flag.mjs";
import { adoptHtml, FLAG, linksHtml, listHtml, numberHtml, opener } from "./scene-parts.mjs";
import { newTitle } from "./title.mjs";

/**
 * @param {string} key
 * @param {Record<string, string>} [data]
 */
const t = (key, data) => (data ? game.i18n?.format(`SOTS-EXTRAS.Scene.${key}`, data) : game.i18n?.localize(`SOTS-EXTRAS.Scene.${key}`)) ?? key;

/** @param {unknown} s */
const esc = (s) => foundry.utils.escapeHTML(String(s ?? ""));

/**
 * @param {any} scene
 * @returns {any} its adventure flag, or undefined for a Scene of no adventure
 */
const flagOf = (scene) => scene?.getFlag(MODULE_ID, "adventure");

/**
 * The clues found in a scene: its book's Clue items that name its number, in
 * the order its sections list them.
 * @param {any} a the scene's flag
 * @returns {any[]}
 */
function cluesIn(a) {
  const order = beatsOf(a).flatMap((s) => s.clues);
  const at = (/** @type {any} */ item) => {
    const i = order.indexOf(String(item.system.key || item.id));
    return i < 0 ? Infinity : i;
  };
  return (game.items?.contents ?? []).filter((/** @type {any} */ i) => i.type === CLUE && i.system.book === a.book && i.system.scene === Number(a.n)).sort((/** @type {any} */ x, /** @type {any} */ y) => at(x) - at(y));
}

/**
 * The scene's lists as rows.
 * @param {any} a the scene's flag
 */
function rowsOf(a) {
  const actor = (/** @type {string} */ uuid) => ({ uuid, name: /** @type {any} */ (foundry.utils).fromUuidSync(uuid)?.name ?? uuid });
  return {
    clues: cluesIn(a).map((c) => {
      const found = findersOf(c).map((f) => String(f.name));
      const who = found.length ? t("FoundBy", { names: found.join(", ") }) : t("NotFound");
      const beat = beatsOf(a).find((b) => b.clues.includes(String(c.system.key || c.id)))?.title ?? "";
      return { uuid: String(c.uuid), name: String(c.name), tag: [beat, c.system.core ? t("Core") : "", who].filter(Boolean).join(" · ") };
    }),
    cast: (a.cast ?? []).map(actor),
    foes: (a.foes ?? []).map(actor),
  };
}

/**
 * The scene's clue folder, made once, inside its book's.
 * @param {any} scene
 * @param {any} a its flag
 */
async function clueFolder(scene, a) {
  const label = String(game.journal?.get(a.journal)?.name ?? a.book);
  const root = await folderFor("Item", a.book, game.i18n?.format("SOTS-EXTRAS.Clue.Folder", { book: label }) ?? label, { kind: "clues" });
  return { root, scene: await folderFor("Item", a.book, String(scene.name), { scene: Number(a.n), parent: root, kind: "clues" }) };
}

/**
 * A Clue item found in this scene from now on.
 * @param {any} scene
 * @param {any} item
 */
async function assignClue(scene, item) {
  const a = flagOf(scene);
  if (!a || item?.type !== CLUE) return;
  const system = { book: a.book, scene: Number(a.n) };
  // one from a compendium stays there: the scene takes a copy
  if (item.pack) {
    const { scene: folder } = await clueFolder(scene, a);
    const copy = game.items?.fromCompendium(item);
    const made = /** @type {any} */ (await foundry.documents.Item.create(/** @type {any} */ ({ ...copy, system: { ...copy?.system, ...system }, folder: folder.id, ownership: { default: 0 } })));
    await followClue(made);
  } else await item.update({ system });
}

/**
 * A clue taken out of its scene: it stays in the book, in no scene.
 * @param {any} item
 */
async function releaseClue(item) {
  if (item?.type === CLUE) await item.update({ system: { scene: null } });
}

/**
 * A clue's scene changed, here or on its sheet: the scene screen's sections
 * and the clue's folder follow, so the clue is found where its item says.
 * @param {any} item
 */
async function followClue(item) {
  const key = String(item.system.key || item.id);
  const now = item.system.scene;
  /** @type {any} */
  let home = null;
  for (const scene of /** @type {any[]} */ (game.scenes?.contents ?? [])) {
    const a = flagOf(scene);
    if (!a || a.book !== item.system.book) continue;
    const sections = beatsOf(a);
    const n = Number(a.n);
    const has = sections.some((s) => s.clues.includes(key));
    if (n === now) home = scene;
    if (n === now && !has) await scene.setFlag(MODULE_ID, "adventure.sections", withClue(sections, key, "", String(scene.name), () => foundry.utils.randomID()));
    else if (n !== now && has) await scene.setFlag(MODULE_ID, "adventure.sections", withoutClue(sections, key));
  }
  const any = home ?? (game.scenes?.contents ?? []).find((/** @type {any} */ s) => flagOf(s)?.book === item.system.book);
  if (!any) return;
  const folders = await clueFolder(any, flagOf(any));
  const folder = home ? folders.scene : folders.root;
  if (item.folder?.id !== folder.id) await item.update({ folder: folder.id });
}

/**
 * A document dropped on one of the scene's lists joins it.
 * @param {any} scene
 * @param {string} what the list
 * @param {DragEvent} event
 */
async function onDrop(scene, what, event) {
  const data = /** @type {any} */ (foundry.applications.ux.TextEditor.implementation.getDragEventData(event));
  const doc = data?.uuid ? /** @type {any} */ (await foundry.utils.fromUuid(data.uuid)) : null;
  if (!doc) return;
  if (what === "clues") return assignClue(scene, doc);
  if (doc.documentName !== "Actor") return;
  const a = flagOf(scene);
  const list = [...(a?.[what] ?? [])];
  if (!list.includes(doc.uuid)) await scene.setFlag(MODULE_ID, `adventure.${what}`, [...list, doc.uuid]);
}

/**
 * A row's remove button: a clue leaves the scene, a person or foe leaves its list.
 * @param {any} scene
 * @param {string} what
 * @param {string} uuid
 */
async function onRemove(scene, what, uuid) {
  if (what === "clues") return releaseClue(await foundry.utils.fromUuid(uuid));
  const a = flagOf(scene);
  await scene.setFlag(MODULE_ID, `adventure.${what}`, (a?.[what] ?? []).filter((/** @type {string} */ u) => u !== uuid));
}

/**
 * The lists' buttons and drop targets, wherever the controls are drawn; with
 * `live`, outside a form, each field also writes its value when it changes.
 * @param {HTMLElement} root
 * @param {any} scene
 * @param {boolean} [live]
 */
export function wire(root, scene, live = false) {
  if (live) {
    for (const field of /** @type {NodeListOf<HTMLInputElement>} */ (root.querySelectorAll(`[name^="${FLAG}."]`))) {
      field.addEventListener("change", () => void scene.update({ [field.name]: field.value }));
    }
  }
  for (const b of root.querySelectorAll("[data-sots-copy]")) {
    b.addEventListener("click", () => void game.clipboard?.copyPlainText(String(b.getAttribute("data-sots-copy"))));
  }
  for (const a of root.querySelectorAll("[data-sots-open]")) {
    a.addEventListener("click", () => void (/** @type {any} */ (foundry.utils).fromUuidSync(String(a.getAttribute("data-sots-open")))?.sheet?.render({ force: true })));
  }
  for (const b of root.querySelectorAll("[data-sots-remove]")) {
    b.addEventListener("click", () => void onRemove(scene, String(b.getAttribute("data-sots-remove")), String(b.getAttribute("data-uuid"))));
  }
  for (const zone of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll("[data-sots-drop]"))) {
    zone.addEventListener("dragover", (e) => {
      e.preventDefault();
      zone.classList.add("is-over");
    });
    zone.addEventListener("dragleave", () => zone.classList.remove("is-over"));
    zone.addEventListener("drop", (e) => {
      e.preventDefault();
      e.stopPropagation();
      zone.classList.remove("is-over");
      void onDrop(scene, String(zone.dataset.sotsDrop), e);
    });
  }
}

/**
 * The scene's lists as HTML.
 * @param {any} a its flag
 */
function listsHtml(a) {
  const rows = rowsOf(a);
  return `${listHtml("cast", rows.cast)}${listHtml("foes", rows.foes)}${listHtml("clues", rows.clues)}`;
}

/**
 * The scene screen's own parts for a scene: its number and type in the
 * head, its links beside the Go buttons they make, and its Cast pane of
 * people, foes and clues. Each field writes as soon as it changes.
 * @param {any} scene
 * @returns {{head: string, links: string, pane: string}|null}
 */
export function screenParts(scene) {
  const a = flagOf(scene);
  if (!a) return null;
  const all = scenesOf(game.journal?.get(a.journal));
  const others = all.filter((x) => x.n !== Number(a.n)).map((x) => ({ n: x.n, title: x.title }));
  const list = `sots-kinds-screen-${scene.id}`;
  const head = `<span class="sots-scene-head"><b class="sots-dashboard-n" data-tooltip="${esc(t("Number"))}">${esc(a.n)}</b><input type="text" class="sots-dashboard-kind" name="${FLAG}.kind" value="${esc(kindOf(a.kind))}" list="${list}" placeholder="${esc(t("Kind"))}" aria-label="${esc(t("Kind"))}"><datalist id="${list}">${kindsOf(all).map((k) => `<option value="${esc(k)}"></option>`).join("")}</datalist></span>`;
  const linksPart = `<details class="sots-scene-linkedit"><summary data-tooltip="${esc(t("EditLinks"))}" aria-label="${esc(t("EditLinks"))}"><i class="fa-solid fa-route"></i></summary><div class="sots-scene-linkbox">${linksHtml({ outs: links(a.outs), ins: links(a.ins) }, others)}</div></details>`;
  return { head, links: linksPart, pane: `<div class="sots-scene-edit">${listsHtml(a)}${numberHtml(Number(a.n))}</div>` };
}

/**
 * The Scene's settings: the lists and the window for an adventure scene, a
 * choice of adventure for any other.
 * @param {any} app
 * @param {HTMLElement} element
 */
function extendConfig(app, element) {
  const scene = app.document;
  if (!game.user?.isGM || element.querySelector(".sots-scene-more, .sots-scene-adopt")) return;
  const a = flagOf(scene);
  const basics = element.querySelector('.tab[data-tab="basics"]') ?? element.querySelector("form .window-content, form") ?? element;
  if (!a) {
    const journals = adventures().map((/** @type {any} */ j) => ({ id: String(j.id), name: String(j.name) }));
    if (!journals.length) return;
    basics.insertAdjacentHTML("beforeend", adoptHtml(journals));
    basics.querySelector("[data-sots-adopt]")?.addEventListener("change", (e) => {
      const journal = game.journal?.get(/** @type {HTMLSelectElement} */ (e.target).value);
      if (journal) void adopt(scene, journal).then(() => app.render());
    });
    return;
  }
  const more = document.createElement("fieldset");
  more.className = "sots-extras sots-scene-more";
  more.innerHTML = `<legend>${esc(t("Holds"))}</legend><button type="button" data-sots-screen><i class="fa-solid fa-masks-theater"></i> ${esc(t("OpenScreen"))}</button>${listsHtml(a)}`;
  basics.append(more);
  more.querySelector("[data-sots-screen]")?.addEventListener("click", () => opener.open(scene));
  wire(element, scene);
}

/**
 * A Scene added to an adventure by hand: the next number, no links yet (so
 * the map shows it in order until one is ticked), and the adventure's journal
 * as its notes.
 * @param {any} scene
 * @param {any} journal
 */
async function adopt(scene, journal) {
  const book = String(journal.getFlag(MODULE_ID, "adventure"));
  const n = Math.max(0, ...sceneDocs(journal).map((s) => Number(flagOf(s).n))) + 1;
  await scene.update({ journal: journal.id, [FLAG]: { journal: journal.id, book, n, from: 0, page: "", sections: [], readaloud: [], cast: [], foes: [], outs: [], ins: [], leads: false, kind: "" } });
}

/**
 * A journal made an adventure by hand: its book is the journal, and it gets
 * the scene map page the import would give it.
 * @param {any} journal
 */
async function makeAdventure(journal) {
  await journal.setFlag(MODULE_ID, "adventure", String(journal.id));
  if (journal.pages.some((/** @type {any} */ p) => p.getFlag(MODULE_ID, "sceneMap"))) return;
  const name = game.i18n?.localize("SOTS-EXTRAS.Import.SceneMap") ?? "";
  const text = game.i18n?.localize("SOTS-EXTRAS.Import.MapLive") ?? "";
  await journal.createEmbeddedDocuments("JournalEntryPage", [{ name, type: "text", sort: 0, text: { content: `<p>${esc(text)}</p>` }, flags: { [MODULE_ID]: { sceneMap: true } } }]);
}

/**
 * A scene added to an adventure from the scene screen: "Scene N", off the navigation bar and for the GM, like an imported one.
 * @param {any} journal the adventure's journal
 * @returns {Promise<number>} the new scene's number
 */
export async function newScene(journal) {
  const n = Math.max(0, ...sceneDocs(journal).map((s) => Number(flagOf(s).n))) + 1;
  const scene = await foundry.documents.Scene.create(/** @type {any} */ ({ name: t("NewName", { n: String(n) }), navigation: false, tokenVision: false, ownership: { default: 0 } }));
  await adopt(scene, journal);
  return n;
}

/**
 * An adventure begun from the scene screen: core's own dialog names the journal, which becomes an adventure with its first scene.
 * @returns {Promise<any>} the adventure's journal, or null when the dialog was closed
 */
export async function newAdventure() {
  const journal = await /** @type {any} */ (foundry.documents.JournalEntry).implementation.createDialog({}, {}, {});
  if (!journal) return null;
  await makeAdventure(journal);
  await newScene(journal);
  // every adventure opens on its title scene, which leads to the scene just made
  await newTitle(journal);
  return journal;
}

/** Redraws the scene screen and any open settings of an adventure scene, after a scene or clue changed. */
function refresh() {
  for (const app of /** @type {any[]} */ ([...foundry.applications.instances.values()])) {
    if (app.id === "sots-extras-dashboard" || (app.document?.documentName === "Scene" && flagOf(app.document))) void app.render();
  }
}

export function registerSceneEdit() {
  Hooks.on("renderSceneConfig", (/** @type {any} */ app, /** @type {HTMLElement} */ element) => extendConfig(app, element));
  // the scene on the scene screen, from its entry in the Scenes sidebar; a left click still views the scene
  Hooks.on("getSceneContextOptions", (/** @type {any} */ _app, /** @type {any[]} */ options) => {
    const sceneOf = (/** @type {HTMLElement} */ li) => game.scenes?.get(String(li.closest("[data-entry-id]")?.getAttribute("data-entry-id")));
    options.push({
      label: "SOTS-EXTRAS.Scene.OpenScreen",
      icon: "fa-solid fa-masks-theater",
      visible: (/** @type {HTMLElement} */ li) => Boolean(game.user?.isGM && flagOf(sceneOf(li))),
      onClick: (/** @type {Event} */ _event, /** @type {HTMLElement} */ li) => opener.open(sceneOf(li)),
    });
  });
  Hooks.on("getJournalEntryContextOptions", (/** @type {any} */ _app, /** @type {any[]} */ options) => {
    const journalOf = (/** @type {HTMLElement} */ li) => /** @type {any} */ (game.journal)?.get(String(li.closest("[data-entry-id]")?.getAttribute("data-entry-id")));
    options.push({
      label: "SOTS-EXTRAS.Scene.MakeAdventure",
      icon: "fa-solid fa-masks-theater",
      visible: (/** @type {HTMLElement} */ li) => Boolean(game.user?.isGM && journalOf(li) && !journalOf(li).getFlag(MODULE_ID, "adventure")),
      onClick: (/** @type {Event} */ _event, /** @type {HTMLElement} */ li) => void makeAdventure(journalOf(li)),
    });
  });
  // a clue's scene changed: the scenes' sections follow, on the client that changed it
  Hooks.on("updateItem", (/** @type {any} */ item, /** @type {any} */ change, /** @type {any} */ _options, /** @type {string} */ userId) => {
    // a hero's copy of a clue moves nothing: only the world's clue says where it is found
    if (item.type === CLUE && !item.parent && userId === game.user?.id && change.system && "scene" in change.system) void followClue(item);
    if (item.type === CLUE) refresh();
  });
  for (const hook of ["createItem", "deleteItem"]) /** @type {any} */ (Hooks).on(hook, (/** @type {any} */ item) => item.type === CLUE && refresh());
}
