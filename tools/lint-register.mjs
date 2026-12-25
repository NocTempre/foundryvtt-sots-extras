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
import { ASK_KINDS, ASK_LEAVES } from "../scripts/rules/group-ask-math.mjs";
import { groupKey, NEEDS } from "../scripts/rules/ranks-math.mjs";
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
 * A setting chapter's places, its people and its map, each named by a key.
 * @param {string} where
 * @param {any} e
 */
function placesOk(where, e) {
  const keys = new Set((e.rows ?? []).map((/** @type {any} */ r) => r.key));
  for (const row of e.rows ?? []) {
    only(`${where} ${row.key}`, row, ["key", "page", "x", "y"], ["under", "of", "pins"]);
    for (const to of [row.under, row.of]) if (to && !keys.has(to)) problems.push(`${where} ${row.key}: ${to} is no row of the chapter`);
    if (row.pins && !e.map) problems.push(`${where} ${row.key}: a pin and no map`);
  }
  for (const row of e.people ?? []) {
    only(`${where} ${row.key}`, row, ["key", "page", "x", "y", "name"]);
    // with no box it reads the paragraph at the row's own spot
    opOk(`${where} ${row.key}.name`, row.name, ["name"], true);
  }
  if (!e.map) return;
  only(`${where} map`, e.map, ["page", ...BOX], ["spread", "also"]);
  for (const pin of e.map.also ?? []) only(`${where} map pin`, pin, ["to", "x", "y"]);
}

/**
 * What a register field lands in: a rules key, or a table cell `<table>.<row>.<column>`.
 * Null where it lands nowhere; `text` where it is read as words, `flag` where as yes or no, `keys` where as one of these.
 * @param {string} field
 * @returns {{text: boolean, flag?: boolean, keys?: string[]} | null}
 */
function landing(field) {
  const [id, row, key] = field.split(".");
  if (!field.includes(".")) {
    const rule = RULES.find((r) => r.key === field);
    return rule ? { text: Boolean(rule.text) } : null;
  }
  const table = TABLE_COLUMNS.get(id);
  const column = table?.columns.find((c) => c.key === key);
  const at = Number(row);
  if (!table || !column || !Number.isInteger(at) || at < 0 || (table.spec.fixed && at >= table.spec.fixed)) return null;
  if (table.spec.none?.[key]?.includes(at)) return null;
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
/** The equipment categories, by a name that may be none of them. */
const CATEGORY = /** @type {Partial<Record<string, {fields: Partial<Record<string, {type?: string}>>}>>} */ (CATEGORIES);
const BOX = ["x0", "y0", "x1", "y1"];
/** What each op may hold besides its place. */
const OPS = /** @type {Partial<Record<string, string[]>>} */ ({ text: ["word", "whole", "split"], name: ["word", "split"], number: ["word", "signed", "split"], flag: ["word"], pick: ["word", "key"], bullets: [], dots: [], rings: ["of"], ring: ["of"], mark: ["text"] });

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
 * @param {boolean} [own] whether it may read its row's own paragraph, with no place of its own
 */
const opOk = (where, op, kinds = Object.keys(OPS), own = false) => {
  const extra = OPS[op?.op];
  if (!extra || !kinds.includes(op.op)) {
    void problems.push(`${where}: read with the ${op?.op} op, not ${kinds.join(" or ")}`);
    return;
  }
  const placed = Boolean(op.box || op.boxes);
  only(where, op, online || (own && !placed) ? ["op"] : ["op", op.boxes ? "boxes" : "box"], [online ? "block" : "page", ...extra]);
  if (["rings", "ring"].includes(op.op) && !(Number.isInteger(op.of) && op.of > 0 && op.box)) problems.push(`${where}: a row of rings with no box, or no count of them`);
  if (op.op === "pick" && op.key === undefined) problems.push(`${where}: a pick with no key`);
  if (online && op.block !== undefined && !(Number.isInteger(op.block) && op.block >= 0)) problems.push(`${where}: a block is counted from 0`);
  if (!online) for (const box of op.boxes ?? (op.box || !own ? [op.box] : [])) only(`${where} box`, box, BOX, op.boxes ? ["page"] : []);
  const n = (/** @type {any} */ v) => Number.isInteger(v) && v >= -1;
  const stretch = (/** @type {any} */ v) => Array.isArray(v) && v.length === 2 && v.every(n);
  if (op.word !== undefined && !n(op.word) && !stretch(op.word) && !(Array.isArray(op.word) && op.word.length && op.word.every(stretch))) problems.push(`${where}: word is a number, a stretch or a list of stretches`);
};
/** An op that reads its row's own paragraph, or a place. */
const ownOk = (/** @type {string} */ where, /** @type {any} */ op, /** @type {string[]} */ kinds) => {
  opOk(where, op, kinds, true);
};
/**
 * @param {string} where
 * @param {Record<string, any>|undefined} fields
 */
const fieldsOk = (where, fields) => {
  for (const [field, op] of Object.entries(fields ?? {})) opOk(`${where}.${field}`, op);
};
const TEXT = ["text", "name"];
/** The ops that may fill what a rules field lands in. */
const opsInto = (/** @type {NonNullable<ReturnType<typeof landing>>} */ { keys, text, flag }) => {
  if (keys) return ["pick"];
  if (text) return TEXT;
  return flag ? ["flag"] : ["number", "pick"];
};
/** The effects the module's rules know by a key of their own; any other's is neutral. */
const KNOWN = ["flashback", "blinded", "held", "strangled", "prone"];
/**
 * A book's ready-made effects: the module's own words for what each does, and its name at a place.
 * @param {string} where
 * @param {any[]} rows
 */
const effectsOk = (where, rows) => {
  const columns = TABLE_COLUMNS.get("effects")?.columns ?? [];
  const keys = ABILITIES.map((a) => a.key);
  for (const row of rows) {
    const at = `${where} ${row.key}`;
    only(at, row, ["key", "page", "name", "icon", "stat", "lasts"], columns.map((c) => c.key));
    if (!/^effect\d+$/u.test(row.key) && !KNOWN.includes(row.key)) problems.push(`${at}: the key is not neutral`);
    if (rows.filter((r) => r.key === row.key).length > 1) problems.push(`${at}: two effects with the key`);
    opOk(`${at} name`, row.name, TEXT);
    if (row.n) opOk(`${at} n`, row.n, ["number"]);
    if (!/^[a-z\d-]+$/u.test(row.icon)) problems.push(`${at}: no icon ${row.icon}`);
    for (const c of columns) {
      const value = row[c.key];
      if (value === undefined || ["key", "name", "icon", "n"].includes(c.key)) continue;
      const isWrong = () => {
        if (c.type === "boolean") return value !== true;
        return c.choices ? !c.choices.includes(value) : ![...keys, "high-repute", "any", "maneuver"].includes(value);
      };
      if (isWrong()) problems.push(`${at}: ${c.key} is no ${value}`);
    }
  }
};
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
 * @param {boolean} [form] whether it is another form of a foe, not one of its own
 */
const foeOk = (where, row, isSpecial, form = false) => {
  only(where, row, [...(form ? [] : ["key"]), ...(online ? ["block"] : ["page", "boxes"]), "fields"], [...(form ? [] : ["id", ...(online ? [] : ["as", "forms"])]), "one", "many", "none", "alt", "attacks", "specials", "pools", "notes", "ends"]);
  for (const box of row.boxes ?? []) only(`${where} box`, box, BOX, ["page"]);
  only(`${where} fields`, row.fields, ["name"], ["called", "tagline", "healthPerHero", "moralePerHero", ...FOE_NUMBERS]);
  const opsFor = (/** @type {string} */ field) => {
    if (FOE_NUMBERS.includes(field)) return ["number"];
    return field.endsWith("PerHero") ? ["flag"] : TEXT;
  };
  for (const [field, op] of Object.entries(row.fields ?? {})) opOk(`${where}.${field}`, op, opsFor(field));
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
  if (row.as) opOk(`${where} as`, row.as, TEXT);
  if (row.ends) {
    only(`${where} ends`, row.ends, ["name"], ["hit", "maneuver"]);
    opOk(`${where} ends`, row.ends.name, TEXT);
    if (row.ends.hit) opOk(`${where} ends`, row.ends.hit, ["number"]);
    if (row.ends.maneuver) opOk(`${where} ends`, row.ends.maneuver, ["flag"]);
  }
  for (const [i, own] of (row.forms ?? []).entries()) foeOk(`${where} form ${i + 1}`, own, isSpecial, true);
};
/**
 * One thing a beat asks of the heroes: its kind and abilities the module's own, its numbers read off the page.
 * @param {string} where
 * @param {any} ask
 */
const askOk = (where, ask) => {
  only(where, ask, ["kind", "keys"], ["name", "difficulty", "damage", "track", "leaves", "ends", "need", "most", "or"]);
  if (!ASK_KINDS.includes(ask.kind)) problems.push(`${where}: no ask of kind ${ask.kind}`);
  if (ask.leaves && !ASK_LEAVES.includes(ask.leaves)) problems.push(`${where}: a failure leaves no ${ask.leaves}`);
  if (ask.track && !TRACKS.some((x) => x.key === ask.track)) problems.push(`${where}: no track ${ask.track}`);
  for (const pick of [...(ask.keys ?? []), ...[ask.ends, ask.or].filter(Boolean).map((x) => x.key)]) {
    opOk(where, pick, ["pick"]);
    if (!ABILITIES.some((a) => a.key === pick?.key)) problems.push(`${where}: no ability ${pick?.key}`);
  }
  for (const op of [ask.name, ask.damage].filter(Boolean)) opOk(where, op, TEXT);
  for (const op of [ask.difficulty, ask.need, ask.most, ask.ends?.n, ask.or?.n].filter(Boolean)) opOk(where, op, ["number"]);
};
/** What each sort of an adventure's rows holds besides its spot: what it must, then what it may. */
const TELLINGS = /** @type {Partial<Record<string, [string[], string[]]>>} */ ({
  scene: [["n"], ["kind", "starts", "montage", "ins", "outs", "foes", "many", "tables"]],
  beat: [[], ["montage", "place", "name", "note", "tables", "grid", "either", "asks"]],
  clue: [["text"], ["id", "finders", "general", "together", "core", "note", "gm", "after", "to", "meant", "costs"]],
  foe: [["foe"], []],
  reveal: [[], []],
  skip: [[], []],
  end: [[], []],
});
/**
 * A scene, a beat, a clue or what stands between them.
 * @param {string} where
 * @param {any} row
 * @param {any[]} rows the adventure's
 * @param {(key: string) => boolean} isFoe whether a key is a stat block's
 * @param {(key: string) => boolean} isHero whether a key is a ready-made hero's entry
 * @param {(key: string) => boolean} isTable whether a key is a table to roll on
 */
const tellingOk = (where, row, rows, isFoe, isHero, isTable) => {
  const holds = TELLINGS[row.is];
  if (!holds) {
    void problems.push(`${where}: a row is ${Object.keys(TELLINGS).join(", ")}, not ${row.is}`);
    return;
  }
  only(where, row, ["key", "is", ...(online ? ["block"] : ["page", "x", "y"]), ...holds[0]], holds[1]);
  const names = (/** @type {string[]} */ keys, /** @type {string[]} */ kinds) => {
    for (const k of keys) if (!rows.some((r) => r.key === k && kinds.includes(r.is))) problems.push(`${where}: ${k} is no ${kinds.join(" or ")}`);
  };
  names([...(row.ins ?? []), ...(row.outs ?? [])], ["scene"]);
  names(row.to ?? [], ["scene", "beat"]);
  names(row.after ? [row.after] : [], ["clue"]);
  for (const k of [...(row.foes ?? []), ...(row.foe ? [row.foe] : [])]) if (!isFoe(k)) problems.push(`${where}: ${k} is no stat block`);
  for (const k of row.meant ?? []) if (!isHero(k)) problems.push(`${where}: ${k} is no hero`);
  for (const k of row.tables ?? []) if (!isTable(k)) problems.push(`${where}: ${k} is no table to roll on`);
  for (const op of (row.grid ?? []).flat()) opOk(`${where} grid`, op, TEXT);
  for (const [i, ask] of (row.asks ?? []).entries()) askOk(`${where} ask ${i + 1}`, ask);
  for (const [k, many] of Object.entries(row.many ?? {})) {
    if (!row.foes?.includes(k)) problems.push(`${where}: so many of ${k}, which it does not bring`);
    only(`${where} many`, many, ["n"], ["perHero"]);
    opOk(`${where} many`, many.n, ["number"]);
  }
  if (row.is === "clue" && !row.general && !row.finders?.length) problems.push(`${where}: a clue nobody finds`);
  for (const op of [row.kind, row.starts, row.name, row.note, row.text, ...(row.gm ?? [])]) if (op) ownOk(where, op, TEXT);
  for (const op of row.finders ?? []) {
    ownOk(where, op, ["name", "pick"]);
    if (op.op === "pick" && !ABILITIES.some((a) => a.key === op.key)) problems.push(`${where}: no ability ${op.key}`);
  }
  if (row.core) ownOk(where, row.core, ["flag"]);
  if (row.costs) only(`${where} costs`, row.costs, [], ["health", "morale"]);
  for (const op of Object.values(row.costs ?? {})) ownOk(where, op, TEXT);
};
/**
 * An adventure an article tells: its rows and people, all within the blocks of its text.
 * @param {string} where
 * @param {any} story
 * @param {any[]} foes the article's
 */
const storyOk = (where, story, foes) => {
  only(where, story, ["key", "text", "rows"], ["omit", "people"]);
  const [from, to] = story.text ?? [];
  if (!(from <= to)) problems.push(`${where}: its text ends before it starts`);
  const rows = story.rows ?? [];
  if (new Set(rows.map((/** @type {any} */ r) => r.key)).size !== rows.length) problems.push(`${where}: two rows with one key`);
  for (const row of rows) {
    tellingOk(`${where} ${row.key}`, row, rows, (k) => foes.some((f) => f.key === k), () => false, () => false);
    if (!(row.block >= from && row.block <= to)) problems.push(`${where} ${row.key}: outside its text`);
  }
  for (const p of story.people ?? []) {
    only(`${where} ${p.key}`, p, ["key", "scene", "block", "fields"]);
    only(`${where} ${p.key} fields`, p.fields, ["name", "biography"]);
    if (!rows.some((/** @type {any} */ r) => r.is === "scene" && r.n === p.scene)) problems.push(`${where} ${p.key}: no scene ${p.scene}`);
    for (const op of [p.fields?.name, p.fields?.biography].flat()) opOk(`${where} ${p.key}`, op, TEXT);
  }
};
/** How a chapter's pages are laid out. */
const FLOW = ["pages", "split", "top", "bottom", "headings"];
/**
 * A thing a chapter or a list tells of: where its heading stands, or the places of its name and text.
 * @param {string} where
 * @param {any} row
 * @param {any} e its entry
 */
const thingOk = (where, row, e) => {
  if (row.end) {
    only(where, row, ["key", "end", "page", "x", "y"]);
    return;
  }
  const own = { abilities: ["ability"], professions: ["group"] }[/** @type {string} */ (e.kind)] ?? [];
  const mayHave = () => {
    if (e.kind === "equipment") return ["labels", "fields", "weapon", "ranks"];
    return e.flow ? [] : ["more"];
  };
  only(where, row, ["key", "page", ...(e.flow ? ["x", "y"] : ["fields"]), ...own], mayHave());
  if (row.ability && !ABILITIES.some((a) => a.key === row.ability)) problems.push(`${where}: no ability ${row.ability}`);
  if (row.group && !INVESTIGATIVE.some((g) => g.group === row.group)) problems.push(`${where}: no ability group ${row.group}`);
  for (const spot of row.labels ?? []) only(`${where} label`, spot, ["x", "y"], ["page"]);
  if (!e.flow) only(`${where} fields`, row.fields, ["name", "text"], Object.keys(CATEGORY[e.category]?.fields ?? {}));
  for (const [field, value] of Object.entries(row.fields ?? {})) {
    const type = CATEGORY[e.category]?.fields[field]?.type;
    if (e.flow && !type) problems.push(`${where}: the ${e.category} category has no field ${field}`);
    const opsOf = () => {
      if (type === "number") return ["number"];
      return type === "checkbox" ? ["flag"] : [...TEXT, "number"];
    };
    for (const op of [value].flat()) if (op !== 0) opOk(`${where}.${field}`, op, opsOf());
  }
  for (const m of row.more ?? []) {
    only(`${where} more`, m, ["text"], ["label"]);
    for (const op of Object.values(m)) opOk(`${where} more`, op, TEXT);
  }
  if (row.weapon) {
    only(`${where} weapon`, row.weapon, ["modifier"], ["tags"]);
    for (const op of [row.weapon.modifier, ...Object.values(row.weapon.tags ?? {})]) opOk(`${where} weapon`, op, ["number", "flag"]);
  }
  for (const r of row.ranks ?? []) {
    const needs = /** @type {Partial<Record<string, string[]>>} */ (NEEDS)[r.kind];
    if (!needs) {
      problems.push(`${where} ranks: no kind ${r.kind}`);
      continue;
    }
    only(`${where} ranks`, r, ["kind", ...needs], r.kind === "repute" ? ["low"] : []);
    for (const key of needs) opOk(`${where} ranks`, r[key], [key === "n" ? "number" : "pick"]);
    for (const key of needs.filter((k) => k !== "n")) if (!ABILITIES.some((a) => a.key === r[key]?.key) && !(key === "from" && INVESTIGATIVE.some((g) => groupKey(g.group) === r[key]?.key))) problems.push(`${where} ranks: no ability ${r[key]?.key}`);
  }
};
/** What an adventure's rewards are of. */
const REWARDS = ["advance", "wealth", "favor", "grudge", "ally", "enemy"];
/**
 * An adventure's own rewards, and its maps with their rooms.
 * @param {string} where
 * @param {any} e the entry
 * @param {(key: string) => any} entryOf
 */
const partsOk = (where, e, entryOf) => {
  if (e.rewards) only(`${where} rewards`, e.rewards, ["page", "rows"]);
  for (const row of e.rewards?.rows ?? []) {
    only(`${where} reward`, row, ["kind", "n"], ["name", "when"]);
    if (!REWARDS.includes(row.kind)) problems.push(`${where}: no reward of the kind ${row.kind}`);
    opOk(`${where} reward`, row.n, ["number"]);
    for (const op of [row.name, row.when]) if (op) opOk(`${where} reward`, op, TEXT);
  }
  const has = (/** @type {string} */ is, /** @type {string} */ k) => (e.rows ?? []).some((/** @type {any} */ r) => r.key === k && r.is === is);
  for (const map of e.maps ?? []) {
    only(`${where} map`, map, ["art", "scenes", "rooms", "ways"]);
    if (entryOf(map.art)?.use !== "map") problems.push(`${where}: ${map.art} is no map`);
    for (const k of map.scenes ?? []) if (!has("scene", k)) problems.push(`${where}: ${k} is no scene of it`);
    for (const room of map.rooms ?? []) {
      only(`${where} room`, room, ["key", "name", "x", "y"], ["n"]);
      for (const op of [room.name, room.n]) if (op) opOk(`${where} ${room.key}`, op, TEXT);
    }
    for (const way of map.ways ?? []) {
      only(`${where} way`, way, ["a", "b"], ["needs"]);
      for (const k of [way.a, way.b]) if (!map.rooms.some((/** @type {any} */ r) => r.key === k)) problems.push(`${where}: a way to ${k}, which is no room there`);
      for (const k of way.needs ?? []) if (!has("clue", k)) problems.push(`${where}: a way needs ${k}, which is no clue of it`);
    }
  }
};
/** Whether a stamp is one a foe of some register has. */
const isPrinted = (/** @type {string} */ stamp) => {
  const [book, ...own] = stamp.split(".");
  const file = path.join(DIR, `${book}.json`);
  const other = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : { entries: {} };
  return Object.values(other.entries).some((e) => /** @type {any} */ (e).kind === "foes" && /** @type {any} */ (e).rows.some((/** @type {any} */ r) => (r.id ?? r.key) === own.join(".")));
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
 * What the designer may lend from an article's Ancestry or Profession.
 * @param {string} where
 * @param {any[]|undefined} rows
 * @param {string[]} own the abilities the article brings itself
 */
const piecesOk = (where, rows, own = []) => {
  for (const piece of rows ?? []) {
    only(`${where} piece`, piece, ["is", "text"], ["abilities"]);
    if (!["always", "spend", "gear", "ally", "swap"].includes(piece.is)) problems.push(`${where}: no piece of ${piece.is}`);
    if ((piece.is === "swap") !== (piece.abilities?.length === 2)) problems.push(`${where}: a swap, and only a swap, names two abilities`);
    for (const key of piece.abilities ?? []) if (!own.includes(key) && !ABILITIES.some((a) => a.key === key)) problems.push(`${where}: no ability ${key}`);
    opOk(`${where} piece`, piece.text, TEXT);
  }
};
/**
 * An Ancestry an article gives.
 * @param {string} where
 * @param {any} row
 */
const ancestryOk = (where, row) => {
  only(where, row, ["key", "block", "abilities", "own", "note"], ["forbidden", "faction", "stands", "pieces"]);
  piecesOk(where, row.pieces);
  if (row.stands && row.stands.length !== row.abilities.length + 1) problems.push(`${where}: what an ability stands for is told for each of them`);
  for (const key of [...(row.abilities ?? []), ...(row.forbidden ?? [])]) if (!ABILITIES.some((a) => a.key === key)) problems.push(`${where}: no ability ${key}`);
  only(`${where} own`, row.own, ["name", "text"]);
  for (const op of [row.own?.name, ...(row.own?.text ?? []), ...(row.note ?? []), ...(row.faction ?? []), ...(row.stands ?? [])]) opOk(`${where} text`, op, TEXT);
};
/**
 * A Profession, an ability, a Talent or a table an article brings.
 * @param {string} where
 * @param {any} row
 * @param {string[]} own the abilities the article brings, by key
 */
const extraOk = (where, row, own) => {
  only(where, row, ["key", "kind", "block", "text"], ["name", "abilities", "own", "does", "social", "pieces"]);
  piecesOk(where, row.pieces, own);
  // only a table may go by the article's title
  if (!row.name && row.kind !== "table") problems.push(`${where}: no name`);
  if (!["profession", "ability", "talent", "sphere", "name", "table"].includes(row.kind)) problems.push(`${where}: no kind ${row.kind}`);
  for (const key of [...(row.abilities ?? []), ...(row.social ?? [])]) if (!ABILITIES.some((a) => a.key === key)) problems.push(`${where}: no ability ${key}`);
  for (const key of row.own ?? []) if (!own.includes(key)) problems.push(`${where}: the article brings no ${key}`);
  for (const flag of row.does ?? []) if (!["opens", "wracks", "choose"].includes(flag)) problems.push(`${where}: an ability does no ${flag}`);
  for (const op of [...(row.name ? [row.name] : []), ...(row.text ?? [])]) opOk(`${where} text`, op, TEXT);
};
/**
 * @param {string} where
 * @param {any} value
 */
const short = (where, value) => {
  if (typeof value === "string" && value.length > MAX) problems.push(`${where}: a string over ${MAX} characters`);
  // what every glyph a PDF cannot name reads as: it tells nothing apart
  else if (typeof value === "string" && value.includes("\u{FFFD}")) problems.push(`${where}: an unreadable glyph`);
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
    if (!/^[a-z]+\d+$/u.test(row.key)) problems.push(`${where}: row key ${row.key} is not neutral`);
    if (keys.has(row.key)) problems.push(`${where}: two rows with the key ${row.key}`);
    keys.add(row.key);
  }
  if (reg.schema !== SCHEMA) problems.push(`${where}: schema ${reg.schema}`);
  only(`${where} book`, reg.book, BOOK);
  only(`${where} probe`, reg.book?.probe, PROBE);
  only(`${where} probe box`, reg.book?.probe?.box, BOX);
  for (const [key, entry] of Object.entries(reg.entries ?? {})) {
    if (!/^[a-z]+\d+$/u.test(key)) problems.push(`${where}: entry key ${key} is not neutral`);
    const e = /** @type {any} */ (entry);
    if (["abilities", "allegiances", "professions", "equipment"].includes(e.kind)) {
      // things told one after another: a chapter cut at their headings, or a list's items
      only(`${where} ${key}`, e, ["kind", "page", "rows", ...(e.kind === "equipment" ? ["category"] : [])], ["flow", "boxes"]);
      if (e.flow) only(`${where} ${key} flow`, e.flow, FLOW, ["left", "right", "omit", "gap"]);
      if (e.kind === "equipment" && !CATEGORY[e.category]) problems.push(`${where} ${key}: no equipment category ${e.category}`);
      for (const box of e.boxes ?? []) {
        only(`${where} ${key} box`, box, ["page", ...BOX], ["row"]);
        if (box.row && !e.rows.some((/** @type {any} */ r) => r.key === box.row)) problems.push(`${where} ${key}: a box of ${box.row}, which is no row here`);
      }
      for (const row of e.rows ?? []) thingOk(`${where} ${row.key}`, row, e);
    } else if (e.kind === "weapons") {
      only(`${where} ${key}`, e, ["kind", "page", "category", "rows"]);
      for (const row of e.rows ?? []) {
        only(`${where} ${row.key}`, row, ["key", "page", "fields"], ["ranges", "tags", "thrown"]);
        only(`${where} ${row.key} fields`, row.fields, ["name", "size", "modifier"], ["price"]);
        for (const [field, op] of Object.entries(row.fields ?? {})) opOk(`${where} ${row.key}.${field}`, op, field === "modifier" ? ["number"] : TEXT);
        for (const op of [...(row.ranges ?? []), ...(row.thrown ? [row.thrown] : [])]) opOk(`${where} ${row.key} range`, op, ["pick"]);
        for (const op of row.tags ?? []) opOk(`${where} ${row.key} tag`, op, TEXT);
      }
    } else if (e.kind === "art") {
      // stored art is named by its size; drawn art by the part of the page cut out
      only(`${where} ${key}`, e, e.cut ? ["kind", "page", "use", "cut"] : ["kind", "page", "width", "height", "use"], e.cut ? [] : ["crop", "foe", "npc", "hero", "caption"]);
      if (e.use === "map" && !e.cut) problems.push(`${where} ${key}: a map is cut from its page, for its rooms' places`);
      if (e.cut) only(`${where} ${key} cut`, e.cut, BOX);
      if (e.foe && !rowsOf("foes").some((r) => r.key === e.foe)) problems.push(`${where} ${key}: foe ${e.foe} is no foe's row`);
      if (e.npc && reg.entries[e.npc]?.kind !== "npc") problems.push(`${where} ${key}: npc ${e.npc} is not an npc entry`);
      if (e.hero && reg.entries[e.hero]?.kind !== "hero") problems.push(`${where} ${key}: hero ${e.hero} is not a hero entry`);
      if (e.caption) only(`${where} ${key} caption`, e.caption, BOX);
      if (e.crop) only(`${where} ${key} crop`, e.crop, BOX);
    } else if (e.kind === "adventure") {
      only(`${where} ${key}`, e, ["kind", "page", "flow", "rows"], ["wild", "rewards", "maps", "boxes"]);
      for (const box of e.boxes ?? []) only(`${where} ${key} box`, box, ["page", ...BOX]);
      only(`${where} ${key} flow`, e.flow, FLOW, ["left", "right", "omit", "breaks", "joins"]);
      for (const spot of [...(e.flow.breaks ?? []), ...(e.flow.joins ?? [])]) only(`${where} ${key} break`, spot, ["page", "x", "y"]);
      for (const wild of e.wild ?? []) if (!ABILITIES.some((a) => a.key === wild)) problems.push(`${where} ${key}: no ability ${wild}`);
      for (const row of e.rows ?? []) tellingOk(`${where} ${row.key}`, row, e.rows, (k) => [...rowsOf("foes"), ...rowsOf("standins")].some((f) => f.key === k), (k) => reg.entries[k]?.kind === "hero", (k) => rowsOf("tables").some((f) => f.key === k));
      partsOk(`${where} ${key}`, e, (k) => reg.entries[k]);
    } else if (e.kind === "chapter") {
      // a chapter kept as the GM's journal, its plot hooks as clues
      only(`${where} ${key}`, e, ["kind", "page", "title", "flow"], ["pictures", "boxes", "rows", "people", "map"]);
      placesOk(`${where} ${key}`, e);
      for (const box of e.boxes ?? []) only(`${where} ${key} box`, box, ["page", ...BOX]);
      if (!CHAPTERS[e.title]) problems.push(`${where} ${key}: no label for a chapter titled ${e.title}`);
      only(`${where} ${key} flow`, e.flow, ["pages", "split", "top", "bottom", "headings"], ["left", "right", "omit", "asides", "notes", "labels"]);
      for (const spot of e.flow.labels ?? []) only(`${where} ${key} label`, spot, ["page", "x", "y"]);
      for (const box of e.flow.asides ?? []) only(`${where} ${key} aside`, box, ["page", ...BOX]);
      for (const box of e.pictures ?? []) only(`${where} ${key} picture`, box, ["page", ...BOX], ["spread"]);
    } else if (e.kind === "standins") {
      // foes another book prints: this one's name for each, and where it says they are
      only(`${where} ${key}`, e, ["kind", "page", "rows"]);
      for (const row of e.rows ?? []) {
        only(`${where} ${row.key}`, row, ["key", "page", "of", "name", "at"]);
        opOk(`${where} ${row.key}.name`, row.name, TEXT);
        opOk(`${where} ${row.key}.at`, row.at, ["number"]);
        if (!isPrinted(row.of)) problems.push(`${where} ${row.key}: ${row.of} is no foe of another register`);
      }
    } else if (e.kind === "tables") {
      // tables to roll on: what each number of the die brings
      only(`${where} ${key}`, e, ["kind", "page", "rows"]);
      for (const row of e.rows ?? []) {
        only(`${where} ${row.key}`, row, ["key", "page", "name", "rows"]);
        opOk(`${where} ${row.key}.name`, row.name, TEXT);
        for (const cell of row.rows ?? []) {
          only(`${where} ${row.key} row`, cell, ["from", "text"], ["to"]);
          opOk(`${where} ${row.key} row`, cell.text, TEXT);
        }
      }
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
      only(`${where} ${key}`, e, ["kind", "page", "fields"], ["effects"]);
      effectsOk(`${where} ${key}`, e.effects ?? []);
      for (const [field, op] of Object.entries(e.fields ?? {})) {
        const lands = landing(field);
        if (!lands) problems.push(`${where} ${key}.${field}: not a rules value or table cell`);
        if (lands) opOk(`${where} ${key}.${field}`, op, opsInto(lands));
        if (op.op === "pick" && lands?.keys && !lands.keys.includes(op.key)) problems.push(`${where} ${key}.${field}: ${op.key} is none of the column's choices`);
      }
    } else if (e.kind === "ability") {
      // an ability a book adds to the printed ones: its name, its text, and the printed group it stands in
      only(`${where} ${key}`, e, ["kind", "page", "group", "fields"]);
      only(`${where} ${key} fields`, e.fields, ["name", "text"]);
      fieldsOk(`${where} ${key}`, e.fields);
      if (INVESTIGATIVE.every((g) => g.group !== e.group)) problems.push(`${where} ${key}: no ability group ${e.group}`);
    } else if (e.kind === "npc" || e.kind === "readaloud") {
      // a person the book names without stats, or a line read aloud, and the scene they belong to
      only(`${where} ${key}`, e, ["kind", "page", "scene", "fields"], e.kind === "readaloud" ? ["speaker"] : ["adventure"]);
      if (e.adventure && reg.entries[e.adventure]?.kind !== "adventure") problems.push(`${where} ${key}: adventure ${e.adventure} is not an adventure entry`);
      fieldsOk(`${where} ${key}`, e.fields);
      const want = e.kind === "npc" ? ["name"] : ["text"];
      for (const f of want) if (!e.fields?.[f]) problems.push(`${where} ${key}: missing field ${f}`);
      if (e.speaker && reg.entries[e.speaker]?.kind !== "npc") problems.push(`${where} ${key}: speaker ${e.speaker} is not an npc entry`);
    } else if (e.kind === "start") {
      // an adventure's title scene: the questions the table answers first, and the adventure's own title where it is not the book's; or the questions a later scene opens with
      only(`${where} ${key}`, e, ["kind", "page", "adventure", "fields"], ["scene"]);
      fieldsOk(`${where} ${key}`, e.fields);
      only(`${where} ${key} fields`, e.fields, [], ["questions", "title"]);
      if (!e.fields?.title && !e.fields?.questions) problems.push(`${where} ${key}: neither a title nor questions`);
      if (e.fields?.questions && e.fields.questions.op !== "bullets") problems.push(`${where} ${key}.questions: the questions are read with the bullets op`);
      if (reg.entries[e.adventure]?.kind !== "adventure") problems.push(`${where} ${key}: adventure ${e.adventure} is not an adventure entry`);
    } else if (e.layout) {
      only(`${where} ${key}`, e, ["kind", "page", "layout", "at"], ["fields"]);
      for (const [field, op] of Object.entries(e.fields ?? {})) for (const one of [op].flat()) opOk(`${where} ${key}.${field}`, one);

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
    only(`${where} ${key}`, article, ["post", "shape"], ["sort", "tag", "by", "foes", "heroes", "ancestry", "extras", "rules", "journal", "adventure"]);
    if (article.sort && !["adventure", "ancestry", "house", "setting"].includes(article.sort)) problems.push(`${where} ${key}: no list of ${article.sort}`);
    if (article.tag && !["playtest", "optional"].includes(article.tag)) problems.push(`${where} ${key}: no tag ${article.tag}`);
    if (article.by) opOk(`${where} ${key} by`, article.by);
    if (!/^[0-9a-z]+$/u.test(article.shape)) problems.push(`${where} ${key}: ${article.shape} is no mark of an article's shape`);
    keys.push(key, ...[...(article.foes ?? []), ...(article.heroes ?? []), ...(article.ancestry ? [article.ancestry] : []), ...(article.extras ?? []), ...(article.adventure ? [article.adventure, ...(article.adventure.people ?? [])] : [])].map((r) => r.key));
    for (const row of article.foes ?? []) foeOk(`${where} ${row.key}`, row, () => false);
    for (const row of article.heroes ?? []) heroOk(`${where} ${row.key}`, row);
    const own = (article.extras ?? []).filter((/** @type {any} */ x) => x.kind === "ability").map((/** @type {any} */ x) => x.key);
    for (const row of article.extras ?? []) extraOk(`${where} ${row.key}`, row, own);
    for (const [field, op] of Object.entries(article.rules ?? {})) {
      if (!landing(field) || landing(field)?.text) problems.push(`${where} ${key}: ${field} is no number of the rules values`);
      opOk(`${where} ${key} ${field}`, op);
    }
    if (article.adventure) storyOk(`${where} ${article.adventure.key}`, article.adventure, article.foes ?? []);
    if (article.ancestry) ancestryOk(`${where} ${article.ancestry.key}`, article.ancestry);
  }
  for (const key of keys) if (!/^[a-z]+\d+$/u.test(key)) problems.push(`${where}: key ${key} is not neutral`);
  if (new Set(keys).size !== keys.length) problems.push(`${where}: a key is used twice`);
  short(where, reg);
}

if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log("register: ok");
