/**
 * The importer: the GM picks their own PDF, the importer names the book from
 * the shipped registers, and writes what each register entry reads into the
 * world. Nothing read from the book is stored in the module; it lands in the
 * world's documents, stamped with the entry's key so a second import updates
 * them in place.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { GENERAL, INVESTIGATIVE, keyOf } from "../sheet/layout.mjs";
import { add } from "../sheet/lists.mjs";
import { chaptersOf, edgesOf, flowOf, mapSvg, scenesOf } from "./adventure.mjs";
import { foesByScene, typedScenes } from "./clues.mjs";
import { allegianceKey, allegiancesOf } from "./allegiance.mjs";
import { abilityNotesOf } from "./ability-notes.mjs";
import { foeUpdate } from "./foe.mjs";
import { heroPlan } from "./hero.mjs";
import { openPdf, pageCut, pageImages, pagePicture, pageRuns } from "./pdf.mjs";
import { addToLibrary, setSheetArt, sheetArt, upload } from "../sheet/art.mjs";
import { setRules } from "../rules/rules.mjs";
import { SCHEMA, isBook, linesIn, runOp } from "./register.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Import.${key}`, data) ?? key;

/** @typedef {{kind: string, page: number, fields?: Record<string, any>, layout?: string, flow?: import("./adventure.mjs").Flow, leads?: import("./adventure.mjs").Leads, clues?: import("./clues.mjs").CluePatterns, width?: number, height?: number, use?: string, crop?: import("./register.mjs").Box, foe?: string, npc?: string, caption?: import("./register.mjs").Box, cut?: import("./register.mjs").Box, scene?: number, speaker?: string}} Entry */
/** @typedef {{use: string, page: number, path: string, foe?: string, npc?: string, caption?: string}} Art a picture the importer took from the book */

/** The order kinds are written in: what a later kind links to is there first. */
const ORDER = ["rules", "abilities", "allegiances", "art", "foe", "hero", "npc", "readaloud", "adventure"];
/** @typedef {{anchor: {text: string, x: number, y: number}, fields: Record<string, any>}} Layout */
/** @typedef {{schema: string, pdfjs: string, book: {id: string, label: string, pages: number, probe: any}, layouts?: Record<string, Layout>, entries: Record<string, Entry>}} Register */

/** @param {string} path a path under the module */
const fetchJson = (path) => foundry.utils.fetchJsonWithTimeout(foundry.utils.getRoute(`modules/${MODULE_ID}/${path}`));

/** @returns {Promise<Register[]>} every register the module ships */
async function registers() {
  const ids = /** @type {string[]} */ (await fetchJson("register/index.json"));
  return /** @type {Promise<Register[]>} */ (Promise.all(ids.map((id) => fetchJson(`register/${id}.json`))));
}

/**
 * Names the book a PDF is, or says why it cannot.
 * @param {Blob} file
 * @returns {Promise<{reg: Register, pdf: Awaited<ReturnType<typeof openPdf>>} | {problem: string}>}
 */
export async function recognise(file) {
  const pdf = await openPdf(file);
  for (const reg of await registers()) {
    if (reg.schema !== SCHEMA) continue;
    if (!(await isBook(reg.book, pdf.pages, (n) => pageRuns(pdf.doc, n)))) continue;
    if (reg.pdfjs !== pdf.version) {
      await pdf.release();
      return { problem: t("Version", { book: reg.book.label, want: reg.pdfjs, have: pdf.version }) };
    }
    return { reg, pdf };
  }
  await pdf.release();
  return { problem: t("Unknown") };
}

/**
 * @param {Register} reg
 * @returns {Promise<any>} the world folder this book's foes and heroes go in
 */
async function foeFolder(reg) {
  const found = game.folders?.find((/** @type {any} */ f) => f.type === "Actor" && f.getFlag(MODULE_ID, "book") === reg.book.id);
  return found ?? foundry.documents.Folder.create(/** @type {any} */ ({ name: reg.book.label, type: "Actor", flags: { [MODULE_ID]: { book: reg.book.id } } }));
}

/**
 * @param {Register} reg
 * @param {string} key
 * @param {Record<string, string|number|boolean|null>} values
 * @param {Art[]} art the pictures taken so far: a foe's figure becomes its portrait
 */
/**
 * A person the book names without stats: a plain NPC actor, its scene noted,
 * the prose that brings them in as its notes, and its picture where the book has one.
 * @param {Register} reg
 * @param {string} key
 * @param {Entry} entry
 * @param {Record<string, any>} values
 * @param {Art[]} art
 */
async function writeNpc(reg, key, entry, values, art) {
  if (!values.name) return { name: key, misses: ["name"] };
  const actor = await stamped(`${reg.book.id}.${key}`, reg, "npc", String(values.name));
  const figure = art.find((a) => a.npc === key);
  await actor?.update({
    name: String(values.name),
    // the prose that brings them in, for the GM
    "system.notes": values.biography ? `<p>${foundry.utils.escapeHTML(String(values.biography).replace(/\s*\n\s*/g, " "))}</p>` : "",
    ...(figure && !String(actor?.img ?? "").includes("/portraits/") ? { img: figure.path } : {}),
    [`flags.${MODULE_ID}.npc`]: { scene: Number(entry.scene) },
  });
  return { name: String(actor?.name ?? key), misses: values.biography ? [] : ["biography"] };
}

/**
 * A line the book has read aloud, kept for its scene with who says it.
 * @param {Register} reg
 * @param {string} key
 * @param {Entry} entry
 * @param {Record<string, any>} values
 * @param {{scene: number, text: string, speaker: string}[]} lines
 */
function keepReadAloud(reg, key, entry, values, lines) {
  if (!values.text) return { name: key, misses: ["text"] };
  const speaker = entry.speaker ? game.actors?.find((/** @type {any} */ a) => a.getFlag(MODULE_ID, "import")?.id === `${reg.book.id}.${entry.speaker}`) : null;
  lines.push({ scene: Number(entry.scene), text: String(values.text).replace(/\s*\n\s*/g, " "), speaker: String(speaker?.uuid ?? "") });
  return { name: t("ReadAloud", { name: speaker?.name ?? key }), misses: [] };
}

/**
 * @param {Register} reg
 * @param {string} key
 * @param {Record<string, string|number|boolean|null>} values
 * @param {Art[]} art the pictures taken so far: a foe's figure becomes its portrait
 */
async function writeFoe(reg, key, values, art) {
  const { update, misses } = foeUpdate(values);
  const actor = await stamped(`${reg.book.id}.${key}`, reg, "npc", String(update.name ?? key));
  const figure = art.find((a) => a.foe === key);
  // a portrait the table cut for itself stays over the book's figure
  const cut = String(actor?.img ?? "").includes("/portraits/");
  await actor?.update(figure && !cut ? { ...update, img: figure.path } : update);
  return { name: String(actor?.name ?? key), misses };
}

/**
 * @param {string} id the entry's stamp
 * @param {Register} reg
 * @param {string} type
 * @param {string} name
 * @returns {Promise<any>} the actor this entry wrote before, or a new one
 */
async function stamped(id, reg, type, name) {
  const found = game.actors?.find((/** @type {any} */ a) => a.getFlag(MODULE_ID, "import")?.id === id);
  if (found) return found;
  const folder = await foeFolder(reg);
  return foundry.documents.Actor.create(/** @type {any} */ ({ name, type, folder: folder?.id, flags: { [MODULE_ID]: { import: { id, book: reg.book.id } } } }));
}

/**
 * A book's own world compendium of Allegiances, so each book's factions stay
 * in their own silo: the sheet's Allegiance rows drop and link from it.
 * @param {Register} reg
 */
const allegiancePackName = (reg) => `sots-${reg.book.id}-allegiances`;

/**
 * @param {Register} reg
 * @returns {Promise<any>} the book's Allegiances compendium, made the first time
 */
async function allegiancePack(reg) {
  const found = game.packs?.get(`world.${allegiancePackName(reg)}`);
  if (found) return found;
  const { CompendiumCollection } = /** @type {any} */ (foundry).documents.collections;
  return CompendiumCollection.createCompendium({ type: "JournalEntry", label: t("AllegiancesPack", { book: reg.book.label }), name: allegiancePackName(reg) });
}

/**
 * The book's Allegiances, one journal entry each in the Allegiances
 * compendium, written again in place on a second import.
 * @param {Register} reg
 * @param {string} key
 * @param {Record<string, unknown>} values
 */
async function writeAllegiances(reg, key, values) {
  const list = allegiancesOf(/** @type {string[]} */ (values.list ?? []));
  if (!list.length) return { name: key, misses: ["list"] };
  const pack = await allegiancePack(reg);
  const docs = await pack.getDocuments();
  for (const { name, text } of list) {
    const id = `${reg.book.id}.${allegianceKey(name)}`;
    const page = { name, type: "text", text: { content: `<p>${foundry.utils.escapeHTML(text)}</p>` } };
    const old = docs.find((/** @type {any} */ d) => d.getFlag(MODULE_ID, "import")?.id === id);
    if (old) await old.update({ name, pages: [{ ...page, _id: old.pages.contents[0]?.id }] });
    else await foundry.documents.JournalEntry.create(/** @type {any} */ ({ name, pages: [page], flags: { [MODULE_ID]: { import: { id, book: reg.book.id } } } }), { pack: pack.collection });
  }
  return { name: t("AllegiancesPack", { book: reg.book.label }), misses: [] };
}

/**
 * The imported Allegiance a pregen's line names, if its own book's list has it.
 * @param {Register} reg
 * @param {string} name
 * @returns {Promise<string>} its uuid, or "" for a hand-typed one
 */
async function allegianceUuid(reg, name) {
  const pack = game.packs?.get(`world.${allegiancePackName(reg)}`);
  if (!pack) return "";
  const index = await pack.getIndex();
  const hit = index.find((/** @type {any} */ e) => allegianceKey(e.name) === allegianceKey(name));
  return hit ? pack.getUuid(hit._id) : "";
}

/**
 * @param {Register} reg
 * @returns {Promise<any>} the world journal folder this book's adventure goes in
 */
async function journalFolder(reg) {
  const found = game.folders?.find((/** @type {any} */ f) => f.type === "JournalEntry" && f.getFlag(MODULE_ID, "book") === reg.book.id);
  if (found) return found;
  return foundry.documents.Folder.create(/** @type {any} */ ({ name: reg.book.label, type: "JournalEntry", flags: { [MODULE_ID]: { book: reg.book.id } } }));
}

/**
 * The book's rules values into the table the automations read. Each value has
 * its own page; one the page does not yield is reported and left as it was.
 * @param {Entry} entry
 * @param {any} pdf
 * @param {Map<number, import("./register.mjs").Run[]>} cache
 */
async function writeRules(entry, pdf, cache) {
  /** @type {Record<string, number|string>} */
  const values = {};
  /** @type {string[]} */
  const misses = [];
  // a name printed in capitals reads as a name: "LOST AT SEA" becomes "Lost At Sea"
  const named = (/** @type {string} */ s) => s.replace(/\s+/g, " ").trim().toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_m, a, b) => a + b.toUpperCase());
  for (const [key, op] of Object.entries(entry.fields ?? {})) {
    const page = Number(op.page);
    if (!cache.has(page)) cache.set(page, await pageRuns(pdf.doc, page));
    const got = runOp(op, cache.get(page) ?? []);
    if (typeof got === "number") values[key] = got;
    else if (typeof got === "string" && got.trim()) values[key] = named(got);
    else misses.push(key);
  }
  await setRules(values);
  return { name: t("RulesValues"), misses };
}

/** The sheet's abilities, by key. */
const ABILITY_KEYS = new Set([...INVESTIGATIVE.flatMap((g) => g.abilities), ...GENERAL.map((g) => g.name)].map(keyOf));

/**
 * The book's lists of abilities as a journal the whole table can read, one
 * page an ability: the sheet shows a page when its ability is hovered, and
 * the GM edits it there. A second import rewrites the book's pages in place
 * and keeps any page the GM added.
 * @param {Register} reg
 * @param {Entry} entry
 * @param {any} pdf
 * @param {Map<number, import("./register.mjs").Run[]>} cache
 */
async function writeAbilityNotes(reg, entry, pdf, cache) {
  /** @type {string[]} */
  const misses = [];
  /** @type {ReturnType<typeof abilityNotesOf>} */
  const notes = [];
  for (const [field, op] of Object.entries(entry.fields ?? {})) {
    const page = Number(op.page);
    if (!cache.has(page)) cache.set(page, await pageRuns(pdf.doc, page));
    const items = runOp(op, cache.get(page) ?? []);
    const found = Array.isArray(items) ? abilityNotesOf(items, (name) => ABILITY_KEYS.has(keyOf(name))) : [];
    if (!found.length) misses.push(field);
    notes.push(...found);
  }
  const esc = (/** @type {string} */ s) => foundry.utils.escapeHTML(s);
  /** @type {any[]} */
  const pages = notes.map((n) => ({
    name: n.name,
    type: "text",
    text: { content: [`<p>${esc(n.text)}</p>`, ...n.more.map((m) => (m.label ? `<p><strong>${esc(m.label)}:</strong> ${esc(m.text)}</p>` : `<p>${esc(m.text)}</p>`))].join("") },
    flags: { [MODULE_ID]: { ability: keyOf(n.name) } },
  }));
  const id = `${reg.book.id}.abilities`;
  const name = t("AbilitiesJournal", { book: reg.book.label });
  const old = game.journal?.find((/** @type {any} */ j) => j.getFlag(MODULE_ID, "import")?.id === id);
  if (old) {
    const known = new Map(old.pages.map((/** @type {any} */ p) => [p.getFlag(MODULE_ID, "ability"), p.id]));
    const update = pages.filter((p) => known.has(p.flags[MODULE_ID].ability)).map((p) => ({ ...p, _id: known.get(p.flags[MODULE_ID].ability) }));
    const create = pages.filter((p) => !known.has(p.flags[MODULE_ID].ability));
    if (update.length) await old.updateEmbeddedDocuments("JournalEntryPage", update);
    if (create.length) await old.createEmbeddedDocuments("JournalEntryPage", create);
  } else if (pages.length) {
    const folder = await journalFolder(reg);
    // every player reads it: the sheet's hover shows it to them
    await foundry.documents.JournalEntry.create(/** @type {any} */ ({ name, folder: folder.id, pages, ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER }, flags: { [MODULE_ID]: { import: { id, book: reg.book.id }, abilities: true } } }));
  }
  return { name, misses };
}

/** The uses an art entry may name: where the picture goes. */
const USES = ["cover", "handout", "logo", "paper", "foe", "ribbon"];

/**
 * One picture from the book, found by the size it is stored at on its page,
 * saved in the world's own folder. The wordmark and paper go on the sheets,
 * the cover behind them as the theme's backdrop; the adventure journal shows
 * the cover and the handouts.
 * @param {Register} reg
 * @param {string} key
 * @param {Entry} entry
 * @param {any} pdf
 * @param {Art[]} art the pictures taken so far, for the adventure
 */
async function writeArt(reg, key, entry, pdf, art) {
  const use = String(entry.use);
  // drawn art is cut from the page as printed; stored art is taken as the book keeps it
  const image = entry.cut ? null : (await pageImages(pdf.doc, entry.page)).find((i) => i.width === entry.width && i.height === entry.height);
  const blob = !USES.includes(use) ? null : entry.cut ? await pageCut(pdf.doc, entry.page, entry.cut) : await image?.blob(entry.crop);
  if (!blob) return { name: key, misses: ["picture"] };
  const path = await upload(`${reg.book.id}-${key}.webp`, blob, "image/webp");
  await addToLibrary({ path, book: reg.book.id, label: reg.book.label, use });
  // a picture's text, read off its page, goes with it on the stage
  const caption = entry.caption ? linesIn(await pageRuns(pdf.doc, entry.page), entry.caption).join(" ") : "";
  art.push({ use, page: entry.page, path, foe: entry.foe, npc: entry.npc, caption });
  if (use === "logo" || use === "paper") await setSheetArt({ ...sheetArt(), [use]: path });
  // the theme reads its backdrop at start: it shows after the next reload
  if (use === "cover") await game.settings?.set(MODULE_ID, "themeArt", path);
  return { name: t("Art", { use: t(`Use.${use}`) }), misses: [] };
}

/** Every ability on the sheet by name, for reading who finds a clue. */
const SHEET_ABILITIES = [
  ...INVESTIGATIVE.flatMap((g) => g.abilities.map((name) => ({ key: keyOf(name), name, group: g.group }))),
  ...GENERAL.map((g) => ({ key: keyOf(g.name), name: g.name })),
];

/**
 * The adventure's scenes as the GM dashboard reads them: each with its clues,
 * where it leads and the journal page it is told on. An Ally clue names its
 * Allegiance by the book's imported key, so the dashboard can find who holds it.
 * @param {Register} reg
 * @param {import("./adventure.mjs").Block[]} blocks
 * @param {import("./adventure.mjs").Scene[]} scenes
 * @param {import("./clues.mjs").CluePatterns} patterns
 * @param {any} journal
 * @param {string[]} foes the foes' names, whose statblocks sit inside a section
 * @returns {Promise<{scenes: any[], misses: string[]}>}
 */
async function adventureScenes(reg, blocks, scenes, patterns, journal, foes) {
  const index = await game.packs?.get(`world.${allegiancePackName(reg)}`)?.getIndex();
  const keys = new Set([...(index ?? [])].map((/** @type {any} */ e) => allegianceKey(String(e.name))));
  /** @type {Set<string>} */
  const misses = new Set();
  const typed = typedScenes(blocks, SHEET_ABILITIES, patterns, foes).map((s) => {
    const leads = scenes.find((x) => x.n === s.n);
    const page = journal.pages.contents.find((/** @type {any} */ p) => p.name === s.title);
    const sections = s.sections.map((x) => ({
      ...x,
      clues: x.clues.map((c) => ({
        ...c,
        // the book's names to show, the imported keys to match a hero's Allegiances
        allies: c.allegiances,
        allegiances: c.allegiances.map((name) => {
          // a clue may give a faction's name short: "Guild of Bakers" for "Guild of Bakers and Millers"
          const short = allegianceKey(name);
          const head = allegianceKey(`${name} and`).replace(/ and$/, " ");
          const key = keys.has(short) ? short : [...keys].find((k) => k.startsWith(head));
          if (!key) misses.add(`Ally: ${name}`);
          return key ?? short;
        }),
      })),
    }));
    return { ...s, sections, outs: leads?.outs ?? [], kind: leads?.kind ?? "", page: page?.id ?? "" };
  });
  return { scenes: typed, misses: [...misses] };
}

/**
 * The book's adventure as a GM-only journal: the scene map first, then one
 * page a chapter, statblocks left out of the text and linked to the foes the
 * importer wrote. A second import rewrites the book's pages in place and
 * keeps any page the GM added.
 * @param {Register} reg
 * @param {string} key
 * @param {Entry} entry
 * @param {any} pdf
 * @param {Map<number, import("./register.mjs").Run[]>} cache
 * @param {Art[]} art the book's pictures: the cover opens the journal, a handout follows the chapter its page is in
 */
async function writeAdventure(reg, key, entry, pdf, cache, art, lines = /** @type {{scene: number, text: string, speaker: string}[]} */ ([])) {
  if (!entry.flow || !entry.leads) return { name: key, misses: ["flow"] };
  /** @type {Record<number, import("./register.mjs").Run[]>} */
  const pages = {};
  for (let n = entry.flow.pages[0]; n <= entry.flow.pages[1]; n++) {
    if (!cache.has(n)) cache.set(n, await pageRuns(pdf.doc, n));
    pages[n] = cache.get(n) ?? [];
  }
  /** @type {Record<number, import("./register.mjs").Box[]>} */
  const skip = {};
  /** @type {Record<string, string>} */
  const links = {};
  /** @type {{id: string, page: number, name: string}[]} */
  const foes = [];
  for (const [k, e] of Object.entries(reg.entries)) {
    if (e.kind !== "foe") continue;
    // the statblock's lines leave the text; its name stays as the heading the foe's link follows
    for (const [field, op] of Object.entries(e.fields ?? {})) if (field !== "name") (skip[e.page] ??= []).push(op.box);
    const foe = game.actors?.find((/** @type {any} */ a) => a.getFlag(MODULE_ID, "import")?.id === `${reg.book.id}.${k}`);
    if (foe) {
      links[String(foe.name)] = foe.uuid;
      // the text calls a foe by its name's first part: "Ogre" for "Ogre, a Brute (GM's choice)"
      foes.push({ id: String(foe.uuid), page: e.page, name: String(foe.name).split(/[,(]/)[0].trim() });
    }
  }
  const blocks = flowOf(pages, entry.flow, skip);
  const chapters = chaptersOf(blocks, reg.book.label, links);
  if (!chapters.length) return { name: key, misses: ["flow"] };
  const scenes = scenesOf(blocks, entry.leads);
  const map = await upload(`${reg.book.id}-scene-map.svg`, mapSvg(scenes, edgesOf(scenes), { solid: t("MapSolid"), faded: t("MapFaded"), dashed: t("MapDashed") }, t("MapTitle", { book: reg.book.label })), "image/svg+xml");
  /** @type {any[]} */
  const wanted = [{ name: t("SceneMap"), type: "image", src: map }];
  const cover = art.find((a) => a.use === "cover");
  if (cover) wanted.unshift({ name: t("Use.cover"), type: "image", src: cover.path });
  const handouts = art.filter((a) => a.use === "handout");
  chapters.forEach((c, i) => {
    wanted.push({ name: c.name, type: "text", text: { content: c.html } });
    const next = chapters[i + 1]?.page ?? Infinity;
    handouts.filter((h) => h.page >= c.page && h.page < next).forEach((h, n) => wanted.push(/** @type {any} */ ({ name: `${c.name}: ${t("Use.handout")}${n ? ` ${n + 1}` : ""}`, type: "image", src: h.path, image: { caption: h.caption ?? "" }, flags: { [MODULE_ID]: { handout: true } } })));
  });
  wanted.forEach((p, i) => (p.sort = (i + 1) * 1000));
  const id = `${reg.book.id}.${key}`;
  /** @type {any} */
  let journal = game.journal?.find((/** @type {any} */ j) => j.getFlag(MODULE_ID, "import")?.id === id);
  if (!journal) {
    const folder = await journalFolder(reg);
    // the adventure is for the GM: players see none of it unless the GM shares it
    journal = await foundry.documents.JournalEntry.create(/** @type {any} */ ({ name: reg.book.label, folder: folder?.id, ownership: { default: 0 }, flags: { [MODULE_ID]: { import: { id, book: reg.book.id } } } }));
  }
  const have = new Map(journal.pages.contents.map((/** @type {any} */ p) => [p.name, p]));
  const updates = wanted.filter((p) => have.has(p.name)).map((p) => ({ ...p, _id: have.get(p.name).id }));
  const creates = wanted.filter((p) => !have.has(p.name));
  if (updates.length) await journal.updateEmbeddedDocuments("JournalEntryPage", updates);
  if (creates.length) await journal.createEmbeddedDocuments("JournalEntryPage", creates);
  // the adventure's own title ribbon heads its journal
  const ribbon = art.find((a) => a.use === "ribbon");
  if (ribbon) await journal.setFlag(MODULE_ID, "ribbon", ribbon.path);
  if (!entry.clues) return { name: String(journal.name), misses: [] };
  const typed = await adventureScenes(reg, blocks, scenes, entry.clues, journal, Object.keys(links));
  const foeMap = foesByScene(typed.scenes, foes, entry.flow.pages[1], blocks, new RegExp(entry.clues.scene));
  // the people the book names without stats, and the lines read aloud, by their scene
  const npcs = (game.actors?.contents ?? []).filter((/** @type {any} */ a) => a.getFlag(MODULE_ID, "import")?.book === reg.book.id && a.getFlag(MODULE_ID, "npc"));
  for (const s of typed.scenes) {
    s.foes = foeMap[s.n] ?? [];
    s.cast = npcs.filter((/** @type {any} */ a) => a.getFlag(MODULE_ID, "npc")?.scene === s.n).map((/** @type {any} */ a) => a.uuid);
    s.readaloud = lines.filter((l) => l.scene === s.n).map(({ text, speaker }) => ({ text, speaker }));
  }
  // replaced whole, so a re-import drops what the book no longer has
  await journal.unsetFlag(MODULE_ID, "scenes");
  await journal.setFlag(MODULE_ID, "scenes", typed.scenes);
  await journal.setFlag(MODULE_ID, "wild", (entry.clues.wild ?? []).map(keyOf));
  return { name: String(journal.name), misses: typed.misses };
}

/**
 * A hero's abilities arrive from the sheet's compendium a moment after the
 * actor: wait for them before setting their ratings.
 * @param {any} actor
 */
async function abilitiesOf(actor) {
  const count = () => actor.items.filter((/** @type {any} */ i) => i.type === "investigativeAbility" || i.type === "generalAbility").length;
  for (let i = 0; i < 100 && count() < 30; i++) await new Promise((r) => setTimeout(r, 100));
  return actor.items.filter((/** @type {any} */ i) => i.type === "investigativeAbility" || i.type === "generalAbility");
}

/**
 * @param {Register} reg
 * @param {string} key
 * @param {Record<string, string|number|boolean|null>} values
 */
async function writeHero(reg, key, values) {
  const plan = heroPlan(values);
  const known = game.actors?.find((/** @type {any} */ a) => a.getFlag(MODULE_ID, "import")?.id === `${reg.book.id}.${key}`);
  const actor = known ?? (await stamped(`${reg.book.id}.${key}`, reg, "pc", String(plan.update.name ?? key)));
  if (!actor) return { name: key, misses: plan.misses };
  // a second import corrects the book's values but keeps play: points spent stay spent
  const spent = known ? (/** @type {any[]} */ (actor.getFlag(MODULE_ID, "sheet")?.allegiances ?? [])) : [];
  const id = () => foundry.utils.randomID();
  const best = plan.best.reduce((list, b) => add("best", list, id(), b), /** @type {any[]} */ ([]));
  /** @type {any[]} */
  let allegiances = [];
  for (const a of plan.allegiances) allegiances = add("allegiances", allegiances, id(), { ...a, pool: spent.find((e) => e.name === a.name)?.pool ?? a.rating, uuid: await allegianceUuid(reg, a.name) });
  const spheres = plan.spheres.reduce((list, name) => add("spheres", list, id(), { name, ...plan.affects }), /** @type {any[]} */ ([]));
  await actor.update({ ...plan.update, [`flags.${MODULE_ID}.sheet.best`]: best, [`flags.${MODULE_ID}.sheet.allegiances`]: allegiances, [`flags.${MODULE_ID}.sheet.spheres`]: spheres });
  // ratings, by each ability's sheet key; Health and Morale by the resource they link to
  const abilities = await abilitiesOf(actor);
  /** @type {any[]} */
  const changes = [];
  for (const item of abilities) {
    const track = item.system.linkToResource ? /** @type {"health"|"morale"} */ (item.system.resourceId) : null;
    const n = track ? plan.tracks[track] : plan.ratings[String(item.getFlag(MODULE_ID, "key") ?? keyOf(item.name))];
    if (n !== undefined) changes.push(known ? { _id: item.id, "system.rating": n } : { _id: item.id, "system.rating": n, "system.pool": n });
  }
  if (changes.length) await actor.updateEmbeddedDocuments("Item", changes);
  // the Profession, where the sheet keeps it
  const occupation = actor.items.find((/** @type {any} */ i) => i.type === "personalDetail" && i.system.slotIndex === -1);
  if (plan.profession) {
    if (occupation) await occupation.update({ name: plan.profession });
    else await actor.createEmbeddedDocuments("Item", [{ type: "personalDetail", name: plan.profession, system: { slotIndex: -1 } }]);
  }
  // gear the importer wrote before goes, so a second import does not double it
  const old = actor.items.filter((/** @type {any} */ i) => i.type === "equipment" && i.getFlag(MODULE_ID, "imported")).map((/** @type {any} */ i) => i.id);
  if (old.length) await actor.deleteEmbeddedDocuments("Item", old);
  if (plan.gear.length) await actor.createEmbeddedDocuments("Item", plan.gear.map((name, n) => ({ type: "equipment", name, sort: (n + 1) * 1000, system: { categoryId: "general" }, flags: { [MODULE_ID]: { imported: true } } })));
  return { name: String(actor.name), misses: plan.misses };
}

/**
 * An entry's ops: its own, or its layout's, every box moved by how far the
 * layout's anchor label sits from where it was measured.
 * @param {Register} reg
 * @param {Entry} entry
 * @param {import("./register.mjs").Run[]} runs
 * @returns {Record<string, any>|null} null when the anchor is not on the page
 */
function opsOf(reg, entry, runs) {
  if (!entry.layout) return entry.fields ?? {};
  const layout = reg.layouts?.[entry.layout];
  const anchor = layout && runs.find((r) => r.str.trim() === layout.anchor.text);
  if (!layout || !anchor) return null;
  const dx = anchor.x - layout.anchor.x;
  const dy = anchor.y - layout.anchor.y;
  return Object.fromEntries(Object.entries(layout.fields).map(([field, op]) => [field, { ...op, box: { x0: op.box.x0 + dx, x1: op.box.x1 + dx, y0: op.box.y0 + dy, y1: op.box.y1 + dy } }]));
}

/**
 * Reads every entry of a recognised book and writes it into the world.
 * @param {Register} reg
 * @param {Awaited<ReturnType<typeof openPdf>>} pdf
 * @returns {Promise<{name: string, misses: string[]}[]>}
 */
export async function importBook(reg, pdf) {
  /** @type {Map<number, import("./register.mjs").Run[]>} */
  const pages = new Map();
  const results = [];
  const rank = (/** @type {Entry} */ e) => (ORDER.indexOf(e.kind) + ORDER.length + 1) % (ORDER.length + 1);
  const entries = Object.entries(reg.entries).sort(([, a], [, b]) => rank(a) - rank(b));
  /** @type {Art[]} */
  const art = [];
  /** @type {{scene: number, text: string, speaker: string}[]} */
  const lines = [];
  for (const [key, entry] of entries) {
    if (entry.kind === "rules") {
      results.push(await writeRules(entry, pdf, pages));
      continue;
    }
    if (entry.kind === "abilities") {
      results.push(await writeAbilityNotes(reg, entry, pdf, pages));
      continue;
    }
    if (entry.kind === "art") {
      results.push(await writeArt(reg, key, entry, pdf, art));
      continue;
    }
    if (entry.kind === "adventure") {
      results.push(await writeAdventure(reg, key, entry, pdf, pages, art, lines));
      continue;
    }
    if (!pages.has(entry.page)) pages.set(entry.page, await pageRuns(pdf.doc, entry.page));
    const runs = pages.get(entry.page) ?? [];
    const ops = opsOf(reg, entry, runs);
    if (!ops) {
      results.push({ name: key, misses: [t("NoAnchor")] });
      continue;
    }
    // ink is read off a picture of the page, drawn only for the entries that look at it
    const picture = Object.values(ops).some((op) => op.op === "dots") ? await pagePicture(pdf.doc, entry.page) : undefined;
    /** @type {Record<string, any>} */
    const values = {};
    for (const [field, op] of Object.entries(ops)) {
      // an op may read another page than its entry's
      const at = Number(/** @type {any} */ (op).page ?? entry.page);
      if (!pages.has(at)) pages.set(at, await pageRuns(pdf.doc, at));
      values[field] = runOp(op, pages.get(at) ?? [], at === entry.page ? picture : undefined);
    }
    if (entry.kind === "foe") results.push(await writeFoe(reg, key, values, art));
    else if (entry.kind === "hero") results.push(await writeHero(reg, key, values));
    else if (entry.kind === "allegiances") results.push(await writeAllegiances(reg, key, values));
    else if (entry.kind === "npc") results.push(await writeNpc(reg, key, entry, values, art));
    else if (entry.kind === "readaloud") results.push(keepReadAloud(reg, key, entry, values, lines));
  }
  return results;
}

/** The GM's window: pick a PDF, see which book it is, import it. */
export class ImporterApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    id: "sots-extras-importer",
    classes: ["sots-extras", "sots-importer"],
    window: { title: "SOTS-EXTRAS.Import.Title", resizable: true },
    position: { width: 460, height: "auto" },
    actions: { import: ImporterApp.#onImport },
  });

  static PARTS = { main: { template: `modules/${MODULE_ID}/templates/importer.hbs` } };

  /** @type {{reg: Register, pdf: Awaited<ReturnType<typeof openPdf>>}|null} */
  #found = null;
  #status = "";
  /** @type {{name: string, misses: string[]}[]} */
  #results = [];
  #busy = false;

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    return Object.assign(context, {
      status: this.#status,
      book: this.#found?.reg.book.label ?? "",
      busy: this.#busy,
      results: this.#results.map((r) => ({ name: r.name, misses: r.misses.join(", ") })),
    });
  }

  /** @override */
  async _onRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onRender(context, options);
    const input = /** @type {HTMLInputElement|null} */ (this.element.querySelector("input[type=file]"));
    input?.addEventListener("change", () => void this.#pick(input.files?.[0]));
  }

  /** @param {File|undefined} file */
  async #pick(file) {
    if (!file) return;
    await this.#found?.pdf.release();
    this.#found = null;
    this.#results = [];
    this.#status = t("Reading");
    await this.render();
    const got = await recognise(file);
    if ("problem" in got) this.#status = got.problem;
    else {
      this.#found = got;
      this.#status = t("Found", { book: got.reg.book.label });
    }
    await this.render();
  }

  /** @this {ImporterApp} */
  static async #onImport() {
    if (!this.#found || this.#busy) return;
    this.#busy = true;
    this.#status = t("Importing", { book: this.#found.reg.book.label });
    await this.render();
    try {
      this.#results = await importBook(this.#found.reg, this.#found.pdf);
      this.#status = t("Done", { n: this.#results.length });
    } finally {
      this.#busy = false;
      await this.render();
    }
  }

  /** @override */
  async _onClose(/** @type {any} */ options) {
    await this.#found?.pdf.release();
    this.#found = null;
    return super._onClose(options);
  }
}

export function registerImporter() {
  Hooks.once("init", () => {
    game.settings?.registerMenu(MODULE_ID, "importer", {
      name: "SOTS-EXTRAS.Import.Title",
      label: "SOTS-EXTRAS.Import.Open",
      hint: "SOTS-EXTRAS.Import.Hint",
      icon: "fa-solid fa-book-open",
      type: /** @type {any} */ (ImporterApp),
      restricted: true,
    });
  });
}
