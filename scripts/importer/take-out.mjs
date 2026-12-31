/**
 * Taking a book, or a site's articles, out: its rules values, the foes, gear,
 * scenes, clues and journals its import made, worked on or not, and what play
 * made of them (owner, 2026-12-29). Heroes in the world stay, and so does what
 * the GM made or typed by hand. Pictures stay on the server.
 *
 * When an import ends, each document it made is stamped with how it looks
 * then, so that the next import knows what has been worked on since.
 */
import { CLUE } from "../adventure/clue.mjs";
import { QUESTION } from "../adventure/question.mjs";
import { SOURCE, copiesIn } from "../adventure/copies.mjs";
import { clearBoards } from "../dashboard/board.mjs";
import { boards, forgetAdventures, hasProgress, running } from "../dashboard/table-record.mjs";
import { keep as keepPursuit, pursuit } from "../rules/chase.mjs";
import { deleteFights } from "../rules/fight-delete.mjs";
import { rulesOf, setBookRules } from "../rules/rules.mjs";
import { ABILITY_ITEM } from "../sheet/ability-item.mjs";
import { linkNotes } from "../sheet/notes.mjs";
import { ORIGIN } from "../sheet/origin.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { hash } from "../hash.mjs";
import { print } from "../print.mjs";
import { keepAwake } from "./pack-awake.mjs";
import { still, wholeOf, writtenOf } from "./take-out-math.mjs";
import { bookIn } from "../adventure/scope.mjs";
import { typeless } from "../sheet/art-math.mjs";
import { boardHead } from "../sheet/board-parts.mjs";
import { esc, words } from "../text.mjs";
import { removal } from "../sheet/writes.mjs";
import { opensAt } from "../window-size.mjs";

const WHOLE = "whole";
/** The order the list shows them in. */
const KINDS = /** @type {const} */ (["fights", "scenes", "journals", "tables", "clues", "questions", "people", "origins", "abilities", "gear"]);
/** The order they are deleted in: what uses others goes before what it uses, and the journals, which tell the book's adventures, last. */
const DELETED = [...KINDS.filter((k) => k !== "journals"), /** @type {const} */ ("journals")];
const t = words("TakeOut");

/** @type {Map<string, any>} a blank document's data, by its kind and type */
const blanks = new Map();

/** What a new document holds before anything is written in it. */
function blankOf(/** @type {any} */ cls, /** @type {string|undefined} */ type) {
  const key = `${cls.documentName}.${type ?? ""}`;
  if (!blanks.has(key)) blanks.set(key, still(cls.cleanData({ name: "", ...(type ? { type } : {}) })));
  return blanks.get(key);
}

/**
 * What is written in a document and in all it holds.
 * @param {any} cls
 * @param {any} source without what play moves
 * @returns {any}
 */
function writtenIn(cls, source) {
  const held = Object.entries(/** @type {Record<string, string>} */ (cls.metadata.embedded ?? {})).filter(([, at]) => source[at]?.length);
  const own = Object.fromEntries(Object.entries(source).filter(([k]) => !held.some(([, at]) => at === k)));
  return { ...writtenOf(own, blankOf(cls, source.type)), ...Object.fromEntries(held.map(([name, at]) => [at, source[at].map((/** @type {any} */ x) => writtenIn(/** @type {any} */ (CONFIG)[name].documentClass, x))])) };
}

/** The mark of how a document looks now; a picture whose file has another type looks the same. */
export const markOf = (/** @type {any} */ doc) => hash(typeless(print(writtenIn(doc.constructor, still(doc.toObject())))));

/** The fields 2026.12.23 knew of the module's own types: its marks held every field there was. */
const THEN = new Map([
  [CLUE, ["key", "book", "scene", "text", "gm", "note", "abilities", "allegiances", "unlinked", "general", "core", "together", "after", "lead", "also", "must", "need", "rank", "fact", "scenes", "beats", "showSkills", "showCore"]],
  [ORIGIN, ["kind", "abilities", "forbidden", "attacks", "factions", "armor", "lifestyle", "note", "ref"]],
  [ABILITY_ITEM, ["kind", "ability", "bonus", "damage", "tracks", "dodgeable", "size", "price", "ranges", "drain", "tags", "use", "cost", "orCost", "together", "asks", "does", "uses", "round", "pool", "note", "ref", "talent"]],
]);

/** The mark 2026.12.23 gave a document that looks like this one. */
function oldMarkOf(/** @type {any} */ doc) {
  const source = doc.toObject();
  // an actor's own items had every field there was as well
  for (const { type, system } of [source, ...(source.items ?? [])]) {
    const then = THEN.get(type);
    if (then) for (const k of Object.keys(system)) if (!then.includes(k) && print(system[k]) === print(blankOf(foundry.documents.Item, type).system[k])) Reflect.deleteProperty(system, k);
  }
  return hash(wholeOf(source));
}

const fits = (/** @type {any} */ doc) => {
  const mark = doc.getFlag(MODULE_ID, WHOLE);
  return Boolean(mark) && (mark === markOf(doc) || mark === oldMarkOf(doc));
};
const bookOf = (/** @type {any} */ doc) => String(doc.getFlag(MODULE_ID, "import")?.book ?? bookIn(doc.getFlag(MODULE_ID, "adventure")?.book ?? ([CLUE, QUESTION].includes(doc.type) ? doc.system.book : "")));

/** @returns {any[]} the world's own compendia, where an import keeps what is not in play yet */
const packs = () => /** @type {any[]} */ ([...(game.packs ?? [])]).filter((p) => p.metadata.packageType === "world" && ["Actor", "Item", "JournalEntry"].includes(p.documentName));

/**
 * Every document a book brought, in the world and its compendia, but for the heroes in the world.
 * @param {string} book
 * @returns {Promise<any[]>}
 */
async function broughtBy(book) {
  const world = [game.combats, game.scenes, game.journal, game.tables, game.items, game.actors].flatMap((c) => /** @type {any[]} */ (c?.contents ?? []));
  const stored = [];
  for (const pack of packs()) {
    const index = await pack.getIndex({ fields: [`flags.${MODULE_ID}.import`] });
    if (index.some((/** @type {any} */ e) => e.flags?.[MODULE_ID]?.import?.book === book)) stored.push(...(await pack.getDocuments()));
  }
  return [...world, ...stored].filter((d) => bookOf(d) === book && !(d.documentName === "Actor" && d.type === "pc" && !d.pack));
}

/**
 * @template T
 * @param {T[]} list
 * @param {(x: T) => string} keyOf
 * @returns {T[][]} the list in groups with one key each
 */
function groupsOf(list, keyOf) {
  const groups = /** @type {Map<string, T[]>} */ (new Map());
  for (const x of list) groups.set(keyOf(x), [...(groups.get(keyOf(x)) ?? []), x]);
  return [...groups.values()];
}

/**
 * @param {any[]} docs
 * @param {(doc: any) => object} change
 */
async function updateAll(docs, change) {
  for (const list of groupsOf(docs, (d) => `${d.documentName}|${d.pack ?? ""}`)) {
    const updates = list.map((d) => ({ _id: d.id, ...change(d) }));
    keepAwake(list[0]);
    await list[0].constructor.updateDocuments(updates, { pack: list[0].pack ?? undefined });
  }
}

/**
 * Before an import: what the table has worked on, which that import must not stamp as its own.
 * @param {string} book
 * @param {Map<string, any>} [asLeft] takes the data of each document nobody has worked on, by its uuid
 * @returns {Promise<Set<string>>}
 */
export async function workedOn(book, asLeft) {
  const worked = new Set();
  for (const doc of await broughtBy(book)) {
    if (fits(doc)) asLeft?.set(String(doc.uuid), still(doc.toObject()));
    else worked.add(String(doc.uuid));
  }
  return worked;
}

/**
 * After an import: notes how each document it made looks now.
 * @param {string} book
 * @param {Set<string>} worked what `workedOn` found before it
 */
export async function stampBook(book, worked) {
  const docs = (await broughtBy(book)).filter((d) => !worked.has(String(d.uuid)) && d.getFlag(MODULE_ID, WHOLE) !== markOf(d));
  await updateAll(docs, (d) => ({ [`flags.${MODULE_ID}.${WHOLE}`]: markOf(d) }));
}

/**
 * @param {any} doc
 * @returns {typeof KINDS[number]}
 */
function kindOf(doc) {
  if (doc.documentName === "Combat") return "fights";
  if (doc.documentName === "Scene") return "scenes";
  if (doc.documentName === "JournalEntry") return "journals";
  if (doc.documentName === "RollTable") return "tables";
  if (doc.documentName === "Actor") return "people";
  if (doc.type === CLUE) return "clues";
  if (doc.type === QUESTION) return "questions";
  if (doc.type === ORIGIN) return "origins";
  return doc.pack && ![ABILITY_ITEM, "investigativeAbility"].includes(doc.type) ? "gear" : "abilities";
}

/** Whether someone made a clue, a question or a Scene by hand in a book's adventure: an import leaves a mark on its own. */
const byHand = (/** @type {any} */ doc) => !doc.pack && (doc.documentName === "Scene" || [CLUE, QUESTION].includes(doc.type)) && !["import", "said", WHOLE].some((flag) => doc.getFlag(MODULE_ID, flag));

/**
 * What the GM's own scenes and fights hold of those who go.
 * @param {any[]} going
 * @param {any[]} from every scene, or every fight
 * @param {"tokens"|"combatants"} list
 * @returns {{on: any, ids: string[]}[]}
 */
function placesOf(going, from, list) {
  const people = new Set(going.filter((d) => d.documentName === "Actor" && !d.pack).map((d) => d.id));
  return from.filter((x) => !going.includes(x)).map((on) => ({ on, ids: on[list].filter((/** @type {any} */ x) => people.has(x.actorId)).map((/** @type {any} */ x) => x.id) })).filter((x) => x.ids.length);
}

/**
 * What taking a book out does, before anything is done.
 * @param {string} book
 */
async function planFor(book) {
  const brought = await broughtBy(book);
  const own = brought.filter(byHand);
  const going = brought.filter((d) => !own.includes(d));
  const kept = new Set(own.map((d) => String(d.uuid)));
  const journals = going.filter((d) => d.documentName === "JournalEntry" && !d.pack);
  return {
    going,
    own,
    // a hero keeps what the GM's own clue told
    copies: copiesIn((scope) => bookIn(scope) === book).filter((c) => !kept.has(String(c.getFlag(MODULE_ID, SOURCE) ?? ""))),
    tokens: placesOf(going, /** @type {any[]} */ (game.scenes?.contents ?? []), "tokens"),
    combatants: placesOf(going, /** @type {any[]} */ (game.combats?.contents ?? []), "combatants"),
    journals,
    // the chase is the running adventure's
    chase: journals.some((j) => j.id === running()?.id) && pursuit() !== null,
    played: hasProgress((id) => bookIn(id) === book) || journals.some((j) => boards().boards?.[j.id]),
    rules: rulesOf(book),
  };
}

/** @typedef {Awaited<ReturnType<typeof planFor>>} Plan */

const count = (/** @type {{ids: string[]}[]} */ places) => places.reduce((n, x) => n + x.ids.length, 0);

/** What a kind's line says of play. */
function noteOf(/** @type {string} */ kind, /** @type {any[]} */ docs, /** @type {Plan} */ plan) {
  if (kind === "fights") return docs.some((d) => d.started) ? t("Note.started") : "";
  if (kind === "scenes") return docs.some((d) => d.active) ? t("Note.active") : "";
  if (kind !== "people") return "";
  return [count(plan.tokens) ? t("Note.tokens", { n: String(count(plan.tokens)) }) : "", count(plan.combatants) ? t("Note.fights", { n: String(count(plan.combatants)) }) : ""].filter(Boolean).join("; ");
}

/**
 * One line of the window: with names, it unfolds to them.
 * @param {string} key
 * @param {number|null} n
 * @param {{names?: string[], note?: string}} [more]
 */
function lineHtml(key, n, { names = [], note = "" } = {}) {
  const head = `<b>${esc(t(`Line.${key}`))}</b>${n === null ? "" : ` <span>${n}</span>`}${note ? `<em>${esc(note)}</em>` : ""}`;
  if (!names.length) return `<li data-line="${key}"><div>${head}</div></li>`;
  const sorted = names.toSorted((a, b) => a.localeCompare(b));
  return `<li data-line="${key}"><details><summary><i class="fa-solid fa-chevron-right"></i>${head}</summary><ul>${sorted.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></details></li>`;
}

/** The two lists of the window: what goes, and what stays. */
function planHtml(/** @type {Plan} */ plan) {
  const { going, own, copies, played, rules } = plan;
  const heroes = /** @type {any[]} */ (game.actors?.contents ?? []).filter((a) => a.type === "pc").length;
  const names = (/** @type {any[]} */ docs) => docs.map((d) => String(d.name));
  const out = [
    ...KINDS.map((kind) => {
      const docs = going.filter((d) => kindOf(d) === kind);
      return docs.length ? lineHtml(kind, docs.length, { names: names(docs), note: noteOf(kind, docs, plan) }) : "";
    }),
    copies.length ? lineHtml("copies", copies.length, { names: copies.map((c) => `${c.parent.name}: ${c.name}`) }) : "",
    played ? lineHtml("played", null) : "",
    rules.goes ? lineHtml("rules", rules.goes) : "",
  ].join("");
  const stay = [
    own.length ? lineHtml("own", own.length, { names: names(own) }) : "",
    rules.stay.length ? lineHtml("ownRules", rules.stay.length, { names: rules.stay }) : "",
    heroes ? lineHtml("heroes", heroes) : "",
  ].join("");
  return `<ul>${out}</ul>${stay ? `<h4>${esc(t("Stay"))}</h4><ul>${stay}</ul>` : ""}`;
}

/**
 * Clears what an import linked to a document that is gone: another book's
 * special to the list that said what it does, a hero's ability to its page,
 * which goes to another book's where one has it.
 * @param {Set<string>} gone their uuids
 */
async function unlink(gone) {
  const dead = (/** @type {any} */ item, /** @type {string} */ flag) => gone.has(String(item.getFlag(MODULE_ID, flag) ?? "").split(".JournalEntryPage.", 1)[0] ?? "");
  const cleared = (/** @type {any[]} */ items, /** @type {string} */ flag) => items.filter((i) => dead(i, flag)).map((i) => ({ _id: i.id, [`flags.${MODULE_ID}.${flag}`]: removal() }));
  const links = cleared(/** @type {any[]} */ (game.items?.contents ?? []), "source");
  if (links.length) await foundry.documents.Item.updateDocuments(links);
  for (const actor of /** @type {any[]} */ (game.actors?.contents ?? [])) {
    const refs = cleared(actor.items.contents, "ref");
    if (refs.length) await actor.updateEmbeddedDocuments("Item", refs);
  }
  await linkNotes();
}

/** Deletes the folders the import made that nothing is in any more, the innermost first. */
async function clearFolders(/** @type {string} */ book) {
  const empty = () => /** @type {any[]} */ (game.folders?.contents ?? []).filter((f) => bookIn(f.getFlag(MODULE_ID, "book")) === book && !f.contents.length && !f.children.length);
  for (let gone = empty(); gone.length; gone = empty()) await foundry.documents.Folder.deleteDocuments(gone.map((f) => f.id));
}

/** Deletes what a book brought, a kind at a time. */
async function deleteAll(/** @type {any[]} */ docs) {
  for (const kind of DELETED) {
    for (const list of groupsOf(docs.filter((d) => kindOf(d) === kind), (d) => String(d.pack ?? ""))) {
      const [first] = list;
      if (kind === "fights") await deleteFights(list);
      else {
        keepAwake(first);
        await first.constructor.deleteDocuments(list.map((d) => d.id), { pack: first.pack ?? undefined });
      }
    }
  }
}

/**
 * Asks, and takes a book out: all it brought, whatever was done with it since,
 * what play made of it with it. The journals go last of the documents, and
 * then what the table found, so one stopped halfway is finished by a second press.
 * @param {string} book its id, or what a site's articles are stamped with
 * @param {string} label its name
 * @returns {Promise<boolean>} whether it is out; false when the GM thinks better of it
 */
export async function takeOut(book, label) {
  const sure = await foundry.applications.api.DialogV2.wait(/** @type {any} */ ({
    window: { title: t("Title", { book: label }) },
    classes: ["sots-extras", "sots-roll-dialog", "sots-board", "sots-take-out"],
    position: opensAt("form"),
    content: `${boardHead({ name: t("Title", { book: label }) })}<p>${esc(t("Intro"))}</p><div class="sots-take-out-list" data-endless>${planHtml(await planFor(book))}</div>`,
    buttons: [
      { action: "ok", icon: "fa-solid fa-trash", label: t("Ok"), callback: () => true },
      // for null Foundry answers with the button's action
      { action: "cancel", label: t("Cancel"), default: true, callback: () => false },
    ],
    rejectClose: false,
  }));
  if (sure !== true) return false;
  // play may have gone on while the window stood open
  const { going, copies, tokens, combatants, journals, chase } = await planFor(book);
  // a document that is gone may no longer tell its own address
  const gone = new Set(going.map((d) => String(d.uuid)));
  if (chase) await keepPursuit(null);
  for (const copy of copies) await copy.delete();
  await setBookRules(book, null);
  for (const { on, ids } of combatants) await on.deleteEmbeddedDocuments("Combatant", ids);
  for (const { on, ids } of tokens) await on.deleteEmbeddedDocuments("Token", ids);
  await deleteAll(going);
  for (const id of new Set(going.map((d) => String(d.pack ?? "")).filter(Boolean))) {
    const pack = /** @type {any} */ (game.packs?.get(id));
    if (pack && !pack.index.size) await pack.deleteCompendium();
  }
  await forgetAdventures((id) => bookIn(id) === book, journals.map((j) => String(j.id)));
  await clearBoards();
  Hooks.callAll(/** @type {any} */ (`${MODULE_ID}.forgotten`));
  await unlink(gone);
  await clearFolders(book);
  await foundry.documents.ChatMessage.create(/** @type {any} */ ({
    whisper: [game.user?.id],
    content: `<p>${esc(t("Done", { book: label, n: String(going.length) }))}</p>`,
  }));
  return true;
}
