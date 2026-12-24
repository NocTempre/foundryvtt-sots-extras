/**
 * Holds every shipped register to its schema (scripts/importer/register.mjs): known
 * keys only, every value read at a place (docs/REGISTER.md), and no string over
 * 60 characters, so no book prose ships. The online articles' registers
 * (register/web/) are held to the same rows, their places told in blocks. Run
 * by `npm run check`.
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { CATEGORIES } from "../scripts/gumshoe/categories.mjs";
import { WEB_SCHEMA } from "../scripts/importer/article.mjs";
import { SCHEMA } from "../scripts/importer/register.mjs";
import { DOES } from "../scripts/rules/does-math.mjs";
import { RULES } from "../scripts/rules/schema.mjs";
import { columnsOf } from "../scripts/rules/table-schema.mjs";
import { ABILITIES } from "../scripts/sheet/abilities.mjs";
import { INVESTIGATIVE, TRACKS } from "../scripts/sheet/layout.mjs";


/** Each rules table's columns, by table id, from its declaration file. */
const TABLE_COLUMNS = new Map(
  await Promise.all(
    fs.readdirSync("scripts/rules/tables").map(async (f) => {
      const spec = (await import(pathToFileURL(path.resolve("scripts/rules/tables", f)).href)).default;
      return /** @type {const} */ ([spec.id, { spec, columns: columnsOf(spec) }]);
    }),
  ),
);

/**
 * What a register field lands in: a rules key, or a table cell `<table>.<row>.<column>`.
 * Null where it lands nowhere; `text` where it is read as words, `flag` where as yes or no, `keys` where as one of these.
 * @param {string} field
 * @returns {{text: boolean, flag?: boolean, keys?: string[]} | null}
 */
function landing(field) {
  const [id, row, key] = field.split(".");
  if (row === undefined) {
    const rule = RULES.find((r) => r.key === field);
    return rule ? { text: Boolean(rule.text) } : null;
  }
  const table = TABLE_COLUMNS.get(id ?? "");
  const column = table?.columns.find((c) => c.key === key);
  const at = Number(row);
  if (!table || !column || !Number.isInteger(at) || at < 0 || (table.spec.fixed && at >= table.spec.fixed)) return null;
  if (table.spec.none?.[key ?? ""]?.includes(at)) return null;
  if (column.type === "string" || column.type === "text") return { text: true };
  if (column.type === "choice") return { text: true, keys: column.choices ?? [] };
  if (column.type === "boolean") return { text: false, flag: true };
  return column.type === "integer" || column.type === "number" ? { text: false } : null;
}

/** The titles the importer has a journal name for. */
const CHAPTERS = JSON.parse(fs.readFileSync("lang/en/importer.json", "utf8"))["SOTS-EXTRAS"].Import.Chapter;

const DIR = "register";
const MAX = 60;
const TOP = ["schema", "pdfjs", "book", "entries"];
const TOP_OPTIONAL = ["layouts"];
const BOOK = ["id", "label", "short", "folio", "pages", "probe"];
const PROBE = ["page", "box", "text"];
const LAYOUT = ["at", "fields"];
const AT = ["x", "y"];
const BOX = ["x0", "y0", "x1", "y1"];
/** What each op may hold besides its place. */
const OPS = /** @type {Record<string, string[]>} */ ({ text: ["word", "whole"], name: ["word"], number: ["word", "signed"], flag: ["word"], pick: ["word", "key"], bullets: [], dots: [], mark: ["text"] });

/** @type {string[]} */
const problems = [];
/** Whether the register being checked is an online article's: a place is a block, and there is no page. */
let online = false;
/**
 * @param {string} where
 * @param {any} obj
 * @param {string[]} keys
 */
const only = (where, obj, keys, optional = /** @type {string[]} */ ([])) => {
  for (const k of Object.keys(obj ?? {})) if (!keys.includes(k) && !optional.includes(k)) problems.push(`${where}: unknown key ${k}`);
  for (const k of keys) if (!(k in (obj ?? {}))) problems.push(`${where}: missing ${k}`);
};
/**
 * One op: known, at a place, and with nothing the reader does not take.
 * @param {string} where
 * @param {any} op
 * @param {string[]} [kinds] the ops this one may be
 */
const opOk = (where, op, kinds = Object.keys(OPS)) => {
  const extra = OPS[op?.op];
  if (!extra || !kinds.includes(op.op)) return void problems.push(`${where}: read with the ${op?.op} op, not ${kinds.join(" or ")}`);
  only(where, op, online ? ["op"] : ["op", op.boxes ? "boxes" : "box"], [online ? "block" : "page", ...extra]);
  if (op.op === "pick" && op.key === undefined) problems.push(`${where}: a pick with no key`);
  if (online && op.block !== undefined && !(Number.isInteger(op.block) && op.block >= 0)) problems.push(`${where}: a block is counted from 0`);
  if (!online) for (const box of op.boxes ?? [op.box]) only(`${where} box`, box, BOX, op.boxes ? ["page"] : []);
  const n = (/** @type {any} */ v) => Number.isInteger(v) && v >= -1;
  const stretch = (/** @type {any} */ v) => Array.isArray(v) && v.length === 2 && v.every(n);
  if (op.word !== undefined && !n(op.word) && !stretch(op.word) && !(Array.isArray(op.word) && op.word.length && op.word.every(stretch))) problems.push(`${where}: word is a number, a stretch or a list of stretches`);
};
/**
 * @param {string} where
 * @param {Record<string, any>} fields
 */
const fieldsOk = (where, fields) => {
  for (const [field, op] of Object.entries(fields ?? {})) opOk(`${where}.${field}`, op);
};
const TEXT = ["text", "name"];
/**
 * What a special does: the module's own stat, its number read off the page.
 * @param {string} where
 * @param {any} row
 */
const doesOk = (where, row) => {
  for (const { n, ...d } of row.does ?? []) {
    only(`${where} does`, d, ["stat"], ["lasts", "of"]);
    if (!DOES.includes(d.stat)) problems.push(`${where}: no special does ${d.stat}`);
    if (typeof n === "string" ? !OWN.includes(n) : n !== undefined && n !== 1) opOk(`${where} does`, n, ["number"]);
  }
  if (row.uses) {
    only(`${where} uses`, row.uses, ["most", "back"]);
    opOk(`${where} uses`, row.uses.most, ["number"]);
  }
};
/** The foe's own numbers a special may go by. */
const OWN = ["health", "morale", "modifier"];
const STATS = TRACKS.flatMap((x) => [x.key, x.threshold, x.soak]);
const FOE_NUMBERS = [...STATS, "alertness", "stealth", "refresh"];
/**
 * A stat block.
 * @param {string} where
 * @param {any} row
 * @param {(key: string) => boolean} isSpecial whether a key is one of the book's list of specials
 */
const foeOk = (where, row, isSpecial) => {
  only(where, row, ["key", ...(online ? ["block"] : ["page", "boxes"]), "fields"], ["id", "one", "many", "none", "alt", "attacks", "specials", "pools", "notes"]);
  for (const box of row.boxes ?? []) only(`${where} box`, box, BOX, ["page"]);
  only(`${where} fields`, row.fields, ["name"], ["called", "tagline", "healthPerHero", "moralePerHero", ...FOE_NUMBERS]);
  for (const [field, op] of Object.entries(row.fields ?? {})) opOk(`${where}.${field}`, op, FOE_NUMBERS.includes(field) ? ["number"] : field.endsWith("PerHero") ? ["flag"] : TEXT);
  if (row.many) opOk(`${where} many`, row.many.n, ["number"]);
  for (const track of row.none ?? []) if (!TRACKS.some((x) => x.key === track)) problems.push(`${where}: no track ${track}`);
  for (const [stat, alt] of Object.entries(row.alt ?? {})) {
    if (!STATS.includes(stat)) problems.push(`${where}: no number ${stat}`);
    opOk(`${where} alt ${stat}`, alt.n, ["number"]);
    opOk(`${where} alt ${stat}`, alt.when, TEXT);
  }
  for (const a of row.attacks ?? []) {
    only(`${where} attack`, a, ["ability", "tracks"], ["bonus", "modifier", "fixed", "note"]);
    for (const k of ["bonus", "modifier", "fixed"]) if (a[k]) opOk(`${where} attack ${k}`, a[k], ["number"]);
    for (const op of a.note ?? []) opOk(`${where} attack note`, op, TEXT);
  }
  for (const s of row.specials ?? []) {
    only(`${where} special`, s, [], ["special", "name", "cost", "note", "does", "uses", "together", "lasts", "asks", "besides"]);
    if (s.special ? !isSpecial(s.special) : !s.name) problems.push(`${where}: a special with no name, or not in the book's list: ${s.special}`);
    if (s.name) opOk(`${where} special`, s.name, TEXT);
    for (const k of ["cost", "together"]) if (s[k]) opOk(`${where} special ${k}`, s[k], ["number"]);
    for (const op of s.note ?? []) opOk(`${where} special note`, op, TEXT);
    doesOk(`${where} special`, s);
  }
  for (const p of row.pools ?? []) {
    only(`${where} pool`, p, ["name", "n"]);
    opOk(`${where} pool`, p.name, TEXT);
    opOk(`${where} pool`, p.n, ["number"]);
  }
  for (const op of (row.notes ?? []).flat()) opOk(`${where} note`, op, TEXT);
};
/**
 * A ready-made hero printed as lines of text.
 * @param {string} where
 * @param {any} row
 */
const heroOk = (where, row) => {
  only(where, row, ["key", "block", "fields"], ["ratings", "ancestry", "allegiances", "best", "gear", "spheres", "affects", "weapons"]);
  only(`${where} fields`, row.fields, ["name", "adjectives", "health", "morale"], ["profession", ...STATS]);
  for (const [field, op] of Object.entries(row.fields ?? {})) opOk(`${where}.${field}`, op, STATS.includes(field) ? ["number"] : TEXT);
  for (const [key, op] of Object.entries(row.ratings ?? {})) {
    if (!ABILITIES.some((a) => a.key === key)) problems.push(`${where}: no ability ${key}`);
    opOk(`${where} rating ${key}`, op, ["number"]);
  }
  for (const a of [...(row.allegiances ?? []), ...(row.ancestry ? [{ side: "for", ...row.ancestry }] : [])]) {
    only(`${where} line`, a, ["side", "name", "n"]);
    if (!["for", "against"].includes(a.side)) problems.push(`${where}: no side ${a.side}`);
    opOk(`${where} line`, a.name, TEXT);
    opOk(`${where} line`, a.n, ["number"]);
  }
  for (const op of [...(row.best ?? []), ...(row.gear ?? []), ...(row.spheres ?? [])]) opOk(`${where} list`, op, TEXT);
  for (const track of row.affects ?? []) if (!TRACKS.some((x) => x.key === track)) problems.push(`${where}: no track ${track}`);
  for (const w of row.weapons ?? []) {
    only(`${where} weapon`, w, ["ability", "modifier"], ["name"]);
    opOk(`${where} weapon`, w.modifier, ["number"]);
    if (w.name) opOk(`${where} weapon`, w.name, TEXT);
  }
};
/**
 * An Ancestry an article gives.
 * @param {string} where
 * @param {any} row
 */
const ancestryOk = (where, row) => {
  only(where, row, ["key", "block", "abilities", "own", "note"], ["forbidden", "faction"]);
  for (const key of [...(row.abilities ?? []), ...(row.forbidden ?? [])]) if (!ABILITIES.some((a) => a.key === key)) problems.push(`${where}: no ability ${key}`);
  only(`${where} own`, row.own, ["name", "text"]);
  for (const op of [row.own?.name, ...(row.own?.text ?? []), ...(row.note ?? []), ...(row.faction ?? [])]) opOk(`${where} text`, op, TEXT);
};
/**
 * @param {string} where
 * @param {any} value
 */
const short = (where, value) => {
  if (typeof value === "string" && value.length > MAX) problems.push(`${where}: a string over ${MAX} characters`);
  // what every glyph a PDF cannot name reads as: it tells nothing apart
  else if (typeof value === "string" && value.includes("\ufffd")) problems.push(`${where}: an unreadable glyph`);
  else if (value && typeof value === "object") for (const [k, v] of Object.entries(value)) short(`${where}.${k}`, v);
};

for (const file of fs.existsSync(DIR) ? fs.readdirSync(DIR).filter((f) => f.endsWith(".json") && f !== "index.json") : []) {
  const where = path.join(DIR, file);
  const reg = JSON.parse(fs.readFileSync(where, "utf8"));
  only(where, reg, TOP, TOP_OPTIONAL);
  for (const [name, layout] of Object.entries(reg.layouts ?? {})) {
    only(`${where} layout ${name}`, layout, LAYOUT);
    only(`${where} layout ${name} at`, /** @type {any} */ (layout).at, AT);
    fieldsOk(`${where} layout ${name}`, /** @type {any} */ (layout).fields);
  }
  /** @type {Set<string>} every row's key: neutral, and one of a kind in the book */
  const keys = new Set();
  const rowsOf = (/** @type {string} */ kind) => Object.values(reg.entries ?? {}).filter((e) => e.kind === kind).flatMap((e) => e.rows ?? []);
  for (const row of Object.values(reg.entries ?? {}).flatMap((e) => /** @type {any} */ (e).rows ?? [])) {
    if (!/^[a-z]+\d+$/.test(row.key)) problems.push(`${where}: row key ${row.key} is not neutral`);
    if (keys.has(row.key)) problems.push(`${where}: two rows with the key ${row.key}`);
    keys.add(row.key);
  }
  if (reg.schema !== SCHEMA) problems.push(`${where}: schema ${reg.schema}`);
  only(`${where} book`, reg.book, BOOK);
  only(`${where} probe`, reg.book?.probe, PROBE);
  only(`${where} probe box`, reg.book?.probe?.box, BOX);
  for (const [key, entry] of Object.entries(reg.entries ?? {})) {
    if (!/^[a-z]+\d+$/.test(key)) problems.push(`${where}: entry key ${key} is not neutral`);
    const e = /** @type {any} */ (entry);
    if (e.kind === "equipment") {
      // a chapter of entries, each with labelled lines over its text, in one of the module's equipment categories
      only(`${where} ${key}`, e, ["kind", "page", "category", "entries"]);
      only(`${where} ${key} entries`, e.entries, ["flow", "has"], ["labelled", "tail", "found", "shared", "marks", "boxes", "weapon", "tags", "staged"]);
      if (e.entries.staged) only(`${where} ${key} staged`, e.entries.staged, ["from", "fields"]);
      for (const kind of e.entries.shared ?? []) only(`${where} ${key} shared`, kind, ["names", "found"]);
      only(`${where} ${key} flow`, e.entries.flow, ["pages", "split", "top", "bottom", "headings"], ["left", "right", "omit", "labels", "gap"]);
      const fields = CATEGORIES[e.category]?.fields;
      if (!fields) problems.push(`${where} ${key}: no equipment category ${e.category}`);
      for (const field of [...Object.keys(e.entries.labelled ?? {}), ...Object.keys(e.entries.found ?? {}), ...Object.keys(e.entries.staged?.fields ?? {}), ...(e.entries.shared ?? []).flatMap((/** @type {any} */ kind) => Object.keys(kind.found ?? {})), ...Object.keys(e.entries.marks ?? {})]) if (fields && !(field in fields)) problems.push(`${where} ${key}: the ${e.category} category has no field ${field}`);
      for (const box of e.entries.boxes ?? []) only(`${where} ${key} box`, box, ["page", ...BOX]);
    } else if (e.kind === "weapons") {
      only(`${where} ${key}`, e, ["kind", "page", "category", "table"]);
      only(`${where} ${key} table`, e.table, ["page", "rows", "columns", "bands"], ["thrown"]);
      only(`${where} ${key} columns`, e.table.columns, ["name", "size", "range", "price", "modifier", "tags"]);
    } else if (e.sections) {
      // a chapter read in full, cut at its headings
      if (!["abilities", "allegiances", "professions"].includes(e.kind)) problems.push(`${where} ${key}: a ${e.kind} entry has no sections`);
      only(`${where} ${key}`, e, ["kind", "page", "sections"]);
      only(`${where} ${key} sections`, e.sections, ["flow"], ["opens", "ends", "boxes"]);
      only(`${where} ${key} flow`, e.sections.flow, ["pages", "split", "top", "bottom", "headings"], ["left", "right", "omit"]);
      for (const box of e.sections.boxes ?? []) only(`${where} ${key} box`, box, ["page", ...BOX], ["section"]);
    } else if (e.kind === "abilities") {
      only(`${where} ${key}`, e, ["kind", "page", "fields"]);
      for (const [field, op] of Object.entries(e.fields ?? {})) opOk(`${where} ${key}.${field}`, op, ["bullets"]);
    } else if (e.kind === "art") {
      // stored art is named by its size; drawn art by the part of the page cut out
      only(`${where} ${key}`, e, e.cut ? ["kind", "page", "use", "cut"] : ["kind", "page", "width", "height", "use"], e.cut ? [] : ["crop", "foe", "npc", "caption"]);
      if (e.cut) only(`${where} ${key} cut`, e.cut, BOX);
      if (e.foe && !rowsOf("foes").some((r) => r.key === e.foe)) problems.push(`${where} ${key}: foe ${e.foe} is no foe's row`);
      if (e.npc && reg.entries[e.npc]?.kind !== "npc") problems.push(`${where} ${key}: npc ${e.npc} is not an npc entry`);
      if (e.caption) only(`${where} ${key} caption`, e.caption, BOX);
      if (e.crop) only(`${where} ${key} crop`, e.crop, BOX);
    } else if (e.kind === "adventure") {
      only(`${where} ${key}`, e, ["kind", "page", "flow", "leads"], ["clues"]);
      only(`${where} ${key} flow`, e.flow, ["pages", "split", "top", "bottom", "headings"], ["left", "right", "omit"]);
      only(`${where} ${key} leads`, e.leads, ["scene", "leadIn", "leadOut"], ["kind"]);
      if (e.clues) only(`${where} ${key} clues`, e.clues, ["scene", "general", "core", "ally", "any"], ["follow", "path", "aliases", "wild", "revelation", "places"]);
      if (e.clues?.places) only(`${where} ${key} places`, e.clues.places, ["within", "next", "name"]);
    } else if (e.kind === "chapter") {
      // a chapter kept as the GM's journal, its plot hooks as clues
      only(`${where} ${key}`, e, ["kind", "page", "title", "flow"], ["hooks", "pictures", "boxes"]);
      for (const box of e.boxes ?? []) only(`${where} ${key} box`, box, ["page", ...BOX]);
      if (!CHAPTERS[e.title]) problems.push(`${where} ${key}: no label for a chapter titled ${e.title}`);
      only(`${where} ${key} flow`, e.flow, ["pages", "split", "top", "bottom", "headings"], ["left", "right", "omit", "asides", "notes", "labels"]);
      for (const box of e.flow.asides ?? []) only(`${where} ${key} aside`, box, ["page", ...BOX]);
      for (const box of e.pictures ?? []) only(`${where} ${key} picture`, box, ["page", ...BOX], ["spread"]);
    } else if (e.kind === "foes") {
      only(`${where} ${key}`, e, ["kind", "page", "rows"], ["world"]);
      for (const row of e.rows ?? []) foeOk(`${where} ${row.key}`, row, (s) => rowsOf("specials").some((r) => r.key === s));
    } else if (e.kind === "specials") {
      // what the book's foes can do
      only(`${where} ${key}`, e, ["kind", "page", "rows"]);
      for (const row of e.rows ?? []) {
        only(`${where} ${row.key}`, row, ["key", "page", "fields"], ["does", "uses", "asks"]);
        only(`${where} ${row.key} fields`, row.fields, ["name", "text"], ["cost", "orCost", "note"]);
        for (const [field, op] of Object.entries(row.fields ?? {})) opOk(`${where} ${row.key}.${field}`, op, field.toLowerCase().endsWith("cost") ? ["number"] : TEXT);
        doesOk(`${where} ${row.key}`, row);
      }
    } else if (e.kind === "rules") {
      only(`${where} ${key}`, e, ["kind", "page", "fields"]);
      for (const [field, op] of Object.entries(e.fields ?? {})) {
        const lands = landing(field);
        if (!lands) problems.push(`${where} ${key}.${field}: not a rules value or table cell`);
        if (lands) opOk(`${where} ${key}.${field}`, op, lands.keys ? ["pick"] : lands.text ? TEXT : lands.flag ? ["flag"] : ["number", "pick"]);
        if (op.op === "pick" && lands?.keys && !lands.keys.includes(op.key)) problems.push(`${where} ${key}.${field}: ${op.key} is none of the column's choices`);
      }
    } else if (e.kind === "ability") {
      // an ability a book adds to the printed ones: its name, its text, and the printed group it stands in
      only(`${where} ${key}`, e, ["kind", "page", "group", "fields"]);
      only(`${where} ${key} fields`, e.fields, ["name", "text"]);
      fieldsOk(`${where} ${key}`, e.fields);
      if (!INVESTIGATIVE.some((g) => g.group === e.group)) problems.push(`${where} ${key}: no ability group ${e.group}`);
    } else if (e.kind === "npc" || e.kind === "readaloud") {
      // a person the book names without stats, or a line read aloud, and the scene they belong to
      only(`${where} ${key}`, e, ["kind", "page", "scene", "fields"], e.kind === "readaloud" ? ["speaker"] : []);
      fieldsOk(`${where} ${key}`, e.fields);
      const want = e.kind === "npc" ? ["name"] : ["text"];
      for (const f of want) if (!e.fields?.[f]) problems.push(`${where} ${key}: missing field ${f}`);
      if (e.speaker && reg.entries[e.speaker]?.kind !== "npc") problems.push(`${where} ${key}: speaker ${e.speaker} is not an npc entry`);
    } else if (e.kind === "start") {
      // an adventure's title scene: the questions the table answers first, and the adventure's own title where it is not the book's
      only(`${where} ${key}`, e, ["kind", "page", "adventure", "fields"]);
      fieldsOk(`${where} ${key}`, e.fields);
      only(`${where} ${key} fields`, e.fields, ["questions"], ["title"]);
      if (e.fields?.questions?.op !== "bullets") problems.push(`${where} ${key}.questions: the questions are read with the bullets op`);
      if (reg.entries[e.adventure]?.kind !== "adventure") problems.push(`${where} ${key}: adventure ${e.adventure} is not an adventure entry`);
    } else if (e.layout) {
      only(`${where} ${key}`, e, ["kind", "page", "layout", "at"]);
      only(`${where} ${key} at`, e.at, AT);
      if (!reg.layouts?.[e.layout]) problems.push(`${where} ${key}: no layout ${e.layout}`);
    } else {
      only(`${where} ${key}`, e, ["kind", "page", "fields"]);
      fieldsOk(`${where} ${key}`, e.fields);
    }
  }
  short(where, reg);
}

online = true;
const sites = JSON.parse(fs.readFileSync(path.join(DIR, "web", "index.json"), "utf8"));
for (const file of fs.readdirSync(path.join(DIR, "web")).filter((f) => f !== "index.json")) {
  const where = path.join(DIR, "web", file);
  const reg = JSON.parse(fs.readFileSync(where, "utf8"));
  if (!sites.includes(path.basename(file, ".json"))) problems.push(`${where}: not in the list of sites`);
  only(where, reg, ["schema", "site", "articles"], ["reading"]);
  const posts = [...(reg.reading ?? []), .../** @type {any[]} */ (Object.values(reg.articles ?? {})).map((a) => a.post)];
  if (!posts.every(Number.isInteger) || new Set(posts).size !== posts.length) problems.push(`${where}: an article is listed twice, or by no number`);
  if (reg.schema !== WEB_SCHEMA) problems.push(`${where}: schema ${reg.schema}`);
  only(`${where} site`, reg.site, ["id", "label", "host"], ["by"]);
  /** @type {string[]} every key in the site's register: neutral, and one of a kind */
  const keys = [];
  for (const [key, article] of /** @type {[string, any][]} */ (Object.entries(reg.articles ?? {}))) {
    only(`${where} ${key}`, article, ["post", "shape"], ["sort", "tag", "by", "foes", "heroes", "ancestry"]);
    if (article.sort && !["adventure", "ancestry"].includes(article.sort)) problems.push(`${where} ${key}: no list of ${article.sort}`);
    if (article.tag && !["playtest", "optional"].includes(article.tag)) problems.push(`${where} ${key}: no tag ${article.tag}`);
    if (article.by) opOk(`${where} ${key} by`, article.by);
    if (!/^[0-9a-z]+$/.test(article.shape)) problems.push(`${where} ${key}: ${article.shape} is no mark of an article's shape`);
    keys.push(key, ...[...(article.foes ?? []), ...(article.heroes ?? []), ...(article.ancestry ? [article.ancestry] : [])].map((r) => r.key));
    for (const row of article.foes ?? []) foeOk(`${where} ${row.key}`, row, () => false);
    for (const row of article.heroes ?? []) heroOk(`${where} ${row.key}`, row);
    if (article.ancestry) ancestryOk(`${where} ${article.ancestry.key}`, article.ancestry);
  }
  for (const key of keys) if (!/^[a-z]+\d+$/.test(key)) problems.push(`${where}: key ${key} is not neutral`);
  if (new Set(keys).size !== keys.length) problems.push(`${where}: a key is used twice`);
  short(where, reg);
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log("register: ok");
