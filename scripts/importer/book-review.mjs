/**
 * What the review shows of a book before anything is written: each entry read, with what it missed.
 */
import { chaptersOf } from "./adventure.mjs";
import { reviewKey } from "../adventure/scope.mjs";
import { kindOfOp } from "./readings.mjs";
import { labelOf } from "./keep.mjs";
import { abilityName, clueName } from "../adventure/clue.mjs";
import { pinsOf } from "./setting.mjs";
import { ruleName, RULES } from "../rules/rules.mjs";
import { ruleValue } from "./rules-fields.mjs";
import { runOp } from "./register.mjs";
import { textOf, words } from "../text.mjs";
import { runsOf, pictureOf } from "./book-pages.mjs";
import { categoryOf, readSpecials, readFoes, readEffects, readMontages, readSections, missing, readEquipment, readWeapons, readChapter, readScenes, readAway, readQuestions, readTables, readValues, missesOf, adventureText, adventureTitle, typedFor, unread } from "./book-read.mjs";

const t = words("Import");

/** @typedef {import("./book-pages.mjs").Entry} Entry */
/** @typedef {import("./book-pages.mjs").Shelf} Shelf */
/** @typedef {import("./book-pages.mjs").Register} Register */
/** @typedef {import("./book-pages.mjs").Reading} Reading */
/** @typedef {{key: string, group: string, colour: string, label: string, page: number, box: import("./register.mjs").Box|null, thumb: string, lines: string[], misses: string[], low: boolean, sub?: boolean, figure?: string, blocks?: [number, number], at?: string, fields?: ReviewField[], judge?: () => string[], retell?: () => Promise<string>, heading?: string, article?: string}} ReviewItem heading: what its group is called; article: the one it was read from; figure: the row whose picture it shows; blocks: the first and last block of its article it was read from; at: the printed page, where the label needs one to tell it apart; fields: the readings the GM may type over; judge: what is still missed after they did; retell: what it is called after they did */
/** @typedef {{key: string, label: string, kind: import("./readings.mjs").Kind, read: string, said: string, flag: boolean, long: boolean, type: string}} ReviewField read: the book's reading as text; said: the one the import will write */
/** @typedef {Partial<ReviewItem> & {label: string, names?: [string, string][]}} Told what the review says of an entry, over what every item has; names: its rows', by their keys */

/** Each kind of entry's group in the review, in the book's chapter colours. */
const GROUPS = /** @type {Record<string, {group: string, colour: string}>} */ ({
  foes: { group: "foes", colour: "var(--sots-extras-c-foe)" },
  standins: { group: "foes", colour: "var(--sots-extras-c-foe)" },
  tables: { group: "notes", colour: "var(--sots-extras-c-group-notes)" },
  specials: { group: "notes", colour: "var(--sots-extras-c-group-notes)" },
  hero: { group: "heroes", colour: "var(--sots-extras-c-ink)" },
  npc: { group: "people", colour: "var(--sots-extras-c-group-people)" },
  readaloud: { group: "people", colour: "var(--sots-extras-c-group-people)" },
  art: { group: "art", colour: "var(--sots-extras-c-slate)" },
  rules: { group: "rules", colour: "var(--sots-extras-c-group-rules)" },
  abilities: { group: "notes", colour: "var(--sots-extras-c-group-notes)" },
  chapter: { group: "notes", colour: "var(--sots-extras-c-group-notes)" },
  allegiances: { group: "notes", colour: "var(--sots-extras-c-group-notes)" },
  professions: { group: "notes", colour: "var(--sots-extras-c-group-notes)" },
  equipment: { group: "items", colour: "var(--sots-extras-c-group-items)" },
  ability: { group: "items", colour: "var(--sots-extras-c-group-items)" },
  weapons: { group: "items", colour: "var(--sots-extras-c-group-items)" },
  adventure: { group: "adventure", colour: "var(--sots-extras-c-handout)" },
  start: { group: "adventure", colour: "var(--sots-extras-c-handout)" },
  questions: { group: "adventure", colour: "var(--sots-extras-c-handout)" },
});

/** A kind of entry's group, and its colour. */
export const groupOf = (/** @type {string} */ kind) => GROUPS[kind] ?? { group: "other", colour: "var(--sots-extras-c-slate)" };

/** What a page of the PDF is called: by the number printed on it, or, before page 1, by its place. */
export const printedAt = (/** @type {number} */ page, /** @type {Register|undefined} */ reg) => {
  const n = page - (reg?.book.folio ?? 0);
  return n > 0 ? t("ArtOn", { page: String(n) }) : t("FrontPage", { n: String(page) });
};

/** A value as its field shows it. */
export const asText = (/** @type {unknown} */ v) => (Array.isArray(v) ? v.join("\n") : textOf(v));

/** The most letters a one-line field or a label shows. */
const LINE = 60;

/** The most letters of a line read aloud its label shows. */
const READ_ALOUD = 40;

/** What a reading is called: an ability's by its own name, a rule's as the rules form has it. */
export function nameOf(/** @type {string} */ key) {
  const [kind, ability] = key.split("ability.", 2);
  if (!kind && ability) return abilityName(ability);
  return RULES.some((r) => r.key === key) ? ruleName(key) : labelOf(key);
}

/** What was not found, in words: a reading by its name, a sentence as it is. */
export const missedOf = (/** @type {string[]} */ misses) => misses.map((m) => (m.includes(" ") ? m : nameOf(m)));

/**
 * A reading for the GM to check, and to type over.
 * @param {string} key
 * @param {import("./readings.mjs").Kind} kind
 * @param {unknown} found
 * @param {unknown} said
 * @returns {ReviewField}
 */
export const fieldFor = (key, kind, found, said) => ({ key, kind, label: nameOf(key), read: asText(found), said: asText(said), flag: kind === "flag", long: kind === "list" || asText(said).length > LINE || asText(said).includes("\n"), type: kind === "number" ? "number" : "text" });

/**
 * What the review shows of a foe: its values to type over, and what it does.
 * @param {ReturnType<typeof import("./book-read.mjs").typedFoe>} fields
 */
export const foeReview = ({ update, read: found, specials, attacks, misses }) => ({
  fields: Object.entries(update).filter(([, v]) => typeof v === "string" || typeof v === "number").map(([k, v]) => fieldFor(k, typeof v === "number" ? "number" : "text", found[k], v)),
  lines: [...attacks.map((a) => `${a.ability}: +${a.bonus}`), ...specials.map((s) => s.name + (s.cost ? ` (${s.cost})` : ""))],
  misses,
  low: misses.length > 0,
});

/**
 * An adventure's scenes, each with its clues under it, to check and keep or leave.
 * @param {Shelf} reg
 * @param {string} key the adventure's entry
 * @param {import("./clues.mjs").TypedScene[]} scenes
 * @returns {ReviewItem[]}
 */
export const tellingItems = (reg, key, scenes) => scenes.flatMap((scene) => {
  const clues = scene.sections.flatMap((x) => x.clues);
  const line = { group: "scenes", colour: "var(--sots-extras-c-group-scenes)", page: scene.from, box: null, thumb: "" };
  return [
    { ...line, key: reviewKey(reg, key, `scene:${scene.n}`), label: scene.title, lines: [t("Clues", { n: String(clues.length) }), ...(scene.revelation ? [scene.revelation] : [])], misses: [], low: false },
    ...clues.map((c) => {
      const who = c.general ? [t("Anyone")] : [...c.abilities.map(abilityName), ...c.allegiances];
      return { ...line, key: reviewKey(reg, key, `clue:${c.id}`), label: clueName(c, abilityName), lines: [c.text, ...(c.gm ? [`GM: ${c.gm}`] : []), who.join(", ")], misses: who.length ? [] : ["who"], low: !who.length, sub: true };
    }),
  ];
});

/** The order the review leads in: what the GM checks most, the book's people and foes, then its art. */
const REVIEW = ["foes", "standins", "tables", "hero", "npc", "readaloud", "art", "rules", "abilities", "specials", "allegiances", "chapter", "adventure", "start", "questions"];

/** The row of the rules table a picture goes in, such as `dangerLevels.2.img`, in words. */
function rowOfCell(/** @type {string} */ cell) {
  const [table, row] = cell.split(".");
  return t("TableRow", { table: game.i18n?.localize(`SOTS-EXTRAS.Rules.Table.${table}.Title`) ?? table, n: String(Number(row) + 1) });
}

/** @type {(job: Reading, key: string, entry: Entry) => Promise<Told>} */
async function tellArt(job, _key, entry) {
  const blob = job.wordsOnly ? null : await pictureOf(job, entry, 1);
  return { label: t(`Use.${entry.use}`), at: printedAt(entry.page, job.reg), thumb: blob ? URL.createObjectURL(blob) : "", misses: blob || job.wordsOnly ? [] : ["picture"], box: entry.cut ?? null };
}

/** @type {(job: Reading, key: string, entry: Entry) => Promise<Told>} */
async function tellEquipment(job, key, entry) {
  const found = await readEquipment(job, entry);
  return {
    label: `${categoryOf(entry)?.name ?? key}: ${found.length}`,
    misses: [...(found.length ? [] : ["entries"]), ...missing(entry, found), ...found.flatMap((e) => e.misses.map((field) => `${e.name}: ${field}`))],
    lines: found.map((e) => e.name),
    names: found.map((e) => [e.row.key, e.name]),
  };
}

/** @type {(job: Reading, key: string, entry: Entry) => Promise<Told>} */
async function tellWeapons(job, _key, entry) {
  const found = await readWeapons(job, entry);
  return {
    label: `${t(`Weapons.${entry.category}`)}: ${found.length}`,
    misses: found.length ? [] : ["rows"],
    lines: found.map((w) => [w.name, w.size, w.price, w.modifier < 0 ? w.modifier : `+${w.modifier}`, ...w.tags].filter(Boolean).join("; ")),
  };
}

/**
 * An entry that is a list of sections.
 * @param {(job: Reading, n: string) => string} label
 * @returns {(job: Reading, key: string, entry: Entry) => Promise<Told>}
 */
const tellSections = (label) => async (job, _key, entry) => {
  const found = await readSections(job, entry);
  return { label: label(job, String(found.length)), misses: missing(entry, found), lines: found.map((s) => s.name), names: found.map((s) => [s.row.key, s.name]) };
};

/**
 * An entry that is a list of named things: foes another book prints, tables to roll on.
 * @param {string} label the label's text key
 * @param {(job: Reading, entry: Entry) => Promise<{key: string, name: string}[]>} readList
 * @returns {(job: Reading, key: string, entry: Entry) => Promise<Told>}
 */
const tellNamed = (label, readList) => async (job, _key, entry) => {
  const found = await readList(job, entry);
  return { label: t(label, { n: String(found.length) }), misses: found.filter((x) => !x.name).map((x) => x.key), lines: found.map((x) => x.name) };
};

/** @type {(job: Reading, key: string, entry: Entry) => Promise<Told>} */
async function tellRules(job, key, entry) {
  const typed = typedFor(job.reg, key);
  /** @type {ReviewField[]} */
  const fields = [];
  const misses = [];
  let { page } = entry;
  for (const [field, op] of Object.entries(entry.fields ?? {})) {
    page = Number(op.page);
    // the same reading the write makes
    const got = ruleValue(runOp(op, await runsOf(job, page)));
    fields.push(fieldFor(field, kindOfOp(op.op), got, typed[field] ?? got));
    if (got === null && typed[field] === undefined) misses.push(field);
  }
  const effects = await readEffects(job, entry);
  const montages = await readMontages(job, entry);
  return { label: t("RulesValues"), page, fields, misses: [...misses, ...effects.misses, ...montages.misses], lines: [...effects.rows, ...montages.rows].map((r) => String(r.name)), judge: () => fields.filter((f) => f.said === "").map((f) => f.key) };
}

/** @type {(job: Reading, key: string, entry: Entry) => Promise<Told>} */
async function tellChapter(job, _key, entry) {
  const { title, places, hooks, people, misses } = await readChapter(job, entry);
  const pins = entry.map ? [t("Pins", { n: String(pinsOf(places).length + (entry.map.also ?? []).length) })] : [];
  return { label: title, misses, lines: [...places.map((p) => p.name), ...people.map((p) => p.name), ...(hooks.length ? [t("Hooks", { n: String(hooks.length) })] : []), ...pins] };
}

/** @type {(job: Reading, key: string, entry: Entry) => Promise<Told>} */
async function tellSpecials(job, _key, entry) {
  const list = await readSpecials(job, entry);
  return { label: t("SpecialsJournal", { book: job.reg.book.label }), misses: list.length ? [] : ["list"], lines: list.map((s) => `${s.name}: ${s.note || s.cost}`) };
}

/**
 * An adventure, with its scenes and clues to check on their own: the chapters it will write, read as the write reads them.
 * @param {Reading} job
 * @param {string} key
 * @param {Entry} entry
 * @returns {Promise<Told & {scenes: ReviewItem[]}>}
 */
async function tellAdventure(job, key, entry) {
  const label = await adventureTitle(job, key);
  if (!entry.flow) return { label, misses: ["flow"], scenes: [] };
  const [from, to] = entry.flow.pages;
  const folio = job.reg.book.folio ?? 0;
  const { blocks } = await adventureText(job, entry);
  const scenes = await readScenes(job, entry, blocks);
  const chapters = chaptersOf(blocks, label);
  return {
    label,
    retell: () => adventureTitle(job, key),
    page: from,
    lines: [t("Pages", { from: String(from - folio), to: String(to - folio) }), ...(chapters.length ? [t("Chapters", { n: String(chapters.length) }), t("Scenes", { n: String(scenes.length) })] : [])],
    misses: [...(chapters.length ? [] : ["flow"]), ...unread(entry, blocks)],
    scenes: tellingItems(job.reg, key, scenes),
  };
}

/**
 * What an entry of fields is called.
 * @param {Reading} job
 * @param {string} key
 * @param {Entry} entry
 * @param {Record<string, any>} values
 */
async function fieldsLabel(job, key, entry, values) {
  switch (entry.kind) {
    case "start":
      if (entry.scene === undefined) return t("TitleScene", { adventure: String(values.title ?? job.reg.book.label) });
      return t("SceneAsks", { adventure: await adventureTitle(job, String(entry.adventure)), n: String(entry.scene) });
    case "readaloud": return t("ReadAloud", { name: String(values.text ?? key).slice(0, READ_ALOUD) });
    default: return String(values.name ?? key).split("\n")[0].slice(0, LINE);
  }
}

/**
 * The smallest box that holds them all.
 * @param {import("./register.mjs").Box[]} boxes
 */
const round = (boxes) => (boxes.length ? { x0: Math.min(...boxes.map((b) => b.x0)), y0: Math.min(...boxes.map((b) => b.y0)), x1: Math.max(...boxes.map((b) => b.x1)), y1: Math.max(...boxes.map((b) => b.y1)) } : null);

/** @type {(job: Reading, key: string, entry: Entry) => Promise<Told>} */
async function tellFields(job, key, entry) {
  const readIn = await readValues(job, key, entry);
  if (!readIn) return { label: key, misses: [t("NoAnchor")] };
  const { values, read: found, ops } = readIn;
  // the part of the page the entry reads, to show against it
  const boxes = Object.values(ops).flat().flatMap((op) => (op.boxes ?? [op.box]).map((/** @type {any} */ b) => ({ page: op.page ?? entry.page, ...b })));
  return {
    label: await fieldsLabel(job, key, entry, values),
    misses: missesOf(entry, values),
    fields: Object.entries(ops).map(([k, op]) => fieldFor(k, Array.isArray(op) ? "list" : kindOfOp(op.op), found[k], values[k])),
    judge: () => missesOf(entry, { ...found, ...typedFor(job.reg, key) }),
    retell: () => fieldsLabel(job, key, entry, { ...found, ...typedFor(job.reg, key) }),
    box: round(boxes.filter((b) => Number(b.page) === entry.page)),
  };
}

/** @type {(job: Reading, key: string, entry: Entry) => Promise<Told>} */
async function tellQuestions(job, _key, entry) {
  const found = await readQuestions(job, entry);
  const retell = async () => t("OpenQuestions", { adventure: await adventureTitle(job, String(entry.adventure)) });
  return { label: await retell(), retell, misses: found.filter((q) => !q.name).map((q) => q.key), lines: found.map((q) => [q.name, ...q.options].join("; ")) };
}

/**
 * What tells of each kind of entry; any other is a set of fields on a page.
 * @type {Partial<Record<string, (job: Reading, key: string, entry: Entry) => Promise<Told & {scenes?: ReviewItem[]}>>>}
 */
const TELLS = {
  art: tellArt,
  equipment: tellEquipment,
  weapons: tellWeapons,
  abilities: tellSections(({ reg }) => t("AbilitiesJournal", { book: reg.book.label })),
  professions: tellSections((_job, n) => t("Professions", { n })),
  allegiances: tellSections((_job, n) => t("Allegiances", { n })),
  standins: tellNamed("StandIns", readAway),
  tables: tellNamed("RollTables", readTables),
  rules: tellRules,
  chapter: tellChapter,
  specials: tellSpecials,
  adventure: tellAdventure,
  questions: tellQuestions,
};

/**
 * A bestiary: each foe to check and keep on its own.
 * @param {Reading} job
 * @param {string} key
 * @param {Entry} entry
 * @param {ReviewItem} plain
 * @returns {Promise<ReviewItem[]>}
 */
async function tellFoes(job, key, entry, plain) {
  const found = await readFoes(job, key, entry);
  if (!found.length) return [{ ...plain, misses: ["foes"], low: true }];
  return found.map(({ key: own, row, page, boxes, fields }) => ({ ...plain, key: own, label: String(fields.update.name), page, box: round(boxes.filter((b) => b.page === page).slice(0, 1)), ...foeReview(fields), figure: row }));
}

/**
 * A picture says whose it is, or which of its page's: a page may have several.
 * @param {ReviewItem[]} items
 * @param {[string, Entry][]} figures
 * @param {Map<string, string>} names what a picture may show, by its key
 */
function tellApart(items, figures, names) {
  /** @type {Map<string, ReviewItem[]>} */
  const alike = new Map();
  for (const [key, e] of figures) {
    const item = items.find((i) => i.key === key);
    if (!item) continue;
    const name = e.cell ? rowOfCell(e.cell) : names.get(String(e.of ?? e.foe ?? e.npc ?? e.hero ?? e.faction));
    if (name) item.label += `: ${name}`;
    const row = `${item.label} ${item.page}`;
    alike.set(row, [...(alike.get(row) ?? []), item]);
  }
  for (const same of alike.values()) if (same.length > 1) for (const [i, item] of same.entries()) item.label += `, ${i + 1}`;
}

/**
 * Reads every entry of a book without writing anything, so the GM can check
 * each against its page first. An entry that misses a value is a low match.
 * @param {Register} reg
 * @param {any} pdf
 * @param {boolean} [wordsOnly] leaves the pictures for the import to find or miss
 * @returns {Promise<ReviewItem[]>}
 */
export async function reviewBook(reg, pdf, wordsOnly = false) {
  /** @type {Reading} */
  const job = { reg, pdf, pages: pdf.found.runs, wordsOnly };
  const rank = (/** @type {Entry} */ e) => (REVIEW.indexOf(e.kind) + REVIEW.length + 1) % (REVIEW.length + 1);
  /** @type {ReviewItem[]} */
  const items = [];
  /** @type {ReviewItem[]} the adventure's scenes and clues, listed after the rest */
  const sceneItems = [];
  /** @type {Map<string, string>} what a picture may show, by its key */
  const names = new Map();
  // an adventure's title scene and questions stand under it, before the next one
  const keys = Object.keys(reg.entries);
  const ofOne = (/** @type {Entry} */ e) => groupOf(e.kind).group === "adventure";
  const place = (/** @type {string} */ key, /** @type {Entry} */ e) => (ofOne(e) ? keys.indexOf(e.kind === "adventure" ? key : String(e.adventure)) : 0);
  const part = (/** @type {Entry} */ e) => (ofOne(e) ? REVIEW.indexOf("adventure") : rank(e));
  for (const [key, entry] of Object.entries(reg.entries).sort(([k, a], [l, b]) => part(a) - part(b) || place(k, a) - place(l, b) || rank(a) - rank(b))) {
    /** @type {ReviewItem} */
    const plain = { key, ...groupOf(entry.kind), label: key, page: entry.page, box: null, thumb: "", lines: [], misses: [], low: false, fields: [] };
    if (entry.kind === "foes") items.push(...(await tellFoes(job, key, entry, plain)));
    else {
      const { scenes = [], names: rows = [], ...told } = /** @type {Told & {scenes?: ReviewItem[]}} */ (await (TELLS[entry.kind] ?? tellFields)(job, key, entry));
      const item = { ...plain, ...told };
      items.push({ ...item, low: item.misses.length > 0 });
      sceneItems.push(...scenes);
      for (const [row, name] of rows) names.set(row, name);
    }
  }
  items.push(...sceneItems);
  // a foe or person shows the figure the book draws them with
  const figures = Object.entries(reg.entries).filter(([, e]) => e.kind === "art");
  for (const item of items) {
    const figure = figures.find(([, e]) => (item.figure ? e.foe === item.figure : e.npc === item.key || e.hero === item.key));
    if (figure) item.thumb = items.find((i) => i.key === figure[0])?.thumb ?? "";
    names.set(item.figure ?? item.key, item.label);
  }
  tellApart(items, figures, names);
  return items;
}
