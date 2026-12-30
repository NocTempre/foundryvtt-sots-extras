/**
 * The values an adventure scene keeps in its Scene's flag, as data: the
 * scenes it leads to and comes from are whole numbers, its type a trimmed
 * name, and its sections list the keys of the clues found in it. Pure, so
 * the unit tests check it without Foundry.
 */
import { print } from "../print.mjs";
import { textOf } from "../text.mjs";

/**
 * Scene numbers as stored: whole numbers above zero, each once, in the order
 * given. A form hands them over as strings; a flag written before links were
 * lists holds them as text ("2, 3"), read the same way until its next save.
 * @param {unknown} v
 * @returns {number[]}
 */
export function links(v) {
  const partsOf = () => {
    if (Array.isArray(v)) return v;
    if (typeof v === "string") return v.split(/[^0-9]+/u);
    return v == null ? [] : [v];
  };
  const list = partsOf();
  return [...new Set(list.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
}

/**
 * A scene type as stored: the name, trimmed and single-spaced.
 * @param {unknown} v
 */
export const kindOf = (v) => textOf(v).replaceAll(/\s+/gu, " ").trim();

/**
 * An update to a scene's flag, made data: links become lists of numbers and
 * the type a trimmed name. Links that change mark them as given, so the map
 * stops guessing them from book order, unless the update itself says
 * whether they were. Only the keys the update names change, whether it gives
 * the flag as an object or as `adventure.outs`-style paths.
 * @param {Record<string, unknown>} flag the module's flags in the update
 * @param {{outs?: unknown, ins?: unknown}} [before] the scene's flag as it was
 * @returns {Record<string, unknown>} the same object, tidied
 */
export function tidy(flag, before = {}) {
  const nested = /** @type {Record<string, unknown>|undefined} */ (flag.adventure && typeof flag.adventure === "object" ? flag.adventure : undefined);
  const same = (/** @type {number[]} */ a, /** @type {unknown} */ b) => String([...a].sort((x, y) => (x < y ? -1 : Number(x > y)))) === String(links(b).sort((x, y) => (x < y ? -1 : Number(x > y))));
  let changed = false;
  for (const k of /** @type {const} */ (["outs", "ins"])) {
    if (nested && k in nested) {
      nested[k] = links(nested[k]);
      changed ||= !same(/** @type {number[]} */ (nested[k]), before[k]);
    }
    if (`adventure.${k}` in flag) {
      flag[`adventure.${k}`] = links(flag[`adventure.${k}`]);
      changed ||= !same(/** @type {number[]} */ (flag[`adventure.${k}`]), before[k]);
    }
  }
  if (changed && nested && !("leads" in nested)) nested.leads = true;
  else if (changed && !nested && !("adventure.leads" in flag)) flag["adventure.leads"] = true;
  if (nested && "kind" in nested) nested.kind = kindOf(nested.kind);
  if ("adventure.kind" in flag) flag["adventure.kind"] = kindOf(flag["adventure.kind"]);
  return flag;
}

/**
 * The scene types an adventure uses, each once, sorted.
 * @param {{kind?: string}[]} scenes
 */
export const kindsOf = (scenes) => [...new Set(scenes.map((s) => kindOf(s.kind)).filter(Boolean))].sort((a, b) => a.localeCompare(b));

/** @typedef {{id?: string, title: string, clues: string[], note?: string, place?: boolean, montage?: string, either?: boolean, out?: boolean, [more: string]: any}} Section a scene's section (a beat): its stable id, its clues' keys in the book's order, whether it is a place gone to in any order, and whatever else it holds, kept as it is */

/**
 * The part of a scene a step on or back leads to, in the order they are listed. An ending that does not happen is stepped over.
 * @param {{out?: boolean}[]} sections
 * @param {number} at
 * @param {1|-1} by
 */
export function stepBeat(sections, at, by) {
  let to = at + by;
  while (sections[to]?.out) to += by;
  return sections[to] ? to : at;
}

/** Whether a part of a scene is somewhere the players can be shown: gone to in any order, or with a spot on the map. */
export const isPlace = (/** @type {{place?: boolean, spot?: object}|undefined} */ x) => Boolean(x?.place) || Boolean(x?.spot);

/**
 * Where the endings a beat is one of start and stop: a beat, and each after it that happens in its place.
 * @param {{either?: boolean}[]} sections
 * @param {number} at
 * @returns {{from: number, to: number}} both the beat itself where it is no ending
 */
export function endingsAt(sections, at) {
  let [from, to] = [at, at];
  while (from > 0 && sections[from]?.either) from--;
  while (sections[to + 1]?.either) to++;
  return { from, to };
}

/**
 * A scene's beats with one of each choice of endings happening, and no more: the first not out, else the first.
 * @template {{either?: boolean, out?: boolean}} B
 * @param {B[]} sections
 * @param {number} [pick] the ending that happens, where one was picked
 * @returns {B[]}
 */
export const withEndings = (sections, pick) => sections.map((s, i) => {
  const { from, to } = endingsAt(sections, i);
  const group = sections.slice(from, to + 1);
  const on = pick !== undefined && pick >= from && pick <= to ? pick : from + Math.max(0, group.findIndex((x) => !x.out));
  const beat = { ...s };
  delete beat.out;
  return on === i ? beat : { ...beat, out: true };
});

/** Whether a mark is on, whichever way a form stored it. */
export const isMarked = (/** @type {unknown} */ mark) => Boolean(mark) && mark !== "false";

/**
 * A scene's beats with one taken out; its clues join the beat before it, else the next.
 * @param {Section[]} sections
 * @param {number} at
 * @returns {Section[]}
 */
export function dropBeat(sections, at) {
  const gone = at < 0 ? undefined : sections.at(at);
  const out = sections.filter((_, i) => i !== at).map((s) => ({ ...s, clues: [...s.clues] }));
  const heir = out.at(Math.max(0, at - 1));
  if (gone && heir) heir.clues.push(...gone.clues.filter((k) => !heir.clues.includes(k)));
  return out;
}

/**
 * A scene's beats with one moved to another place in their order.
 * @template T
 * @param {T[]} sections
 * @param {number} from
 * @param {number} to
 * @returns {T[]}
 */
export const movedBeat = (sections, from, to) => (from === to || ![from, to].every((i) => i in sections) ? sections : sections.toSpliced(from, 1).toSpliced(to, 0, sections[from]));

/**
 * A scene's sections with a clue's key taken out of every one.
 * @template {Section} B
 * @param {B[]} sections
 * @param {string} key
 * @returns {B[]}
 */
export const withoutClue = (sections, key) => sections.map((s) => ({ ...s, clues: s.clues.filter((k) => k !== key) }));

/**
 * A scene's sections with a clue's key added once: to the beat of this id,
 * else to the first, else to a new beat titled as the scene.
 * @param {Section[]} sections
 * @param {string} key
 * @param {string} beat the beat's id
 * @param {string} scene the scene's title
 * @param {() => string} make a new beat's id
 * @returns {Section[]}
 */
export function withClue(sections, key, beat, scene, make) {
  const out = sections.map((s) => ({ ...s, clues: [...s.clues] }));
  if (out.some((s) => s.clues.includes(key))) return out;
  const home = out.find((s) => s.id === beat) ?? out.at(0);
  if (home) home.clues.push(key);
  else out.push({ id: make(), title: scene, clues: [key] });
  return out;
}

/**
 * What an adventure's scenes hold once a clue is found in one beat of one of them, or in none.
 * @template {Section} B
 * @param {{n: number, title: string, beats: B[]}[]} scenes
 * @param {string} key the clue's key
 * @param {{n: number|null, beat?: string, behind?: string}} at beat: else the one it is in there, else the first, else a new one titled as the scene; behind: the clue it follows, by key
 * @param {() => string} make a new beat's id
 * @returns {(B[]|null)[]} each scene's beats, null for one that stays as it is
 */
export function homes(scenes, key, { n, beat = "", behind = "" }, make) {
  // where two scenes have one number, the first has it
  const home = scenes.findIndex((s) => s.n === n);
  return scenes.map((scene, i) => {
    const held = scene.beats.filter((b) => b.clues.includes(key));
    if (i !== home) return held.length ? withoutClue(scene.beats, key) : null;
    const stays = held.length === 1 && (!beat || held[0].id === beat || scene.beats.every((b) => b.id !== beat));
    if (stays && !behind) return null;
    const placed = stays ? scene.beats : withClue(withoutClue(scene.beats, key), key, beat || (held.at(0)?.id ?? ""), scene.title, make);
    return /** @type {any[]} */ (placed).map((b) => {
      if (!behind || !b.clues.includes(key) || !b.clues.includes(behind)) return b;
      const rest = b.clues.filter((k) => k !== key);
      return { ...b, clues: rest.toSpliced(rest.indexOf(behind) + 1, 0, key) };
    });
  });
}

/**
 * What a change makes of what a scene holds: each list that is not as it was.
 * The change is given a copy, so one that moves things about in a list it was
 * handed still shows as a change.
 * @template {Record<string, any[]>} H
 * @param {H} held
 * @param {(now: H) => Partial<H>} change what is left out of the answer stays
 * @returns {Partial<H>}
 */
export function changedIn(held, change) {
  const lists = Object.entries(change(structuredClone(held))).filter(([key, list]) => list !== undefined && print(list) !== print(held[key]));
  return /** @type {Partial<H>} */ (Object.fromEntries(lists));
}

/** The title scene's number: before the book's first scene. */
export const TITLE_N = 0;

/** @typedef {{text: string, answer: string}} Question one of the table's questions, and what the table answered */

/**
 * @param {any} flag a Scene's adventure flag
 * @returns {boolean} whether it is the adventure's title scene
 */
export const isTitle = (flag) => Number(flag?.n) === TITLE_N && Boolean(flag?.start);

/**
 * The questions as stored: Foundry's form saves a list keyed by place.
 * @param {unknown} list
 * @returns {Question[]}
 */
export const questionsOf = (list) =>
  (Array.isArray(list) ? list : Object.values(/** @type {Record<string, any>} */ (list ?? {})))
    .filter((q) => q && typeof q === "object")
    .map((q) => ({ text: String(q.text ?? ""), answer: String(q.answer ?? "") }));

/**
 * The book's questions over what the table already answered: an answer stays
 * with its question, and a question the GM added by hand stays after the book's.
 * @param {string[]} book the questions as printed
 * @param {Question[]} had the title scene's questions before this import
 * @returns {Question[]}
 */
export function mergeQuestions(book, had) {
  const answer = new Map(had.map((q) => [q.text, q.answer]));
  return [...book.map((text) => ({ text, answer: answer.get(text) ?? "" })), ...had.filter((q) => !book.includes(q.text))];
}
