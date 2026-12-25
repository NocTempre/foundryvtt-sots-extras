/**
 * What an adventure brings besides its text: tables to roll on, foes another
 * book prints, its own rewards, and maps with rooms. Pure, so the unit tests
 * check it without Foundry.
 */
import { askFrom } from "../rules/group-ask-math.mjs";
import { escPlain } from "../text.mjs";
import { opened } from "./foes.mjs";

/** @typedef {import("./register.mjs").Op} Op */
/** @typedef {import("./register.mjs").Box} Box */
/** @typedef {(op: Op) => any} Read */
/** @typedef {{key: string, page: number, name: Op, rows: {from: number, to?: number, text: Op}[]}} TableRow a table to roll on, and what each number brings */
/** @typedef {{key: string, page: number, of: string, name: Op, at: Op}} AwayRow a foe another book prints: of: its stamp where that book is imported; at: the page this book says it is on */
/** @typedef {{kind: string, n: Op, name?: Op, when?: Op, one?: boolean}} RewardRow one: the heroes share it, and the GM says who holds it */
/** @typedef {{key: string, name: Op, n?: Op, x: number, y: number, beat: string|null}} RoomRow beat: the beat that tells of it, null where the text has none; x, y: where its number stands on the page */
/** @typedef {{a: string, b: string, needs?: string[]}} WayRow needs: the clues that open it, by their rows' keys */
/** @typedef {{art: string, scenes: string[], rooms: RoomRow[], ways: WayRow[]}} MapRow art: the entry its picture is; scenes: those played on it */

const WHOLE = 100;

/** A reader for what one page prints, where an op names no page of its own. */
export const onPage = (/** @type {Read} */ read, /** @type {number} */ page) => (/** @type {Op} */ op) => read({ page, ...op });

const said = (/** @type {Read} */ read, /** @type {Op|undefined} */ op) => (op ? String(read(op) ?? "").replace(/\s*\n\s*/gu, " ") : "");

/**
 * The tables, as the world's roll tables take them.
 * @param {TableRow[]} rows
 * @param {Read} read
 */
export const tablesFrom = (rows, read) => rows.map((table) => ({
  key: table.key,
  name: said(onPage(read, table.page), table.name),
  rows: table.rows.map(({ from, to, text }) => ({ key: `r${from}`, from, ...(to === undefined ? {} : { to }), html: `<p>${escPlain(said(onPage(read, table.page), text))}</p>` })),
}));

/**
 * The foes another book prints, as they come in while that book is missing.
 * @param {AwayRow[]} rows
 * @param {Read} read
 * @param {(book: string) => string} shortOf how a book is named beside a page
 */
export const awayFrom = (rows, read, shortOf) => rows.map(({ key, page, of, name, at }) => ({ key, of, name: opened(said(onPage(read, page), name)), page: `${shortOf(of.split(".")[0] ?? "")} p. ${said(onPage(read, page), at)}` }));

/**
 * What an adventure gives at its end, as its journal keeps it. What has no
 * condition printed goes to every hero, and what they share to nobody yet.
 * @param {RewardRow[]} rows
 * @param {Read} read
 */
export const rewardsFrom = (rows, read) => rows.map(({ kind, n, name, when, one }) => ({ kind, all: !one, ...(one ? { who: [] } : {}), n: Number(read(n) ?? 0), ...(name ? { name: said(read, name) } : {}), when: said(read, when) }));

/** Whether an adventure's rewards are still to be read off its page: none are kept, or an import before read not one number. */
export const unreadRewards = (/** @type {{n: number}[]|undefined} */ rows) => !rows || (rows.length > 0 && rows.every((r) => !r.n));

/** @typedef {{rule: string, on: string, n?: Op|1, tests?: Op, times?: Op|1, key?: Op, of?: string}} ChaseRule one the page puts on the board: what it does not number stays as every chase has it; 1: a thing the page tells of once */
/** @typedef {{who: string, side: string, aboard?: string, skull?: boolean, bolt?: boolean, many?: Op}} ChaseIn who: a foe's row, or "party"; aboard: the who of the vehicle they are on; many: how many of them */
/** @typedef {{rules: ChaseRule[], people: ChaseIn[]}} ChaseRow */
/** @typedef {{kind: import("../rules/group-ask-math.mjs").Ask["kind"], name?: Op, keys: Op[], difficulty?: Op, damage?: Op, track?: "health"|"morale", leaves?: string, against?: string, ends?: {key: Op, n: Op}, need?: Op, most?: Op, or?: {key: Op, n: Op}, chase?: ChaseRow}} AskRow keys: picks of the sheet's abilities; leaves: one of the module's words, or an effect's key; against: the row of the foe it holds against; ends: the test that ends what a failure leaves; or: the ability that pays at a worse rate, and how many of it count as one */

/** A failure's cost as printed: a Damage Modifier alone is a die's. */
const costFrom = (/** @type {string} */ words) => (/^[+-]\d+$/u.test(words) ? `d${words}` : words);

/** A chase as its beat keeps it, whoever is in it by their rows until the world has them (asksNaming). */
const chaseAt = (/** @type {ChaseRow} */ { rules, people }, /** @type {Read} */ read) => {
  const n = (/** @type {Op|1|undefined} */ op) => (typeof op === "object" ? read(op) : op);
  return {
    rules: rules.map((x) => ({ ...x, n: n(x.n), tests: n(x.tests), times: n(x.times), key: x.key ? said(read, x.key) : "" })),
    people: people.flatMap(({ many, ...x }) => Array.from({ length: Number(n(many) ?? 1) }, (_, i) => ({ ...x, id: i ? `${x.who}.${i + 1}` : x.who }))),
  };
};

/**
 * What a beat asks of the heroes, as the beat keeps it.
 * @param {AskRow[]} rows
 * @param {Read} read
 * @returns {import("../rules/group-ask-math.mjs").Ask[]}
 */
export const beatAsksFrom = (rows, read) => {
  const n = (/** @type {Op|undefined} */ op) => (op ? Number(read(op) ?? 0) : 0);
  const word = (/** @type {Op|undefined} */ op) => (op ? said(read, op) : "");
  return rows.map(({ kind, name, keys, difficulty, damage, track, leaves, against, ends, need, most, or, chase }, i) => askFrom({
    id: `ask${i + 1}`, kind, track, leaves, against, name: word(name), keys: keys.map(word), difficulty: n(difficulty), damage: costFrom(word(damage)),
    endsKey: word(ends?.key), endsAt: n(ends?.n), need: n(need), most: n(most), orKey: word(or?.key), orCount: n(or?.n),
    ...(chase ? { chase: chaseAt(chase, read) } : {}),
  }));
};

/**
 * A scene's beats with the rooms of its map among them, each at its spot in
 * percent of the picture, and the paths between them. A room the book tells of
 * in a beat is that beat; the others follow the last of those, or the scene's
 * opening, and part no endings.
 * @template {{id: string, either?: boolean}} B
 * @param {B[]} beats
 * @param {MapRow} map
 * @param {Box} cut the part of the page the picture is
 * @param {Read} read
 * @param {string} opening the id of the beat the scene opens with
 */
export function withRooms(beats, map, cut, read, opening) {
  const part = (/** @type {number} */ at, /** @type {number} */ from, /** @type {number} */ to) => Math.round(((at - from) / (to - from)) * WHOLE * 10) / 10;
  const rooms = map.rooms.map((r) => ({
    key: r.key, id: beats.some((b) => b.id === r.beat) ? String(r.beat) : r.key, title: said(read, r.name),
    more: { n: said(read, r.n).replace(/\W/gu, ""), place: true, spot: { x: part(r.x, cut.x0, cut.x1), y: part(r.y, cut.y0, cut.y1) } },
  }));
  const idOf = new Map(rooms.map((r) => [r.key, r.id]));
  const sections = beats.map((b) => ({ ...b, ...rooms.find((r) => r.id === b.id)?.more }));
  const last = sections.findLastIndex((b) => rooms.some((r) => r.id === b.id));
  let at = last < 0 ? sections.findIndex((b) => b.id === opening) + 1 : last + 1;
  while (at > 0 && sections[at]?.either) at++;
  return {
    sections: sections.toSpliced(at, 0, ...rooms.filter((r) => r.id === r.key).map((r) => /** @type {any} */ ({ id: r.id, title: r.title, clues: [], ...r.more }))),
    ways: map.ways.map(({ a, b, needs = [] }) => ({ a: String(idOf.get(a)), b: String(idOf.get(b)), note: "", needs })),
  };
}

/**
 * A printed table that is no roll table, for a beat's note and for its journal page.
 * @param {Op[][]} grid the ops of its cells, a row each
 * @param {Read} read
 */
export function gridFrom(grid, read) {
  const cells = grid.map((row) => row.map((op) => said(read, op)));
  return {
    note: cells.map((row) => row.filter(Boolean).join(" \u00b7 ")).join("\n\n"),
    html: `<table>${cells.map((row, i) => `<tr>${row.map((cell) => (i ? `<td>${escPlain(cell)}</td>` : `<th>${escPlain(cell)}</th>`)).join("")}</tr>`).join("")}</table>`,
  };
}
