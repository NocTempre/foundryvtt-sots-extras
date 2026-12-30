/**
 * An online article's adventure as a book's is read: its scenes, beats and
 * clues are rows, each at its block. A block stands where a book's paragraph
 * would: its number for the page. Pure, so the unit tests check it without Foundry.
 */
import { readerOf } from "./article.mjs";
import { overrun, typedScenes } from "./clues.mjs";
import { rewardsFrom } from "./parts.mjs";
import { questionAt } from "./question-rows.mjs";

/** @typedef {import("./article.mjs").WebOp} WebOp */
/** @typedef {Omit<import("./clues.mjs").Row, "page"|"x"|"y"> & {block: number}} StoryRow a book's row, at a block */
/** @typedef {{key: string, scene: number, block: number, fields: {name: WebOp, biography: WebOp[]}}} PersonRow someone the article names without stats, by the scene they are met in */
/** @typedef {{key: string, block: number, of: string, name: WebOp}} AwayRow a foe the article names and a book prints; of: that book's stamp for it */
/** @typedef {import("./parts.mjs").RewardRow & {block: number}} RewardRow */
/** @typedef {{key: string, text: [number, number], omit?: number[], rows: StoryRow[], people?: PersonRow[], away?: AwayRow[], rewards?: RewardRow[], questions?: (import("./question-rows.mjs").QuestionRow & {block: number})[]}} Adventure text: the first and last block that is told of it; omit: those that only say which scenes lead where, which the rows say */
/** @typedef {{key: string, scene: number, name: string, biography: string}} Person */
/** @typedef {{blocks: import("./adventure.mjs").Block[], scenes: import("./clues.mjs").TypedScene[], people: Person[], away: {key: string, of: string, name: string}[], rewards: ReturnType<typeof rewardsFrom>, questions: import("./question-rows.mjs").Asked[], unread: string[]}} Story unread: the rows nothing was found for, and the sidebars and stat blocks that run on */

/** The level of a heading within a chapter. */
const UNDER = 3;

/** A row as a book's stands: at the top of the page its block is. */
export const placed = (/** @type {StoryRow} */ { block, ...row }) => ({ ...row, page: block, x: 0, y: 0 });

/**
 * @param {Adventure} adventure
 * @param {import("./article.mjs").Block[]} all the article's blocks
 * @param {import("./clues.mjs").Ability[]} abilities the sheet's
 * @returns {Story}
 */
export function storyAt({ text: [from, to], omit = [], rows, people = [], away = [], rewards = [], questions = [] }, all, abilities) {
  const depth = all.flatMap(({ kind }) => (/^h\d$/u.test(kind) ? [Number(kind[1])] : []));
  const top = Math.min(...depth);
  // a foe's name heads its stat block, whatever the site sets it in
  const foes = new Set(rows.flatMap((r) => (r.is === "foe" ? [r.block] : [])));
  const levelOf = (/** @type {string} */ kind, /** @type {number} */ i) => {
    if (/^h\d$/u.test(kind)) return Number(kind[1]) - top + 1;
    return foes.has(i) ? UNDER : 0;
  };
  const blocks = all.map(({ kind, text }, page) => ({ level: levelOf(kind, page), text, page, x: 0, y: 0, ...(kind === "li" ? { bullet: "\u2022" } : {}) })).slice(from, to + 1);
  // what an article lists in a beat is the beat's to tell, a bullet or not
  const typed = typedScenes(blocks.filter((b) => !omit.includes(b.page)).map(({ bullet: _, ...b }) => b), rows.map(placed), (row) => (op) => readerOf(all, { block: row.page })(/** @type {WebOp} */ (op)), abilities);
  // an article has no pages to point at
  const scenes = typed.map((s) => ({ ...s, from: 0 }));
  const read = people.map(({ key, scene, block, fields }) => {
    const said = (/** @type {WebOp} */ op) => String(readerOf(all, { block })(op) ?? "");
    return { key, scene, name: said(fields.name), biography: fields.biography.map(said).join("\n") };
  });
  const named = away.map(({ key, block, of, name }) => ({ key, of, name: String(readerOf(all, { block })(name) ?? "") }));
  const given = rewards.flatMap(({ block, ...row }) => rewardsFrom([row], (op) => readerOf(all, { block })(/** @type {WebOp} */ (op))));
  const open = questions.map((row, i) => questionAt(row, readerOf(all, row), i, ""));
  return { blocks, scenes, people: read, away: named, rewards: given, questions: open, unread: [...rows.filter((r) => r.block < from || r.block > to), ...read.filter((p) => !p.name || !p.biography), ...named.filter((f) => !f.name), ...open.filter((q) => !q.name)].map((r) => r.key).concat(overrun(blocks, rows.map(placed))) };
}
