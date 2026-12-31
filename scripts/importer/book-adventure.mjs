/**
 * Writes an adventure: its journal, its Scenes with their clues, fights and maps, and its title scene.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { linkHandouts } from "./handouts.mjs";
import { chaptersOf } from "./adventure.mjs";
import { asksNaming, fightsOf } from "./clues.mjs";
import { allegianceKey } from "../sheet/allegiance-key.mjs";
import { gridFrom, onPage, rewardsFrom, unreadRewards, withRooms } from "./parts.mjs";
import { leftIn, scopeOf } from "../adventure/scope.mjs";
import { importedHeroes } from "../sheet/ready-heroes.mjs";
import { factionLink } from "../sheet/factions.mjs";
import { writeFights } from "./fights.mjs";
import { sceneDocs } from "../adventure/scenes.mjs";
import { writeScenes } from "./scene-write.mjs";
import { writeTitle } from "./title.mjs";
import { listedAt } from "./question-rows.mjs";
import { putQuestions } from "./questions.mjs";
import { readerOf } from "./book-pages.mjs";
import { printedOn, readQuestions, readScenes, unread, adventureText, adventureTitle, adventureTitles } from "./book-read.mjs";
import { fieldsOf } from "./keep.mjs";
import { headWith, importedJournal, newJournal, writePages, allegiancePackName } from "./book-docs.mjs";
import { words } from "../text.mjs";

const t = words("Import");

/** @typedef {import("./keep.mjs").Keeper} Keeper */
/** @typedef {import("./book-pages.mjs").Entry} Entry */
/** @typedef {import("./book-pages.mjs").Art} Art */
/** @typedef {import("./book-pages.mjs").Line} Line */
/** @typedef {import("./book-pages.mjs").Result} Result */
/** @typedef {import("./book-pages.mjs").Source} Source */
/** @typedef {import("./book-pages.mjs").Shelf} Shelf */
/** @typedef {import("./book-pages.mjs").Register} Register */
/** @typedef {import("./book-pages.mjs").Job} Job */
/** @typedef {Map<string, {uuid: string, name: string, many: import("../rules/muster-math.mjs").Many|null}>} Foes the world's foes, by their rows' keys */

/**
 * A line the book has read aloud, kept for its scene with who says it.
 * @param {Job} job
 * @param {string} key
 * @param {Entry} entry
 * @param {Record<string, any>} values
 */
export function keepReadAloud(job, key, entry, values) {
  const { reg, lines } = job;
  if (!values.text) return { name: key, misses: ["text"] };
  const speaker = entry.speaker ? game.actors?.find((/** @type {any} */ a) => a.getFlag(MODULE_ID, "import")?.id === `${reg.book.id}.${entry.speaker}`) : null;
  lines.push({ scene: Number(entry.scene), key, text: String(values.text).replaceAll(/\s*\n\s*/gu, " "), speaker: speaker?.uuid ?? "" });
  return { name: t("ReadAloud", { name: speaker?.name ?? key }), misses: [] };
}

/**
 * Every adventure of a book, for what an answer may return in: another one of it too.
 * @param {Register} reg
 */
const toldIn = (reg) => Object.entries(reg.entries).flatMap(([key, e]) => (e.kind === "adventure" ? [{ book: scopeOf(reg, key), rows: e.rows ?? [] }] : []));

/**
 * The questions an adventure leaves open between its scenes.
 * @param {Job} job
 * @param {string} key
 * @param {Entry} entry
 */
export async function writeQuestions(job, key, entry) {
  const { reg, keeper } = job;
  const own = String(entry.adventure);
  const label = await adventureTitle(job, own);
  const name = t("OpenQuestions", { adventure: label });
  if (!importedJournal(reg, own)) return { name, misses: ["adventure"] };
  const list = await readQuestions(job, entry);
  await putQuestions({ id: scopeOf(reg, own), label }, toldIn(reg), list, keeper);
  return { name, misses: list.length ? list.filter((q) => !q.name).map((q) => q.key) : [key] };
}

/**
 * What a later scene asks of the table as it opens.
 * @param {Job} job
 * @param {Entry} entry
 * @param {any} journal the adventure's
 * @param {(asked: string) => Promise<void>} asks
 */
async function laterAsks({ reg }, entry, journal, asks) {
  const later = sceneDocs(journal).find((s) => s.getFlag(MODULE_ID, "adventure").n === entry.scene);
  const row = (reg.entries[String(entry.adventure)].rows ?? []).find((r) => r.is === "scene" && r.n === entry.scene);
  if (later) await asks(row?.key ?? "");
  return later;
}

/**
 * An adventure's title scene, its scene 0: the book's cover behind it and the
 * questions the table answers before the first scene.
 * @param {Job} job
 * @param {string} key
 * @param {Entry} entry
 * @param {Record<string, any>} values
 */
export async function writeStart(job, key, entry, values) {
  const { reg, art, keeper } = job;
  const title = String(values.title || reg.book.label);
  const name = t("TitleScene", { adventure: title });
  const journal = game.journal?.find((/** @type {any} */ j) => j.getFlag(MODULE_ID, "import")?.id === `${reg.book.id}.${entry.adventure}`);
  // the scene belongs to the adventure: without its journal there is nothing to open it from
  if (!journal) return { name, misses: ["adventure"] };
  const questions = Array.isArray(values.questions) ? values.questions.map(String) : [];
  const book = { id: scopeOf(reg, String(entry.adventure)), label: journal.name };
  const asks = (/** @type {string} */ asked) => putQuestions(book, toldIn(reg), listedAt(key, questions, { asked, needed: entry.needed, ref: printedOn(reg, entry.page) }), keeper);
  if (entry.scene !== undefined) {
    // a later scene opens with questions of its own
    const later = await laterAsks(job, entry, journal, asks);
    return { name: String(later?.name ?? name), uuid: later?.uuid, misses: [...(later ? [] : ["scene"]), ...(questions.length ? [] : ["questions"])] };
  }
  await asks("");
  const scene = await writeTitle(journal, { ...book, label: title }, { title, cover: art.find((a) => a.use === "cover")?.path ?? "" }, keeper);
  return { name, uuid: scene?.uuid, misses: questions.length || !entry.fields?.questions ? [] : ["questions"] };
}

/**
 * The adventure's scenes as the GM dashboard reads them: each with its clues,
 * where it leads and the journal page it is told on. An Ally clue names its
 * Allegiance by the book's imported key, so the dashboard can find who holds it.
 * @param {Source} reg
 * @param {import("./clues.mjs").TypedScene[]} scenes
 * @param {any} journal
 * @param {Map<string, string>} chapterKeys each chapter page's key, by the heading a scene is titled with
 * @returns {Promise<{scenes: any[], misses: string[]}>}
 */
async function adventureScenes(reg, scenes, journal, chapterKeys) {
  const pack = game.packs?.get(`world.${allegiancePackName(reg)}`);
  const index = await pack?.getIndex();
  /** @type {Map<string, string>} each imported Allegiance's uuid by the key its name matches by */
  const keys = new Map([...(index ?? [])].map((/** @type {any} */ e) => [allegianceKey(String(e.name)), String(pack?.getUuid(e._id))]));
  /** @type {Set<string>} */
  const misses = new Set();
  const linked = (/** @type {string[]} */ names) => {
    const allegiances = [];
    const unlinked = [];
    for (const name of names) {
      // a clue may give a faction's name short: "Guild of Bakers" for "Guild of Bakers and Millers"
      const short = allegianceKey(name);
      const head = allegianceKey(`${name} +`).slice(0, -1);
      const uuid = keys.get(short) ?? [...keys].find(([k]) => k.startsWith(head))?.[1] ?? factionLink(name);
      if (uuid) allegiances.push(uuid);
      else {
        misses.add(`Ally: ${name}`);
        unlinked.push(name);
      }
    }
    return { allegiances, unlinked };
  };
  // the ready-made heroes a clue is for, by the ids they have in their compendium, or in a world that holds them from before there was one
  const heroes = await importedHeroes(reg.book.id);
  const typed = scenes.map((s) => {
    // the scene's chapter page, by the key the import gave it
    const key = chapterKeys.get(s.title);
    const page = key ? journal.pages.contents.find((/** @type {any} */ p) => p.getFlag(MODULE_ID, "page") === key) : null;
    const sections = s.sections.map((x) => ({
      ...x,
      clues: x.clues.map((c) => ({
        ...c,
        // the book's names, read here once, as the imported Allegiances' uuids;
        // a name the list does not have is kept for the GM to link by hand
        ...linked(c.allegiances),
        ...(c.meant ? { meant: c.meant.flatMap((hero) => heroes.get(`${reg.book.id}.${hero}`)?.id ?? []) } : {}),
      })),
    }));
    return { ...s, sections, kind: s.kind ?? "", montage: s.montage ?? "", page: page?.id ?? "" };
  });
  return { scenes: typed, misses: [...misses] };
}

/**
 * Puts the rooms of an adventure's maps among the beats of the scenes played on them, with the paths between them.
 * @param {Register} reg
 * @param {Entry} entry
 * @param {import("./clues.mjs").TypedScene[]} scenes
 * @param {import("./parts.mjs").Read} read
 */
function placeRooms(reg, entry, scenes, read) {
  const rows = /** @type {import("./clues.mjs").Row[]} */ (entry.rows ?? []);
  // a clue goes by the id an older release stamped it with, where it has one
  const idOf = (/** @type {string} */ key) => rows.find((r) => r.key === key)?.id ?? key;
  for (const map of (entry.maps ?? []).filter((m) => m.rooms.length)) {
    const { cut } = /** @type {Partial<Register["entries"]>} */ (reg.entries)[map.art] ?? {};
    for (const row of cut ? rows.filter((r) => map.scenes.includes(r.key)) : []) {
      const scene = scenes.find((s) => s.n === Number(row.n));
      if (!scene) continue;
      const { sections, ways } = withRooms(/** @type {(import("./clues.mjs").Section & {id: string})[]} */ (scene.sections), map, /** @type {import("./parts.mjs").Box} */ (cut), read, row.key);
      Object.assign(scene, { sections, ways: ways.map((w) => ({ ...w, needs: w.needs.map(idOf) })) });
    }
  }
}

/**
 * The adventure's maps on the Scenes played on them, as their pictures. A Scene that has a picture keeps it.
 * @param {Job} job
 * @param {Entry} entry
 * @param {any} journal
 * @param {Set<string>} left what the review left out
 */
async function placeMaps(job, entry, journal, left) {
  const updates = [];
  for (const map of entry.maps ?? []) {
    const picture = job.art.find((a) => a.key === map.art);
    const numbers = (entry.rows ?? []).filter((r) => map.scenes.includes(r.key)).map((r) => Number(r.n));
    for (const scene of picture ? sceneDocs(journal) : []) {
      const n = Number(scene.getFlag(MODULE_ID, "adventure").n);
      if (numbers.includes(n) && !left.has(`scene:${n}`) && !scene.getFlag(MODULE_ID, "picture")?.src) updates.push({ _id: scene.id, [`flags.${MODULE_ID}.picture`]: { src: picture?.path, spots: [] } });
    }
  }
  if (updates.length) await foundry.documents.Scene.updateDocuments(updates);
}

/**
 * What the import wrote before the adventure that its text links to: the foes, a stand-in for one another book prints, and the tables to roll on.
 * @param {Register} reg
 * @param {Awaited<ReturnType<typeof import("./book-read.mjs").readFoes>>} printed the foes with a stat block in the book
 */
function writtenBefore(reg, printed) {
  const isOf = (/** @type {string} */ id) => (/** @type {any} */ d) => d.getFlag(MODULE_ID, "import")?.id === id;
  /** @type {Foes} */
  const foes = new Map();
  for (const { id, row, name, many, fields } of printed) {
    const foe = game.actors?.find(isOf(id));
    if (foe) foes.set(row, { uuid: foe.uuid, name: name || String(fields.update.name), many });
  }
  /** @type {Map<string, {uuid: string, name: string}>} */
  const tables = new Map();
  for (const row of Object.values(reg.entries).flatMap((e) => (["standins", "tables"].includes(e.kind) ? e.rows ?? [] : []))) {
    const own = isOf(`${reg.book.id}.${row.key}`);
    const foe = game.actors?.find(own);
    const table = game.tables?.find(own);
    if (foe) foes.set(row.key, { uuid: foe.uuid, name: foe.name, many: null });
    if (table) tables.set(row.key, { uuid: table.uuid, name: table.name });
  }
  return { foes, tables };
}

/**
 * The book's adventure as a GM-only journal: the scene map first, then one
 * page a chapter, statblocks left out of the text and linked to the foes the
 * importer wrote. A second import rewrites the book's pages in place and
 * keeps any page the GM added. The cover opens it, and a handout follows the
 * chapter its page is in.
 * @param {Job} job
 * @param {string} key
 * @param {Entry} entry
 */
export async function writeAdventure(job, key, entry) {
  if (!entry.flow) return { name: key, misses: ["flow"] };
  const { reg, art, lines, skip, keeper } = job;
  const { blocks, foes: printed } = await adventureText(job, entry);
  const { foes, tables } = writtenBefore(reg, printed);
  const rows = /** @type {import("./clues.mjs").Row[]} */ (entry.rows ?? []);
  const found = await readerOf(job, { page: entry.page, rows, rewards: entry.rewards, maps: entry.maps });
  const rolled = (/** @type {string[]|undefined} */ keys) => (keys ?? []).flatMap((id) => tables.get(id) ?? []);
  // under a heading: the foe made from its stat block, the tables to roll on, a table as printed
  const links = rows.flatMap((r) => {
    const uuid = r.foe && foes.get(r.foe)?.uuid;
    const under = [...(uuid ? [{ uuid }] : []), ...rolled(r.tables), ...(r.grid ? [{ html: gridFrom(r.grid, onPage(found, r.page)).html }] : [])];
    return under.map((x) => ({ page: r.page, x: r.x, y: r.y, ...x }));
  });
  const scenes = await readScenes(job, entry, blocks);
  for (const beat of scenes.flatMap((s) => s.sections)) beat.note = [beat.note, ...rolled(beat.tables).map((x) => `@UUID[${x.uuid}]{${x.name}}`)].filter(Boolean).join("\n\n");
  placeRooms(reg, entry, scenes, found);
  const [first, last] = entry.flow.pages;
  const { title, printed: heading } = await adventureTitles(job, key);
  const own = art.filter((a) => !a.spare && (!["handout", "plot"].includes(a.use) || (a.page >= first && a.page <= last)));
  const result = await putAdventure(reg, key, { title, printed: heading, blocks, links, scenes, foes, art: own, lines, wild: entry.wild, misses: unread(entry, blocks) }, skip, keeper);
  const journal = importedJournal(reg, key);
  if (!result.uuid || !journal) return result;
  await placeMaps(job, entry, journal, leftIn(reg, key, skip));
  // what it gives at its end, unless the GM has changed it since
  if (!entry.rewards) return result;
  const given = rewardsFrom(entry.rewards.rows, onPage(found, entry.rewards.page));
  if (unreadRewards(journal.getFlag(MODULE_ID, "rewards")?.rows)) await journal.setFlag(MODULE_ID, "rewards", { page: `${reg.book.short ?? reg.book.label} p. ${entry.rewards.page - (reg.book.folio ?? 0)}`, rows: given });
  return { ...result, misses: [...result.misses, ...given.flatMap((r, i) => (r.n ? [] : [`rewards ${i + 1}`]))] };
}

/** What tells one page of an adventure's journal from another. */
export const keyOfPage = (/** @type {any} */ p) => String(p.flags?.[MODULE_ID]?.page ?? "") || undefined;

/**
 * The pages of an adventure's journal: its cover, its scene map, its chapters, each with the handouts printed in it. Each
 * keeps a key of its place in the book, so a second import finds it however the GM renamed it.
 * @param {ReturnType<typeof chaptersOf>} chapters
 * @param {Art[]} art
 */
function adventurePages(chapters, art) {
  /** @type {any[]} the map draws itself from the adventure's Scenes each time the page opens */
  const wanted = [{ name: t("SceneMap"), type: "text", text: { content: `<p>${t("MapLive")}</p>` }, flags: { [MODULE_ID]: { sceneMap: true, page: "sceneMap" } } }];
  const cover = art.find((a) => a.use === "cover");
  if (cover) wanted.unshift({ name: t("Use.cover"), type: "image", src: cover.path, flags: { [MODULE_ID]: { page: "cover" } } });
  const plot = art.find((a) => a.use === "plot");
  if (plot) wanted.push({ name: t("Use.plot"), type: "image", src: plot.path, flags: { [MODULE_ID]: { page: "plot" } } });
  const handouts = art.filter((a) => a.use === "handout");
  /** @type {{key: string, chapter: string}[]} each handout page's key and the key of the chapter page it is shown with */
  const shownWith = [];
  /** @type {Map<string, string>} each chapter's page key, by its heading */
  const chapterKeys = new Map();
  for (const [i, c] of chapters.entries()) {
    // the chapter's book page, and its place among the chapters that start there
    const id = `ch.${c.page}.${chapters.slice(0, i).filter((x) => x.page === c.page).length}`;
    chapterKeys.set(c.name, id);
    wanted.push({ name: c.name, type: "text", text: { content: c.html }, flags: { [MODULE_ID]: { page: id } } });
    const next = chapters[i + 1]?.page ?? Infinity;
    for (const [n, h] of handouts.filter((x) => x.page >= c.page && x.page < next).entries()) {
      const key = `${id}.handout.${n}`;
      shownWith.push({ key, chapter: id });
      wanted.push({ name: `${c.name}: ${t("Use.handout")}${n ? ` ${n + 1}` : ""}`, type: "image", src: h.path, image: { caption: h.caption ?? "" }, flags: { [MODULE_ID]: { handout: true, page: key } } });
    }
  }
  return { wanted: wanted.map((p, i) => ({ ...p, sort: (i + 1) * 1000 })), shownWith, chapterKeys };
}

/**
 * The adventure's journal, made the first time; it is for the GM, and players see none of it unless the GM shares it.
 * One that is there takes the title, and its folders with it, unless the GM renamed it.
 * @param {{reg: Shelf, keeper: Keeper}} job
 * @param {string} key
 * @param {string} title
 * @param {string} printed
 * @returns {Promise<any>}
 */
async function adventureJournal({ reg, keeper }, key, title, printed) {
  const had = importedJournal(reg, key);
  const journal = had ?? await newJournal({ reg, keeper }, key, { name: title });
  const was = String(journal.name);
  // an earlier import noted no name: it gave the book's, or the printed title
  await keeper.keep([{ doc: journal, made: !had, fresh: [reg.book.label, printed].includes(was), fields: fieldsOf({ name: title }) }]);
  // a folder with the book's own name may hold more than this adventure
  if (journal.name === was || was === reg.book.label) return journal;
  const named = (game.folders?.contents ?? []).filter((/** @type {any} */ f) => f.getFlag(MODULE_ID, "book") === scopeOf(reg, key) && f.name.includes(was));
  await foundry.documents.Folder.updateDocuments(named.map((/** @type {any} */ f) => ({ _id: f.id, name: f.name.replace(was, () => title) })));
  return journal;
}

/**
 * Writes an adventure a source was read for, a book's or an article's.
 * @param {Shelf} reg
 * @param {string} key
 * @param {{title: string, printed?: string, blocks: import("./adventure.mjs").Block[], links: (import("./register.mjs").Spot & {uuid?: string, name?: string, html?: string})[], scenes: import("./clues.mjs").TypedScene[], foes: Foes, art?: Art[], lines?: Line[], wild?: string[], misses?: string[], credit?: string}} told printed: the title before the GM typed over it; credit: whose it is, over its first page
 * @param {Set<string>} unchecked
 * @param {Keeper} keeper
 * @returns {Promise<Result>}
 */
export async function putAdventure(reg, key, { title, printed = title, blocks, links, scenes, foes, art = [], lines = [], wild = [], misses = [], credit = "" }, unchecked, keeper) {
  const chapters = chaptersOf(blocks, title, links);
  if (!chapters.length) return { name: key, misses: ["flow"] };
  chapters[0].html = credit + chapters[0].html;
  const { wanted, shownWith, chapterKeys } = adventurePages(chapters, art);
  const journal = await adventureJournal({ reg, keeper }, key, title, printed);
  // a page whose kind changed (the map was a picture) is made again
  const stale = journal.pages.contents.filter((/** @type {any} */ p) => wanted.some((w) => keyOfPage(w) === keyOfPage(p) && w.type !== p.type)).map((/** @type {any} */ p) => p.id);
  if (stale.length) await journal.deleteEmbeddedDocuments("JournalEntryPage", stale);
  // the book's pages by their keys; a page the GM added has none and is left alone
  await writePages(journal, wanted, keyOfPage, keeper);
  await headWith(journal, art, key);
  const typed = await adventureScenes(reg, scenes, journal, chapterKeys);
  // the people the book names without stats, and the lines read aloud, by their scene
  const npcs = (game.actors?.contents ?? []).filter((/** @type {any} */ a) => a.getFlag(MODULE_ID, "import")?.book === reg.book.id && a.getFlag(MODULE_ID, "npc") && (a.getFlag(MODULE_ID, "npc").adventure ?? key) === key);
  for (const s of typed.scenes) {
    s.fights = fightsOf(s, foes);
    s.sections = asksNaming(s.sections, foes);
    s.foes = [...new Set(s.fights.flatMap((/** @type {any} */ f) => f.foes.map((/** @type {any} */ x) => x.uuid)))];
    s.cast = npcs.filter((/** @type {any} */ a) => a.getFlag(MODULE_ID, "npc").scene === s.n).map((/** @type {any} */ a) => a.uuid);
    s.readaloud = lines.filter((l) => l.scene === s.n).map((l) => ({ key: l.key, text: l.text, speaker: l.speaker, ...(l.kept ? { kept: true } : {}) }));
  }
  // each scene a Scene, each clue a Clue item, for the GM to open and edit
  const scope = scopeOf(reg, key);
  const left = leftIn(reg, key, unchecked);
  await writeScenes({ id: scope, label: title }, journal, typed.scenes, left, keeper);
  await writeFights(scope, journal, typed.scenes, left, keeper);
  await linkHandouts(journal, shownWith, keeper);
  // the book's wild cards, unless the GM has picked them since
  if (journal.getFlag(MODULE_ID, "wild") === undefined) await journal.setFlag(MODULE_ID, "wild", wild);
  return { name: String(journal.name), uuid: journal.uuid, misses: [...misses, ...typed.misses] };
}
