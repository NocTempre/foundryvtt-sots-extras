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
import { RULES as CHASE_RULES, rulesFrom } from "../scripts/rules/chase-rules.mjs";
import { RULES } from "../scripts/rules/schema.mjs";
import { ASK_KINDS, ASK_LEAVES } from "../scripts/rules/group-ask-math.mjs";
import { groupKey, NEEDS, OPENS } from "../scripts/rules/ranks-math.mjs";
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
const BOOK = ["id", "label", "short", "folio", "pages"];
const PROBE = ["page", "box", "text"];
const LAYOUT = ["at", "fields"];
const AT = ["x", "y"];
/** The equipment categories, by a name that may be none of them. */
const CATEGORY = /** @type {Partial<Record<string, {fields: Partial<Record<string, {type?: string}>>}>>} */ (CATEGORIES);
/** How tall a book's page is, in points. */
const PAGE_HEIGHT = 792;
const BOX = ["x0", "y0", "x1", "y1"];
/** What each op may hold besides its place. */
const OPS = /** @type {Partial<Record<string, string[]>>} */ ({ text: ["word", "whole", "split"], name: ["word", "split"], number: ["word", "signed", "minutes", "split"], flag: ["word"], pick: ["word", "key"], bullets: [], dots: [], rings: ["of"], ring: ["of"], mark: ["text"] });

/** @type {string[]} */
const problems = [];
/** Whether the register being checked is an online article's: a place is a block, and there is no page. */
let online = false;
/** @type {{id: string, effects: {key: string, stat: string}[], burns: string[]}} the book being checked, with the ready-made effects it gives and the keys of what keeps burning */
let given = { id: "", effects: [], burns: [] };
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
 * Whether the words an op reads are told as a number, a stretch or a list of stretches.
 * @param {any} word
 */
const isWords = (word) => {
  const n = (/** @type {any} */ v) => Number.isInteger(v) && v >= -1;
  const stretch = (/** @type {any} */ v) => Array.isArray(v) && v.length === 2 && v.every(n);
  return n(word) || stretch(word) || (Array.isArray(word) && word.length && word.every(stretch));
};
/** Whether a number is a count from this one up. */
const isFrom = (/** @type {number} */ least, /** @type {any} */ n) => Number.isInteger(n) && n >= least;
/**
 * The place an op of a book reads at: a box, or some; none where it reads its row's own paragraph.
 * @param {string} where
 * @param {any} op
 * @param {boolean} own
 */
const boxesOk = (where, op, own) => {
  const one = op.box || !own ? [op.box] : [];
  for (const box of op.boxes ?? one) only(`${where} box`, box, BOX, op.boxes ? ["page"] : []);
};
/** What some ops need besides a place. */
const needsOk = (/** @type {string} */ where, /** @type {any} */ op) => {
  if (["rings", "ring"].includes(op.op) && !(isFrom(1, op.of) && op.box)) problems.push(`${where}: a row of rings with no box, or no count of them`);
  if (op.op === "pick" && op.key === undefined) problems.push(`${where}: a pick with no key`);
  if (online && op.block !== undefined && !isFrom(0, op.block)) problems.push(`${where}: a block is counted from 0`);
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
  needsOk(where, op);
  if (!online) boxesOk(where, op, own);
  if (op.word !== undefined && !isWords(op.word)) problems.push(`${where}: word is a number, a stretch or a list of stretches`);
};
/** Abilities named by key, each one the module knows. */
const knownOk = (/** @type {string} */ where, /** @type {string[]} */ keys) => {
  for (const key of keys) if (!ABILITIES.some((a) => a.key === key)) problems.push(`${where}: no ability ${key}`);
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
    if (!/^effect\d+$/u.test(row.key.replace(`${given.id}-`, "")) && !KNOWN.includes(row.key)) problems.push(`${at}: the key is not neutral`);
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
/** The tracks a foe goes without, and the numbers it has instead, some of the time. */
const altOk = (/** @type {string} */ where, /** @type {any} */ row) => {
  for (const track of row.none ?? []) if (!TRACKS.some((x) => x.key === track)) problems.push(`${where}: no track ${track}`);
  for (const [stat, alt] of Object.entries(row.alt ?? {})) {
    if (!STATS.includes(stat)) problems.push(`${where}: no number ${stat}`);
    opOk(`${where} alt ${stat}`, alt.n, ["number"]);
    opOk(`${where} alt ${stat}`, alt.when, TEXT);
    if (alt.bonus) opOk(`${where} alt ${stat}`, alt.bonus, ["number"]);
  }
};
/** A pool of a foe's own. */
const poolOk = (/** @type {string} */ where, /** @type {any} */ p) => {
  only(where, p, ["name", "n"]);
  opOk(where, p.name, TEXT);
  opOk(where, p.n, ["number"]);
};
/** One of a foe's attacks. */
const attackOk = (/** @type {string} */ where, /** @type {any} */ a) => {
  only(where, a, ["ability", "tracks"], ["bonus", "modifier", "fixed", "note"]);
  for (const k of ["bonus", "modifier", "fixed"]) if (a[k]) opOk(`${where} ${k}`, a[k], ["number"]);
  for (const op of a.note ?? []) opOk(`${where} note`, op, TEXT);
};
/** One of a foe's specials: the book's own, or one with a name. */
const specialOk = (/** @type {string} */ where, /** @type {any} */ s, /** @type {(key: string) => boolean} */ isSpecial) => {
  only(where, s, [], ["special", "name", "cost", "note", "does", "uses", "together", "lasts", "asks", "besides"]);
  if (s.special ? !isSpecial(s.special) : !s.name) problems.push(`${where}: a special with no name, or not in the book's list: ${s.special}`);
  if (s.name) opOk(where, s.name, TEXT);
  for (const k of ["cost", "together"]) if (s[k]) opOk(`${where} ${k}`, s[k], ["number"]);
  for (const op of s.note ?? []) opOk(`${where} note`, op, TEXT);
  doesOk(where, s);
};
/** What puts an end to a foe. */
const endsOk = (/** @type {string} */ where, /** @type {any} */ ends) => {
  only(where, ends, ["name"], ["hit", "maneuver"]);
  opOk(where, ends.name, TEXT);
  if (ends.hit) opOk(where, ends.hit, ["number"]);
  if (ends.maneuver) opOk(where, ends.maneuver, ["flag"]);
};
/** What a stat block may hold, or another form of one. */
const foeKeysOk = (/** @type {string} */ where, /** @type {any} */ row, /** @type {boolean} */ form) => {
  const printed = online ? [] : ["as", "forms"];
  only(where, row, [...(form ? [] : ["key"]), ...(online ? ["block"] : ["page", "boxes"]), "fields"], [...(form ? [] : ["id", ...printed]), "one", "many", "none", "vehicle", "alt", "attacks", "specials", "pools", "notes", "ends"]);
};
/** The boxes a thing takes up on its pages. */
const placedOk = (/** @type {string} */ where, /** @type {any[]} */ boxes) => {
  for (const box of boxes) only(`${where} box`, box, BOX, ["page"]);
};
/**
 * A stat block.
 * @param {string} where
 * @param {any} row
 * @param {(key: string) => boolean} isSpecial whether a key is one of the book's list of specials
 * @param {boolean} [form] whether it is another form of a foe, not one of its own
 */
const foeOk = (where, row, isSpecial, form = false) => {
  foeKeysOk(where, row, form);
  placedOk(where, row.boxes ?? []);
  only(`${where} fields`, row.fields, ["name"], ["called", "guise", "tagline", "healthPerHero", "moralePerHero", ...FOE_NUMBERS]);
  const opsFor = (/** @type {string} */ field) => {
    if (FOE_NUMBERS.includes(field)) return ["number"];
    return field.endsWith("PerHero") ? ["flag"] : TEXT;
  };
  for (const [field, op] of Object.entries(row.fields ?? {})) opOk(`${where}.${field}`, op, opsFor(field));
  if (row.many) opOk(`${where} many`, row.many.n, ["number"]);
  altOk(where, row);
  for (const a of row.attacks ?? []) attackOk(`${where} attack`, a);
  for (const own of row.specials ?? []) specialOk(`${where} special`, own, isSpecial);
  for (const p of row.pools ?? []) poolOk(`${where} pool`, p);
  for (const op of (row.notes ?? []).flat()) opOk(`${where} note`, op, TEXT);
  if (row.as) opOk(`${where} as`, row.as, TEXT);
  if (row.ends) endsOk(`${where} ends`, row.ends);
  for (const [i, own] of (row.forms ?? []).entries()) foeOk(`${where} form ${i + 1}`, own, isSpecial, true);
};
/** A chase's own: the rules on its board, and who stands where. */
const chaseOk = (/** @type {string} */ where, /** @type {{kind: string, chase?: any}} */ { kind, chase }) => {
  if (Boolean(chase) !== (kind === "chase")) problems.push(`${where}: a chase says what is its own, and nothing else does`);
  if (!chase) return;
  only(where, chase, ["rules", "people"]);
  if (rulesFrom(chase.rules).length !== chase.rules.length) problems.push(`${where}: a rule there is none of, or in a box it may not stand in`);
  for (const x of chase.rules) {
    only(`${where} rules`, x, ["rule", "on"], /** @type {Partial<Record<string, {fields: string[]}>>} */ (CHASE_RULES)[x.rule]?.fields);
    for (const field of ["n", "tests", "times"]) if (x[field] && x[field] !== 1) opOk(`${where} ${x.rule}`, x[field], ["number"]);
    if (x.key) opOk(`${where} ${x.rule}`, x.key, ["pick"]);
    if (x.key && x.key.key !== "malus" && !ABILITIES.some((a) => a.key === x.key.key)) problems.push(`${where}: no ability ${x.key.key}`);
  }
  for (const p of chase.people) {
    only(`${where} people`, p, ["who", "side"], ["aboard", "skull", "bolt", "many"]);
    if (!["a", "b"].includes(p.side)) problems.push(`${where}: no side ${p.side}`);
    if (p.aboard && !chase.people.some((/** @type {any} */ x) => x.who === p.aboard && x.side === p.side)) problems.push(`${where}: ${p.aboard} is not on that side`);
    if (p.many) opOk(`${where} people`, p.many, ["number"]);
  }
};
/**
 * One thing a beat asks of the heroes: its kind and abilities the module's own, its numbers read off the page.
 * @param {string} where
 * @param {any} ask
 */
const askOk = (where, ask) => {
  only(where, ask, ["kind", "keys"], ["name", "difficulty", "damage", "track", "leaves", "against", "ends", "need", "most", "or", "chase"]);
  if (!ASK_KINDS.includes(ask.kind)) problems.push(`${where}: no ask of kind ${ask.kind}`);
  const leaves = given.effects.find((r) => r.key === ask.leaves);
  if (ask.leaves && !leaves && !ASK_LEAVES.includes(ask.leaves)) problems.push(`${where}: a failure leaves no ${ask.leaves}`);
  chaseOk(`${where} chase`, ask);
  if (ask.kind === "buy" && !ask.leaves) problems.push(`${where}: points that buy no effect`);
  if ((leaves?.stat === "opensFoe") !== Boolean(ask.against)) problems.push(`${where}: an effect against one foe says which, and no other does`);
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
  beat: [[], ["montage", "place", "name", "note", "tables", "grid", "either", "asks", "foes", "many", "apart"]],
  clue: [["text"], ["id", "finders", "general", "together", "core", "note", "gm", "after", "to", "meant", "costs"]],
  foe: [["foe", "takes"], ["waits", "back"]],
  reveal: [[], []],
  skip: [["takes"], []],
  text: [[], ["back"]],
  end: [[], []],
});
/**
 * Whether a key is a stat block's, a ready-made hero's entry, or a table to roll on.
 * @typedef {Record<"foe"|"hero"|"table", (key: string) => boolean>} Known
 */
/**
 * What a row of an adventure names is there.
 * @param {string} where
 * @param {any} row
 * @param {any[]} rows the adventure's
 * @param {Known} known
 */
const linksOk = (where, row, rows, known) => {
  const names = (/** @type {string[]} */ keys, /** @type {string[]} */ kinds) => {
    for (const k of keys) if (!rows.some((r) => r.key === k && kinds.includes(r.is))) problems.push(`${where}: ${k} is no ${kinds.join(" or ")}`);
  };
  names([...(row.ins ?? []), ...(row.outs ?? [])], ["scene"]);
  names(row.to ?? [], ["scene", "beat"]);
  names(row.after ? [row.after] : [], ["clue"]);
  names([row.under, row.back].filter(Boolean), ["beat"]);
  for (const k of [...(row.foes ?? []), ...(row.foe ? [row.foe] : [])]) if (!known.foe(k)) problems.push(`${where}: ${k} is no stat block`);
  for (const k of (row.asks ?? []).flatMap((/** @type {any} */ a) => [a.against, ...(a.chase?.people ?? []).map((/** @type {any} */ p) => p.who).filter((/** @type {string} */ who) => who !== "party")]).filter(Boolean)) if (!known.foe(k)) problems.push(`${where}: ${k} is no stat block`);
  for (const k of row.meant ?? []) if (!known.hero(k)) problems.push(`${where}: ${k} is no hero`);
  for (const k of row.tables ?? []) if (!known.table(k)) problems.push(`${where}: ${k} is no table to roll on`);
};
/** How many of each foe a scene or a beat brings. */
const manyOk = (/** @type {string} */ where, /** @type {any} */ row) => {
  for (const [k, many] of Object.entries(row.many ?? {})) {
    if (!row.foes?.includes(k)) problems.push(`${where}: so many of ${k}, which it does not bring`);
    only(`${where} many`, many, ["n"], ["perHero"]);
    opOk(`${where} many`, many.n, ["number"]);
  }
};
/** Who finds a clue. */
const findersOk = (/** @type {string} */ where, /** @type {any} */ row) => {
  for (const op of row.finders ?? []) {
    ownOk(where, op, ["name", "pick"]);
    if (op.op === "pick") knownOk(where, [op.key]);
  }
};
/** A key of the montage table, as neutral as any other. */
const isMontage = (/** @type {unknown} */ key) => typeof key === "string" && /^montage\d+$/u.test(key);
/** The fields that say where a row stands: a spot, or a clue's place in its beat's list. */
const spotOf = (/** @type {string} */ where, /** @type {any} */ row) => {
  if (online) return ["block"];
  if (!row.under) return ["page", "x", "y"];
  if (row.is !== "clue" || !(row.nth > 0)) problems.push(`${where}: only a clue stands in a beat's list, from its first line on`);
  return ["page", "under", "nth"];
};
/** How many paragraphs are a sidebar's or a stat block's own: prose of the scene that goes with one is told nowhere. */
const takesOk = (/** @type {string} */ where, /** @type {any} */ row) => {
  if (row.takes !== undefined && !isFrom(0, row.takes)) problems.push(`${where}: takes ${row.takes} paragraphs`);
};
/**
 * A scene, a beat, a clue or what stands between them.
 * @param {string} where
 * @param {any} row
 * @param {any[]} rows the adventure's
 * @param {Known} known
 */
const tellingOk = (where, row, rows, known) => {
  const holds = TELLINGS[row.is];
  if (!holds) {
    void problems.push(`${where}: a row is ${Object.keys(TELLINGS).join(", ")}, not ${row.is}`);
    return;
  }
  only(where, row, ["key", "is", ...spotOf(where, row), ...holds[0]], holds[1]);
  linksOk(where, row, rows, known);
  for (const op of (row.grid ?? []).flat()) opOk(`${where} grid`, op, TEXT);
  for (const [i, ask] of (row.asks ?? []).entries()) askOk(`${where} ask ${i + 1}`, ask);
  manyOk(where, row);
  if (row.montage && !isMontage(row.montage)) problems.push(`${where}: ${row.montage} is no kind of montage`);
  takesOk(where, row);
  if (row.is === "clue" && !row.general && !row.finders?.length) problems.push(`${where}: a clue nobody finds`);
  for (const op of [row.kind, row.starts, row.name, row.note, row.text, ...(row.gm ?? [])]) if (op) ownOk(where, op, TEXT);
  findersOk(where, row);
  if (row.core) ownOk(where, row.core, ["flag"]);
  if (row.costs) only(`${where} costs`, row.costs, [], ["health", "morale"]);
  for (const op of Object.values(row.costs ?? {})) ownOk(where, op, TEXT);
};
/** Someone an article's adventure brings. */
const personOk = (/** @type {string} */ where, /** @type {any} */ p, /** @type {any[]} */ rows) => {
  only(where, p, ["key", "scene", "block", "fields"]);
  only(`${where} fields`, p.fields, ["name", "biography"]);
  if (!rows.some((r) => r.is === "scene" && r.n === p.scene)) problems.push(`${where}: no scene ${p.scene}`);
  for (const op of [p.fields?.name, p.fields?.biography].flat()) opOk(where, op, TEXT);
};
/**
 * An adventure an article tells: its rows and people, all within the blocks of its text.
 * @param {string} where
 * @param {any} story
 * @param {any[]} foes the article's
 */
const storyOk = (where, story, foes) => {
  only(where, story, ["key", "text", "rows"], ["omit", "people", "away", "rewards", "questions"]);
  const [from, to] = story.text ?? [];
  if (!(from <= to)) problems.push(`${where}: its text ends before it starts`);
  const rows = story.rows ?? [];
  if (new Set(rows.map((/** @type {any} */ r) => r.key)).size !== rows.length) problems.push(`${where}: two rows with one key`);
  for (const row of rows) {
    tellingOk(`${where} ${row.key}`, row, rows, { foe: (k) => [...foes, ...(story.away ?? [])].some((f) => f.key === k), hero: () => false, table: () => false });
    if (!(row.block >= from && row.block <= to)) problems.push(`${where} ${row.key}: outside its text`);
  }
  for (const f of story.away ?? []) {
    only(`${where} ${f.key}`, f, ["key", "block", "of", "name"]);
    if (!isPrinted(f.of)) problems.push(`${where} ${f.key}: ${f.of} is no foe of a register`);
    opOk(`${where} ${f.key}`, f.name, TEXT);
  }
  for (const row of story.questions ?? []) questionOk(`${where} ${row.key}`, row, rows);
  for (const row of story.rewards ?? []) rewardOk(where, row, ["block"]);
  for (const p of story.people ?? []) personOk(`${where} ${p.key}`, p, rows);
};
/** How a chapter's pages are laid out. */
const FLOW = ["pages", "split", "top", "bottom", "headings"];
/**
 * The fields of a thing, each its category's own.
 * @param {string} where
 * @param {any} row
 * @param {any} e its entry
 */
const ownFieldsOk = (where, row, e) => {
  for (const [field, value] of Object.entries(row.fields ?? {})) {
    const type = CATEGORY[e.category]?.fields[field]?.type;
    if (e.flow && !type) problems.push(`${where}: the ${e.category} category has no field ${field}`);
    const opsOf = () => {
      if (type === "number") return ["number"];
      return type === "checkbox" ? ["flag"] : [...TEXT, "number"];
    };
    for (const op of [value].flat()) if (op !== 0) opOk(`${where}.${field}`, op, opsOf());
  }
};
/** What a thing puts on or opens is named, not read: an effect of the registers, or something the module opens. */
const whatOk = (/** @type {string} */ where, /** @type {any} */ r) => {
  if (!(r.kind === "opens" ? /** @type {readonly string[]} */ (OPENS).includes(r.what) : given.effects.some((e) => e.key === r.what))) problems.push(`${where}: nothing called ${r.what}`);
  if (r.what === "burn" ? !given.burns.includes(r.fire) : r.fire !== undefined) problems.push(`${where}: nothing burns as ${r.fire}`);
  if (r.test && !ABILITIES.some((a) => a.key === r.test && a.kind === "general")) problems.push(`${where}: no General ability ${r.test}`);
};
/** What a thing does beyond its numbers. */
const ranksOk = (/** @type {string} */ where, /** @type {any} */ r) => {
  const needs = /** @type {Partial<Record<string, string[]>>} */ (NEEDS)[r.kind];
  if (!needs) {
    problems.push(`${where}: no kind ${r.kind}`);
    return;
  }
  only(where, r, ["kind", ...needs], { repute: ["low"], self: ["test"], target: ["test"], opens: ["test", "fire"] }[/** @type {string} */ (r.kind)] ?? []);
  if (needs.includes("what")) {
    whatOk(where, r);
    return;
  }
  for (const key of needs) opOk(where, r[key], [key === "n" ? "number" : "pick"]);
  for (const key of needs.filter((k) => k !== "n")) if (!ABILITIES.some((a) => a.key === r[key]?.key) && !(key === "from" && INVESTIGATIVE.some((g) => groupKey(g.group) === r[key]?.key))) problems.push(`${where}: no ability ${r[key]?.key}`);
};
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
  if (row.ability) knownOk(where, [row.ability]);
  if (row.group && !INVESTIGATIVE.some((g) => g.group === row.group)) problems.push(`${where}: no ability group ${row.group}`);
  for (const spot of row.labels ?? []) only(`${where} label`, spot, ["x", "y"], ["page"]);
  if (!e.flow) only(`${where} fields`, row.fields, ["name", "text"], Object.keys(CATEGORY[e.category]?.fields ?? {}));
  ownFieldsOk(where, row, e);
  for (const m of row.more ?? []) {
    only(`${where} more`, m, ["text"], ["label"]);
    for (const op of Object.values(m)) opOk(`${where} more`, op, TEXT);
  }
  if (row.weapon) {
    only(`${where} weapon`, row.weapon, ["modifier"], ["tags"]);
    for (const op of [row.weapon.modifier, ...Object.values(row.weapon.tags ?? {})]) opOk(`${where} weapon`, op, ["number", "flag"]);
  }
  for (const r of row.ranks ?? []) ranksOk(`${where} ranks`, r);
};
/** What an adventure's rewards are of. */
const REWARDS = ["advance", "wealth", "favor", "grudge", "ally", "enemy"];
/** What an adventure gives, a row of its own; an article's also says its block. */
const rewardOk = (/** @type {string} */ where, /** @type {any} */ row, /** @type {string[]} */ at = []) => {
  only(`${where} reward`, row, ["kind", "n", ...at], ["name", "when", "one"]);
  if (!REWARDS.includes(row.kind)) problems.push(`${where}: no reward of the kind ${row.kind}`);
  opOk(`${where} reward`, row.n, ["number"]);
  for (const op of [row.name, row.when]) if (op) opOk(`${where} reward`, op, TEXT);
};
/** A map's room, and the beat that tells of the same place: each a decision of whoever measures it, `null` where the text has none, so no place is in a scene twice. */
const roomOk = (/** @type {string} */ where, /** @type {any} */ room, /** @type {any} */ map, /** @type {string[]} */ beats) => {
  only(`${where} room`, room, ["key", "name", "x", "y", "beat"], ["n"]);
  if (room.beat && !beats.includes(room.beat)) problems.push(`${where}: ${room.key} is ${room.beat}, which is no beat of it`);
  if (room.beat && map.rooms.some((/** @type {any} */ r) => r !== room && r.beat === room.beat)) problems.push(`${where}: two rooms are ${room.beat}`);
  for (const op of [room.name, room.n]) if (op) opOk(`${where} ${room.key}`, op, TEXT);
};
/**
 * One of an adventure's maps: its rooms, and the ways between them.
 * @param {string} where
 * @param {any} map
 * @param {any} e the adventure
 * @param {(key: string) => any} entryOf
 */
const mapOk = (where, map, e, entryOf) => {
  const has = (/** @type {string} */ is, /** @type {string} */ k) => (e.rows ?? []).some((/** @type {any} */ r) => r.key === k && r.is === is);
  only(`${where} map`, map, ["art", "scenes", "rooms", "ways"]);
  if (entryOf(map.art)?.use !== "map") problems.push(`${where}: ${map.art} is no map`);
  for (const k of map.scenes ?? []) if (!has("scene", k)) problems.push(`${where}: ${k} is no scene of it`);
  const beats = (e.rows ?? []).flatMap((/** @type {any} */ r) => (r.is === "beat" ? [r.key] : []));
  for (const room of map.rooms ?? []) roomOk(where, room, map, beats);
  for (const way of map.ways ?? []) {
    only(`${where} way`, way, ["a", "b"], ["needs"]);
    for (const k of [way.a, way.b]) if (!map.rooms.some((/** @type {any} */ r) => r.key === k)) problems.push(`${where}: a way to ${k}, which is no room there`);
    for (const k of way.needs ?? []) if (!has("clue", k)) problems.push(`${where}: a way needs ${k}, which is no clue of it`);
  }
};
/**
 * An adventure's own rewards, and its maps with their rooms.
 * @param {string} where
 * @param {any} e the entry
 * @param {(key: string) => any} entryOf
 */
const partsOk = (where, e, entryOf) => {
  if (e.rewards) only(`${where} rewards`, e.rewards, ["page", "rows"]);
  for (const row of e.rewards?.rows ?? []) rewardOk(where, row);
  for (const map of e.maps ?? []) mapOk(where, map, e, entryOf);
};
/** Whether a stamp is one a foe of some register has. */
const isPrinted = (/** @type {string} */ stamp) => {
  const [book, ...own] = stamp.split(".");
  const file = path.join(DIR, `${book}.json`);
  const other = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : { entries: {} };
  return Object.values(other.entries).some((e) => /** @type {any} */ (e).kind === "foes" && /** @type {any} */ (e).rows.some((/** @type {any} */ r) => (r.id ?? r.key) === own.join(".")));
};
/** A ready-made hero's weapon. */
const heroWeaponOk = (/** @type {string} */ where, /** @type {any} */ w) => {
  only(where, w, ["ability", "modifier"], ["name"]);
  opOk(where, w.modifier, ["number"]);
  if (w.name) opOk(where, w.name, TEXT);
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
  for (const w of row.weapons ?? []) heroWeaponOk(`${where} weapon`, w);
};
/**
 * What the designer may lend from an article's Ancestry or Profession.
 * @param {string} where
 * @param {any[]|undefined} rows
 * @param {string[]} own the abilities the article brings itself
 */
const piecesOk = (where, rows, own = []) => {
  for (const piece of rows ?? []) {
    only(`${where} piece`, piece, ["is", "text"], ["abilities", "cost"]);
    if (!["always", "spend", "gear", "ally", "swap"].includes(piece.is)) problems.push(`${where}: no piece of ${piece.is}`);
    if ((piece.is === "swap") !== (piece.abilities?.length === 2)) problems.push(`${where}: a swap, and only a swap, names two abilities`);
    for (const key of piece.abilities ?? []) if (!own.includes(key) && !ABILITIES.some((a) => a.key === key)) problems.push(`${where}: no ability ${key}`);
    opOk(`${where} piece`, piece.text, TEXT);
    if (piece.cost) opOk(`${where} piece cost`, piece.cost, ["number"]);
    if (piece.cost && piece.is !== "spend") problems.push(`${where}: only a spend costs points`);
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
  knownOk(where, [...(row.abilities ?? []), ...(row.forbidden ?? [])]);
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
  if (!["profession", "ability", "talent", "sphere", "gear", "name", "table"].includes(row.kind)) problems.push(`${where}: no kind ${row.kind}`);
  knownOk(where, [...(row.abilities ?? []), ...(row.social ?? [])]);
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

/**
 * An entry of a book's register, with what its checks look up.
 * @typedef {object} Entry
 * @property {string} where the register's file
 * @property {string} at the entry, as a problem names it
 * @property {any} e the entry itself
 * @property {any} reg the whole register
 * @property {(kind: string) => any[]} rowsOf every row of the register's entries of a kind
 */

/** Things told one after another: a chapter cut at their headings, or a list's items. */
const thingsOk = (/** @type {Entry} */ { at, where, e }) => {
  only(at, e, ["kind", "page", "rows", ...(e.kind === "equipment" ? ["category"] : [])], ["flow", "boxes"]);
  if (e.flow) only(`${at} flow`, e.flow, FLOW, ["left", "right", "omit", "gap"]);
  if (e.kind === "equipment" && !CATEGORY[e.category]) problems.push(`${at}: no equipment category ${e.category}`);
  for (const box of e.boxes ?? []) {
    only(`${at} box`, box, ["page", ...BOX], ["row"]);
    if (box.row && !e.rows.some((/** @type {any} */ r) => r.key === box.row)) problems.push(`${at}: a box of ${box.row}, which is no row here`);
  }
  for (const row of e.rows ?? []) thingOk(`${where} ${row.key}`, row, e);
};
/** The weapons. */
const weaponsOk = (/** @type {Entry} */ { at, where, e }) => {
  only(at, e, ["kind", "page", "category", "rows"]);
  for (const row of e.rows ?? []) {
    only(`${where} ${row.key}`, row, ["key", "page", "fields"], ["ranges", "tags", "thrown"]);
    only(`${where} ${row.key} fields`, row.fields, ["name", "size", "modifier"], ["price"]);
    for (const [field, op] of Object.entries(row.fields ?? {})) opOk(`${where} ${row.key}.${field}`, op, field === "modifier" ? ["number"] : TEXT);
    for (const op of [...(row.ranges ?? []), ...(row.thrown ? [row.thrown] : [])]) opOk(`${where} ${row.key} range`, op, ["pick"]);
    for (const op of row.tags ?? []) opOk(`${where} ${row.key} tag`, op, TEXT);
  }
};
/** What a picture says it shows, or whose head it is: a row of the book, or a journal of its. */
const shownOk = (/** @type {Pick<Entry, "at"|"e"|"reg">} */ { at, e, reg }) => {
  const rows = Object.values(reg.entries).flatMap((x) => (x.rows ?? []).map((/** @type {any} */ r, /** @type {number} */ i) => ({ key: r.key, from: r.page ?? x.page, to: x.rows[i + 1]?.page ?? r.page ?? x.page })));
  const row = rows.find((r) => r.key === e.of);
  // a thing's picture is printed with it, before the next one starts
  const thing = ["item", "foe"].includes(e.use);
  if (thing && row && (e.page < row.from || e.page > Math.max(row.from, row.to))) problems.push(`${at}: p. ${e.page} is not where ${e.of} is told of`);
  if (thing ? !row && (e.use === "item" || e.of) : e.of && !["chapter", "adventure"].includes(reg.entries[e.of]?.kind)) problems.push(`${at}: the book has no ${e.of}`);
};
/** A picture that is a map: of a place, with the pins of the chapter's places on it, or drawn like another book's. */
const drawnOk = (/** @type {Pick<Entry, "at"|"e"|"reg">} */ { at, e, reg }) => {
  only(`${at} map`, e.map, e.map.as ? ["as", "fit"] : ["place", "pins"]);
  if (e.map.as && !["scale", "x", "y"].every((k) => Number.isFinite(e.map.fit?.[k]))) problems.push(`${at}: where the pins of ${e.map.as} go on it (fit: scale, x, y)`);
  const keys = new Set((reg.entries[e.of]?.rows ?? []).map((/** @type {any} */ r) => r.key));
  for (const key of e.map.as ? [] : [e.map.place, ...Object.keys(e.map.pins)]) if (!keys.has(key)) problems.push(`${at}: ${e.of} has no place ${key}`);
  for (const [, x, y] of Object.values(e.map.pins ?? {}).flat()) if (x < 0 || y < 0 || x > e.cut.x1 - e.cut.x0 || y > e.cut.y1 - e.cut.y0) problems.push(`${at}: a pin at ${x}, ${y} is off the map`);
};
/** Where a picture goes: whose portrait it is, the Allegiance, the table's cell and the Style window's picture. */
const homeOk = (/** @type {Pick<Entry, "at"|"e"|"reg"|"rowsOf">} */ { at, e, reg, rowsOf }) => {
  if (e.foe && !rowsOf("foes").some((r) => r.key === e.foe)) problems.push(`${at}: foe ${e.foe} is no foe's row`);
  if (e.look && e.look !== "spirit") problems.push(`${at}: the Style window has no picture ${e.look}`);
  const [table, row, column] = String(e.cell ?? "").split(".");
  if (e.cell && !(Number(row) >= 0 && TABLE_COLUMNS.get(table)?.columns.some((c) => c.key === column && c.type === "image"))) problems.push(`${at}: ${e.cell} is no picture's cell`);
  if (e.faction && !rowsOf("allegiances").some((r) => r.key === e.faction)) problems.push(`${at}: no Allegiance ${e.faction}`);
  if (e.npc && reg.entries[e.npc]?.kind !== "npc") problems.push(`${at}: npc ${e.npc} is not an npc entry`);
  if (e.hero && reg.entries[e.hero]?.kind !== "hero") problems.push(`${at}: hero ${e.hero} is not a hero entry`);
};
/** A picture: stored art is named by its size, drawn art by the part of the page cut out. */
const artOk = (/** @type {Entry} */ { at, e, reg, rowsOf }) => {
  only(at, e, e.cut ? ["kind", "page", "use", "cut"] : ["kind", "page", "width", "height", "use"], ["foe", "npc", "hero", "of", "faction", "cell", "look", "spare", "caption", ...(e.cut ? ["drawn", "spread", "map"] : ["crop"])]);
  if (e.map) drawnOk({ at, e, reg });
  shownOk({ at, e, reg });
  if (e.use === "map" && !e.cut) problems.push(`${at}: a map is cut from its page, for its rooms' places`);
  if (e.cut) only(`${at} cut`, e.cut, BOX);
  homeOk({ at, e, reg, rowsOf });
  if (e.caption) only(`${at} caption`, e.caption, BOX);
  if (e.crop) only(`${at} crop`, e.crop, BOX);
};
/** An adventure. */
const adventureOk = (/** @type {Entry} */ { at, where, e, reg, rowsOf }) => {
  only(at, e, ["kind", "page", "flow", "rows"], ["wild", "rewards", "maps", "boxes"]);
  for (const box of e.boxes ?? []) only(`${at} box`, box, ["page", ...BOX]);
  only(`${at} flow`, e.flow, FLOW, ["left", "right", "omit", "breaks", "joins", "asides"]);
  for (const box of e.flow.asides ?? []) only(`${at} aside`, box, ["page", ...BOX]);
  for (const spot of [...(e.flow.breaks ?? []), ...(e.flow.joins ?? [])]) only(`${at} break`, spot, ["page", "x", "y"]);
  knownOk(at, e.wild ?? []);
  /** @type {Known} */
  const known = {
    foe: (k) => [...rowsOf("foes"), ...rowsOf("standins")].some((f) => f.key === k),
    hero: (k) => reg.entries[k]?.kind === "hero",
    table: (k) => rowsOf("tables").some((f) => f.key === k),
  };
  for (const row of e.rows ?? []) tellingOk(`${where} ${row.key}`, row, e.rows, known);
  // one spot gives one row its text: the second finds nothing, and the adventure is left out
  const spots = new Map();
  for (const row of e.rows ?? []) {
    const spot = `${row.page} ${row.x} ${row.y}`;
    if (spots.has(spot)) problems.push(`${where} ${row.key}: stands where ${spots.get(spot)} does`);
    spots.set(spot, row.key);
  }
  partsOk(at, e, (k) => reg.entries[k]);
};
/** A chapter kept as the GM's journal, its plot hooks as clues. */
const chapterOk = (/** @type {Entry} */ { at, e }) => {
  only(at, e, ["kind", "page", "title", "flow"], ["pictures", "boxes", "rows", "people", "map"]);
  placesOk(at, e);
  for (const box of e.boxes ?? []) only(`${at} box`, box, ["page", ...BOX]);
  if (!CHAPTERS[e.title]) problems.push(`${at}: no label for a chapter titled ${e.title}`);
  only(`${at} flow`, e.flow, ["pages", "split", "top", "bottom", "headings"], ["left", "right", "omit", "asides", "notes", "labels"]);
  for (const spot of e.flow.labels ?? []) only(`${at} label`, spot, ["page", "x", "y"]);
  for (const box of e.flow.asides ?? []) only(`${at} aside`, box, ["page", ...BOX]);
  for (const box of e.pictures ?? []) {
    only(`${at} picture`, box, ["page", ...BOX], ["spread"]);
    // the page's edges hold its running head and number: a picture that fills it is stored art
    if (box.y0 <= 0 && box.y1 >= PAGE_HEIGHT) problems.push(`${at} picture on ${box.page}: the whole page, not a picture on it`);
  }
};
/** Foes another book prints: this one's name for each, and where it says they are. */
const standinsOk = (/** @type {Entry} */ { at, where, e }) => {
  only(at, e, ["kind", "page", "rows"]);
  for (const row of e.rows ?? []) {
    only(`${where} ${row.key}`, row, ["key", "page", "of", "name", "at"]);
    opOk(`${where} ${row.key}.name`, row.name, TEXT);
    opOk(`${where} ${row.key}.at`, row.at, ["number"]);
    if (!isPrinted(row.of)) problems.push(`${where} ${row.key}: ${row.of} is no foe of another register`);
  }
};
/** Tables to roll on: what each number of the die brings. */
const tablesOk = (/** @type {Entry} */ { at, where, e }) => {
  only(at, e, ["kind", "page", "rows"]);
  for (const row of e.rows ?? []) {
    only(`${where} ${row.key}`, row, ["key", "page", "name", "rows"]);
    opOk(`${where} ${row.key}.name`, row.name, TEXT);
    for (const cell of row.rows ?? []) {
      only(`${where} ${row.key} row`, cell, ["from", "text"], ["to"]);
      opOk(`${where} ${row.key} row`, cell.text, TEXT);
    }
  }
};
/** The stat blocks. */
const foesOk = (/** @type {Entry} */ { at, where, e, rowsOf }) => {
  only(at, e, ["kind", "page", "rows"], ["world"]);
  for (const row of e.rows ?? []) foeOk(`${where} ${row.key}`, row, (s) => rowsOf("specials").some((r) => r.key === s));
};
/** What the book's foes can do. */
const specialsOk = (/** @type {Entry} */ { at, where, e }) => {
  only(at, e, ["kind", "page", "rows"]);
  for (const row of e.rows ?? []) {
    only(`${where} ${row.key}`, row, ["key", "page", "fields"], ["does", "uses", "asks"]);
    only(`${where} ${row.key} fields`, row.fields, ["name", "text"], ["cost", "orCost", "note"]);
    for (const [field, op] of Object.entries(row.fields ?? {})) opOk(`${where} ${row.key}.${field}`, op, field.toLowerCase().endsWith("cost") ? ["number"] : TEXT);
    doesOk(`${where} ${row.key}`, row);
  }
};
/** Who tells a part of a montage. */
const TELLS = TABLE_COLUMNS.get("montage")?.columns.find((c) => c.key === "parts")?.items?.find((c) => c.key === "who")?.choices ?? [];
/**
 * A book's kinds of montage: each part's name and what it asks at their places, and the module's own word for who tells it.
 * @param {string} where
 * @param {any[]} rows
 */
const montagesOk = (where, rows) => {
  for (const row of rows) {
    const at = `${where} ${row.key}`;
    only(at, row, ["key", "page", "parts"]);
    if (!isMontage(row.key)) problems.push(`${at}: the key is not neutral`);
    for (const [i, part] of row.parts.entries()) {
      only(`${at} part ${i + 1}`, part, ["label", "asks", "who"]);
      for (const op of [part.label, part.asks]) opOk(`${at} part ${i + 1}`, op, TEXT);
      if (!TELLS.includes(part.who)) problems.push(`${at} part ${i + 1}: nobody is ${part.who}`);
    }
  }
};
/** Values and table cells of the rules. */
const rulesOk = (/** @type {Entry} */ { at, e }) => {
  only(at, e, ["kind", "page", "fields"], ["effects", "montages"]);
  montagesOk(at, e.montages ?? []);
  effectsOk(at, e.effects ?? []);
  for (const [field, op] of Object.entries(e.fields ?? {})) {
    const lands = landing(field);
    if (!lands) problems.push(`${at}.${field}: not a rules value or table cell`);
    if (lands) opOk(`${at}.${field}`, op, opsInto(lands));
    if (op.op === "pick" && lands?.keys && !lands.keys.includes(op.key)) problems.push(`${at}.${field}: ${op.key} is none of the column's choices`);
  }
};
/** An ability a book adds to the printed ones: its name, its text, and the printed group it stands in. */
const abilityOk = (/** @type {Entry} */ { at, e }) => {
  only(at, e, ["kind", "page", "group", "fields"]);
  only(`${at} fields`, e.fields, ["name", "text"]);
  fieldsOk(at, e.fields);
  if (INVESTIGATIVE.every((g) => g.group !== e.group)) problems.push(`${at}: no ability group ${e.group}`);
};
/** A person the book names without stats, or a line read aloud, and the scene they belong to. */
const saidOk = (/** @type {Entry} */ { at, e, reg }) => {
  only(at, e, ["kind", "page", "scene", "fields"], e.kind === "readaloud" ? ["speaker"] : ["adventure"]);
  if (e.adventure && reg.entries[e.adventure]?.kind !== "adventure") problems.push(`${at}: adventure ${e.adventure} is not an adventure entry`);
  fieldsOk(at, e.fields);
  const want = e.kind === "npc" ? ["name"] : ["text"];
  for (const f of want) if (!e.fields?.[f]) problems.push(`${at}: missing field ${f}`);
  if (e.speaker && reg.entries[e.speaker]?.kind !== "npc") problems.push(`${at}: speaker ${e.speaker} is not an npc entry`);
};
/** The keys an answer may return in: the scenes and the clues of any adventure of the book. */
const returning = (/** @type {any[]} */ rows) => rows.filter((r) => ["scene", "clue"].includes(r.is)).map((r) => r.key);
/**
 * Where an answer returns, and the scene it is asked in.
 * @param {string} where
 * @param {any} row
 * @param {any[]} rows the adventures'
 */
const returnsOk = (where, row, rows) => {
  if (!row.returns?.length) problems.push(`${where}: an answer that returns nowhere`);
  for (const key of row.returns ?? []) if (!returning(rows).includes(key)) problems.push(`${where}: no scene or clue ${key}`);
  if (row.critical !== undefined && row.critical !== true) problems.push(`${where}: critical is true or not there`);
  if (row.asked && !rows.some((r) => r.is === "scene" && r.key === row.asked)) problems.push(`${where}: asked in no scene ${row.asked}`);
};
/**
 * A question one scene leaves open and another needs.
 * @param {string} where
 * @param {any} row
 * @param {any[]} rows the adventures'
 */
const questionOk = (where, row, rows) => {
  only(where, row, ["key", online ? "block" : "page", "name", "returns"], ["options", "who", "asked", "critical"]);
  for (const op of [row.name, ...(row.options ?? [])]) opOk(where, op, TEXT);
  if (row.who && !["table", "heroes"].includes(row.who)) problems.push(`${where}: ${row.who} settles no question; the GM needs no word`);
  returnsOk(where, row, rows);
};
/** The questions an adventure of a book leaves open. */
const questionsOk = (/** @type {Entry} */ { at, e, reg, rowsOf }) => {
  only(at, e, ["kind", "page", "adventure", "rows"]);
  if (reg.entries[e.adventure]?.kind !== "adventure") problems.push(`${at}: adventure ${e.adventure} is not an adventure entry`);
  for (const row of e.rows ?? []) questionOk(`${at} ${row.key}`, row, rowsOf("adventure"));
};
/** An adventure's title scene: the questions the table answers first, and the adventure's own title where it is not the book's; or the questions a later scene opens with. */
const startOk = (/** @type {Entry} */ { at, e, reg, rowsOf }) => {
  only(at, e, ["kind", "page", "adventure", "fields"], ["scene", "needed"]);
  for (const need of e.needed ?? []) {
    only(`${at} needed`, need, ["nth", "returns"], ["critical"]);
    if (!isFrom(1, need.nth)) problems.push(`${at} needed: a question is counted from 1`);
    returnsOk(`${at} needed ${need.nth}`, need, rowsOf("adventure"));
  }
  fieldsOk(at, e.fields);
  only(`${at} fields`, e.fields, [], ["questions", "title"]);
  if (!e.fields?.title && !e.fields?.questions) problems.push(`${at}: neither a title nor questions`);
  if (e.fields?.questions && e.fields.questions.op !== "bullets") problems.push(`${at}.questions: the questions are read with the bullets op`);
  if (reg.entries[e.adventure]?.kind !== "adventure") problems.push(`${at}: adventure ${e.adventure} is not an adventure entry`);
};
/** An entry read where its layout says. */
const laidOk = (/** @type {Entry} */ { at, e, reg }) => {
  only(at, e, ["kind", "page", "layout", "at"], ["fields"]);
  for (const [field, op] of Object.entries(e.fields ?? {})) for (const one of [op].flat()) opOk(`${at}.${field}`, one);
  only(`${at} at`, e.at, AT);
  if (!reg.layouts?.[e.layout]) problems.push(`${at}: no layout ${e.layout}`);
};
/** Any other entry. */
const plainOk = (/** @type {Entry} */ { at, e }) => {
  only(at, e, ["kind", "page", "fields"]);
  fieldsOk(at, e.fields);
};
/** What checks an entry of each kind. */
const KINDS = /** @type {Partial<Record<string, (entry: Entry) => void>>} */ ({
  abilities: thingsOk,
  allegiances: thingsOk,
  professions: thingsOk,
  equipment: thingsOk,
  weapons: weaponsOk,
  art: artOk,
  adventure: adventureOk,
  chapter: chapterOk,
  standins: standinsOk,
  tables: tablesOk,
  foes: foesOk,
  specials: specialsOk,
  rules: rulesOk,
  ability: abilityOk,
  npc: saidOk,
  readaloud: saidOk,
  start: startOk,
  questions: questionsOk,
});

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
  given = { id: String(reg.book?.id), effects: Object.values(reg.entries ?? {}).flatMap((e) => /** @type {any} */ (e).effects ?? []), burns: Object.values(reg.entries ?? {}).flatMap((e) => Object.keys(/** @type {any} */ (e).fields ?? {})).flatMap((k) => /^burns\.(?<at>\d+)\.name$/u.exec(k)?.groups?.at ?? []).map((at) => `burns${Number(at) + 1}`) };
  const rowsOf = (/** @type {string} */ kind) => Object.values(reg.entries ?? {}).filter((e) => e.kind === kind).flatMap((e) => e.rows ?? []);
  for (const row of Object.values(reg.entries ?? {}).flatMap((e) => /** @type {any} */ (e).rows ?? [])) {
    if (!/^[a-z]+\d+$/u.test(row.key)) problems.push(`${where}: row key ${row.key} is not neutral`);
    if (keys.has(row.key)) problems.push(`${where}: two rows with the key ${row.key}`);
    keys.add(row.key);
  }
  if (reg.schema !== SCHEMA) problems.push(`${where}: schema ${reg.schema}`);
  only(`${where} book`, reg.book, [...BOOK, reg.book?.print ? "print" : "probe"]);
  if (!reg.book?.print) {
    only(`${where} probe`, reg.book?.probe, PROBE);
    only(`${where} probe box`, reg.book?.probe?.box, BOX);
  }
  for (const [key, entry] of Object.entries(reg.entries ?? {})) {
    if (!/^[a-z]+\d+$/u.test(key)) problems.push(`${where}: entry key ${key} is not neutral`);
    const e = /** @type {any} */ (entry);
    (KINDS[e.kind] ?? (e.layout ? laidOk : plainOk))({ where, at: `${where} ${key}`, e, reg, rowsOf });
  }
  short(where, reg);
}

online = true;
given = { id: "", effects: [], burns: [] };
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
    keys.push(key, ...[...(article.foes ?? []), ...(article.heroes ?? []), ...(article.ancestry ? [article.ancestry] : []), ...(article.extras ?? []), ...(article.adventure ? [article.adventure, ...(article.adventure.people ?? []), ...(article.adventure.questions ?? [])] : [])].map((r) => r.key));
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
