/**
 * An open question as its own item, a type this module adds to Foundry's
 * Items: something one scene leaves open and another needs answered, whoever
 * answers it. Its answer lives here alone; the title scene, the Adventure board,
 * the Clue manager and the scenes it returns in all read it from the item.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { ANYONE, onRelay, relay } from "../relay.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { words } from "../text.mjs";
import { beatsOf } from "./beats.mjs";
import { CLUE, cluesOf, keyOf } from "./clue.mjs";
import { answerFrom, changedRows, isAnswered, isDue, isOwed, isSeen, mayAnswer, pickedOf, returnsTo } from "./question-math.mjs";
import { flagOf } from "./scene-names.mjs";
import { folderFor } from "./scenes.mjs";
import { isTitle } from "./scene-flag.mjs";

/** The item type, as Foundry names a module's own types. */
export const QUESTION = `${MODULE_ID}.question`;

const t = words("Question");

/** The palette row of a question's mark, by who answers it. */
export const MARKS = /** @type {Record<string, string>} */ ({ gm: "askGm", table: "askTable", heroes: "askHeroes" });

/** What the pick list calls an answer of one's own. */
const OWN = "*";

/**
 * An open question's item as every screen reads it.
 * @param {any} item
 * @returns {import("./question-math.mjs").Question}
 */
export function questionOf(item) {
  const { asked, who, critical, seen, answer, about, options, returns, ref, book } = item.system;
  return { uuid: String(item.uuid), id: String(item.id), name: String(item.name), book, asked, who, critical, seen, answer, about, options: options.map((/** @type {any} */ o) => ({ ...o })), returns: returns.map((/** @type {any} */ r) => ({ ...r })), ref };
}

/** @returns {any[]} the world's open questions, in the order they are filed */
const items = () => /** @type {any[]} */ (game.items?.contents ?? []).filter((i) => i.type === QUESTION).sort((a, b) => a.sort - b.sort);

/** The items asked in an adventure, by the name it goes by. */
export const questionItems = (/** @type {string} */ book) => items().filter((i) => i.system.book === book);

/** The questions asked in one Scene: those of its adventure from before play stand on its title scene. */
export function askedIn(/** @type {any} */ scene) {
  const a = flagOf(scene);
  if (!a) return [];
  return questionItems(String(a.book)).map(questionOf).filter((q) => (q.asked ? q.asked === scene.uuid : isTitle(a)));
}

/** The questions whose answer a scene needs, whichever adventure asked them. */
export const neededIn = (/** @type {any} */ scene, /** @type {Set<string>} */ clues) => (scene ? items().map(questionOf).filter((q) => returnsTo(q, String(scene.uuid), clues)) : []);

/** What the table is asked in one Scene, in the players' sight: the list the title scene and the drawers show. */
export const tableAsks = (/** @type {any} */ scene) => askedIn(scene).filter(mayAnswer);

/** The questions an adventure asks, then those of others that return in it. */
export function questionsFor(/** @type {string} */ book) {
  const here = new Set([
    .../** @type {any[]} */ (game.scenes?.contents ?? []).filter((s) => flagOf(s)?.book === book),
    ...cluesOf(book),
  ].map((d) => String(d.uuid)));
  const all = items().map(questionOf);
  return [...all.filter((q) => q.book === book), ...all.filter((q) => q.book !== book && q.returns.some((r) => here.has(r.uuid)))];
}

/** How many of the critical questions an adventure has or waits for still need an answer. */
export const stillDue = (/** @type {string} */ book) => questionsFor(book).filter((q) => isDue(q, book)).length;

const found = (/** @type {string} */ uuid) => /** @type {any} */ (uuid ? foundry.utils.fromUuidSync(uuid, { strict: false }) : null);

/** The Scene a clue is found in. */
function homeOf(/** @type {any} */ clue) {
  const scenes = /** @type {any[]} */ (game.scenes?.contents ?? []).filter((s) => flagOf(s)?.book === clue.system.book);
  return scenes.find((s) => beatsOf(flagOf(s)).some((b) => b.clues.includes(keyOf(clue))));
}

/** An adventure's own name, for a scene of another. */
const adventureOf = (/** @type {any} */ scene) => String(/** @type {any} */ (game.journal?.get(/** @type {any} */ (flagOf(scene))?.journal))?.name ?? "");

/** A scene's name for the GM, with its adventure's where that is another. */
const sceneNamed = (/** @type {any} */ scene, /** @type {string} */ book) => (flagOf(scene)?.book === book ? String(scene.name) : t("Elsewhere", { adventure: adventureOf(scene), scene: String(scene.name) }));

/**
 * Where an answer returns, in the GM's words.
 * @param {import("./question-math.mjs").Return} to
 * @param {string} book the adventure it is read from
 */
export function returnName({ uuid, beat }, book) {
  const doc = found(uuid);
  if (doc?.type === CLUE) {
    const home = homeOf(doc);
    return t(home ? "InClue" : "TheClue", { scene: home ? sceneNamed(home, book) : "", clue: String(doc.name) });
  }
  if (!doc) return t("NotHere");
  const part = beatsOf(flagOf(doc)).find((b) => b.id === beat);
  return part?.title ? t("InPart", { scene: sceneNamed(doc, book), part: part.title }) : sceneNamed(doc, book);
}

/** Where a question is asked, in the GM's words. */
export function askedName(/** @type {import("./question-math.mjs").Question} */ q, /** @type {string} */ book) {
  if (q.asked) return found(q.asked) ? sceneNamed(found(q.asked), book) : t("NotHere");
  const title = q.book === book ? null : /** @type {any[]} */ (game.scenes?.contents ?? []).find((s) => flagOf(s)?.book === q.book);
  return title ? t("Elsewhere", { adventure: adventureOf(title), scene: t("Before") }) : t("Before");
}

/**
 * A question as a template draws it, with the field that answers it.
 * @param {import("./question-math.mjs").Question} q
 * @param {string} book the adventure it is read from
 * @param {string} at where it stands on the screen, so that no two fields share an id
 */
export function questionView(q, book, at) {
  const pick = pickedOf(q);
  const answered = isAnswered(q);
  const seen = isSeen(q);
  const gm = Boolean(game.user?.isGM);
  return {
    ...q,
    field: `sots-${at}-${q.id}`,
    answered,
    owed: isOwed(q),
    due: isDue(q, book),
    shown: seen,
    // its row in the palette, by who answers it
    mark: MARKS[q.who],
    whoSays: t(`Who.${q.who}`),
    // a player's seat has a field only where the table may answer
    open: gm || mayAnswer(q),
    picks: q.options.length ? [{ value: "", label: t("Blank"), on: !answered }, ...q.options.map((o, i) => ({ value: String(i), label: o.name, about: o.uuid, offered: true, on: i === pick })), { value: OWN, label: t("Own"), on: answered && pick < 0 }] : null,
    own: answered && pick < 0 ? q.answer : "",
    ...(gm ? { askedAt: askedName(q, book), back: q.returns.map((r) => returnName(r, book)) } : {}),
  };
}

/** Writes an answer on the GM's seat. */
async function write(/** @type {any} */ item, /** @type {any} */ said) {
  const got = answerFrom(questionOf(item), said);
  if (got && (got.answer !== item.system.answer || got.about !== item.system.about)) await item.update({ system: got });
}

/**
 * Answers what a field says; a player asks the GM's seat to.
 * @param {HTMLSelectElement|HTMLTextAreaElement} field
 */
function heard(field) {
  const uuid = String(field.closest("[data-asked]")?.getAttribute("data-asked"));
  const listed = field.matches("select");
  if (listed && field.value === OWN) {
    /** @type {HTMLElement|null} */ (field.parentElement?.querySelector("textarea[data-answer]"))?.focus();
    return;
  }
  // the answer itself, not its place: the GM may move the suggestions meanwhile
  const picked = listed ? /** @type {HTMLSelectElement} */ (field).selectedOptions[0].dataset : undefined;
  const said = picked?.offered === undefined ? { text: field.value } : { pick: { name: picked.offered, uuid: picked.about ?? "" } };
  if (game.user?.isGM) void write(found(uuid), said);
  else void relay("question", { uuid, said });
}

/**
 * Changes one of a question's lists. The active GM's seat makes every change, one after another, so that of two GMs at once neither loses theirs.
 * @param {any} item
 * @param {"options"|"returns"} list
 * @param {import("./question-math.mjs").RowChange} what
 */
export const changeList = (item, list, what) => (item.pack ? writeList(item, list, what) : relay("questionRows", { uuid: String(item.uuid), list, what }));

const writeList = (/** @type {any} */ item, /** @type {"options"|"returns"} */ list, /** @type {any} */ what) =>
  inTurn(item, () => {
    const was = item.system.toObject()[list];
    const rows = changedRows(was, what);
    // an array is written whole, so a row taken away is gone
    return rows === was ? undefined : item.update({ [`system.${list}`]: rows });
  });

/** Wires the answers' fields in a part of a window that was just drawn. */
export function wireAnswers(/** @type {HTMLElement} */ part) {
  for (const field of /** @type {NodeListOf<HTMLTextAreaElement>} */ (part.querySelectorAll("[data-answer]"))) {
    field.addEventListener("change", (event) => {
      event.stopPropagation();
      heard(field);
    });
  }
}

/** The question of the row an element is in. */
export const questionAt = (/** @type {Element} */ el) => found(el.closest("[data-asked]")?.getAttribute("data-asked") ?? "");

/** Opens a question's own window from a button in its row. */
export function openQuestion(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
  void questionAt(target)?.sheet?.render(true);
}

/** Takes the question of a button's row out of the world, once its GM is sure. */
export function dropQuestion(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
  void questionAt(target)?.deleteDialog();
}

/** Shows the players a question they do not see, or hides it from them. */
export async function turnSeen(/** @type {any} */ item) {
  if (item) await item.update({ "system.seen": !isSeen(questionOf(item)) });
}

/** Shows the players a question, though the table has yet to reach its scene. */
export async function showQuestion(/** @type {any} */ item) {
  if (item) await item.update({ "system.seen": true });
}

/** The folder of an adventure's questions, made once. */
export function questionFolder(/** @type {string} */ book, /** @type {string} */ label) {
  return folderFor("Item", book, t("Folder", { book: label }), { kind: "questions" });
}

/**
 * A new question, last in its adventure's list.
 * @param {any} journal the adventure's
 * @param {Record<string, any>} [system]
 * @returns {Promise<any>}
 */
export async function newQuestion(journal, system = {}) {
  const book = String(journal.getFlag(MODULE_ID, "adventure"));
  const folder = await questionFolder(book, String(journal.name));
  const last = questionItems(book).at(-1)?.sort ?? 0;
  return foundry.documents.Item.create(/** @type {any} */ ({ name: t("New"), type: QUESTION, folder: folder.id, sort: last + /** @type {any} */ (CONST).SORT_INTEGER_DENSITY, system: { ...system, book } }));
}

/** An adventure's questions of a kind that have an answer. */
const answeredOf = (/** @type {string} */ book, /** @type {(q: import("./question-math.mjs").Question) => boolean} */ which) => questionItems(book).filter((i) => isAnswered(questionOf(i)) && which(questionOf(i)));

/** Takes the answers back of what an adventure asks; what another asked stays. */
export async function clearAnswers(/** @type {string} */ book, /** @type {(q: import("./question-math.mjs").Question) => boolean} */ which) {
  const updates = answeredOf(book, which).map((i) => ({ _id: i.id, system: { answer: "", about: "" } }));
  if (updates.length) await foundry.documents.Item.updateDocuments(/** @type {any} */ (updates));
}

/** How many of an adventure's questions have an answer. */
export const answersIn = (/** @type {string} */ book, /** @type {(q: import("./question-math.mjs").Question) => boolean} */ which) => answeredOf(book, which).length;

/**
 * Has the open screens follow the questions, and hears the players' answers.
 * @param {() => void} rerender
 */
export function followQuestions(rerender) {
  for (const hook of ["createItem", "updateItem", "deleteItem"]) {
    Hooks.on(/** @type {any} */ (hook), (/** @type {any} */ item) => {
      if (item.type === QUESTION) rerender();
    });
  }
  onRelay("questionRows", (what) => {
    const item = found(String(what?.uuid ?? ""));
    return item?.type === QUESTION && !item.pack && ["options", "returns"].includes(what.list) ? item : null;
  }, (what, _user, item) => writeList(item, what.list, what.what));
  // any player may answer, but only what they can see and the table is asked
  onRelay("question", ANYONE, (what) => {
    const item = found(String(what?.uuid ?? ""));
    if (item?.type !== QUESTION || item.pack || !mayAnswer(questionOf(item))) return undefined;
    return write(item, { pick: what.said?.pick, text: what.said?.text });
  });
}
