/**
 * Holds every shipped register to its schema (scripts/importer/register.mjs): known
 * keys only, and no string over 60 characters, so no book prose ships. Run by
 * `npm run check`.
 */
import fs from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { CATEGORIES } from "../scripts/gumshoe/categories.mjs";
import { RULES } from "../scripts/rules/schema.mjs";
import { columnsOf } from "../scripts/rules/table-schema.mjs";
import { INVESTIGATIVE } from "../scripts/sheet/layout.mjs";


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
const LAYOUT = ["anchor", "fields"];
const ANCHOR = ["text", "x", "y"];
const BOX = ["x0", "y0", "x1", "y1"];
const OPS = { text: ["op", "box"], value: ["op", "box", "pattern"], flag: ["op", "box", "pattern"], words: ["op", "box", "pattern"], dots: ["op", "box"], mark: ["op", "box", "text"], bullets: ["op", "boxes"] };

/** @type {string[]} */
const problems = [];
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
 * @param {string} where
 * @param {Record<string, any>} fields
 */
const fieldsOk = (where, fields) => {
  for (const [field, op] of Object.entries(fields ?? {})) {
    const keys = OPS[/** @type {keyof OPS} */ (op.op)];
    if (!keys) problems.push(`${where}.${field}: unknown op`);
    else {
      // an op may read another page than its entry's
      only(`${where}.${field}`, op, keys, ["page"]);
      for (const box of op.boxes ?? [op.box]) only(`${where}.${field} box`, box, BOX);
    }
  }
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
    only(`${where} layout ${name} anchor`, /** @type {any} */ (layout).anchor, ANCHOR);
    fieldsOk(`${where} layout ${name}`, /** @type {any} */ (layout).fields);
  }
  if (reg.schema !== "sots-register/1") problems.push(`${where}: schema ${reg.schema}`);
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
      for (const [field, op] of Object.entries(e.fields ?? {})) {
        only(`${where} ${key}.${field}`, op, ["op", "page", "boxes"]);
        if (/** @type {any} */ (op).op !== "bullets") problems.push(`${where} ${key}.${field}: an abilities list is read with the bullets op`);
        for (const box of /** @type {any} */ (op).boxes ?? []) only(`${where} ${key}.${field} box`, box, BOX);
      }
    } else if (e.kind === "art") {
      // stored art is named by its size; drawn art by the part of the page cut out
      only(`${where} ${key}`, e, e.cut ? ["kind", "page", "use", "cut"] : ["kind", "page", "width", "height", "use"], e.cut ? [] : ["crop", "foe", "npc", "caption"]);
      if (e.cut) only(`${where} ${key} cut`, e.cut, BOX);
      // a foe entry's key, or one foe of a bestiary by its key in the review
      const bestiary = String(e.foe ?? "").match(/^foe:(\w+)\.[0-9a-z]+(?:-\d+)?$/)?.[1];
      if (e.foe && (bestiary ? reg.entries[bestiary]?.kind !== "foes" : reg.entries[e.foe]?.kind !== "foe")) problems.push(`${where} ${key}: foe ${e.foe} is not a foe entry`);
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
      // a run of stat blocks, read by their labels
      only(`${where} ${key}`, e, ["kind", "page", "at"], ["world"]);
      only(`${where} ${key} at`, e.at, ["pages", "split", "top", "bottom", "left", "right", "heading"], ["splits", "areas", "traps"]);
    } else if (e.kind === "specials") {
      // a table of special abilities, its columns measured from its heading
      only(`${where} ${key}`, e, ["kind", "page", "list"]);
      only(`${where} ${key} list`, e.list, ["pages", "heading", "left", "cost", "text", "right", "bottom", "gap"], ["does", "uses", "or", "feat", "innate"]);
      for (const d of e.list?.does ?? []) only(`${where} ${key} list does`, d, ["stat", "says"], ["lasts", "n"]);
      for (const u of e.list?.uses ?? []) only(`${where} ${key} list uses`, u, ["most", "back", "says"]);
    } else if (e.kind === "rules") {
      only(`${where} ${key}`, e, ["kind", "page", "fields"]);
      for (const [field, op] of Object.entries(e.fields ?? {})) {
        const lands = landing(field);
        if (!lands) problems.push(`${where} ${key}.${field}: not a rules value or table cell`);
        const text = lands?.text;
        // text is a box read whole, or the words a pattern picks out of it
        const picked = text && /** @type {any} */ (op).op === "words";
        only(`${where} ${key}.${field}`, op, text && !picked ? ["op", "page", "box"] : ["op", "page", "box", "pattern"], lands?.keys ? ["keys"] : picked || lands?.flag ? [] : text ? ["part"] : ["words"]);
        for (const k of Object.values(/** @type {any} */ (op).keys ?? {})) if (!lands?.keys?.includes(k)) problems.push(`${where} ${key}.${field}: ${k} is none of the column's choices`);
        if (lands?.keys && !(/** @type {any} */ (op).op === "words" && /** @type {any} */ (op).keys)) problems.push(`${where} ${key}.${field}: a choice is read with the words op and its keys`);
        const want = text ? "text" : lands?.flag ? "flag" : "value";
        if (!picked && /** @type {any} */ (op).op !== want) problems.push(`${where} ${key}.${field}: this rules cell is read with the ${want} op`);
        only(`${where} ${key}.${field} box`, /** @type {any} */ (op).box, BOX);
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
      only(`${where} ${key}`, e, ["kind", "page", "layout"]);
      if (!reg.layouts?.[e.layout]) problems.push(`${where} ${key}: no layout ${e.layout}`);
    } else {
      only(`${where} ${key}`, e, ["kind", "page", "fields"]);
      fieldsOk(`${where} ${key}`, e.fields);
    }
  }
  short(where, reg);
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log("register: ok");
