/**
 * Taking a book, or a site's articles, out: its rules values, and the foes, gear, scenes, clues and
 * journals its import made. When an import ends, each document it made is
 * stamped with how it looks then; one that looks different later has been
 * worked on, and stays unless the GM ticks it. Heroes always stay. Pictures
 * stay on the server.
 */
import { CLUE } from "../adventure/clue.mjs";
import { setBookRules } from "../rules/rules.mjs";
import { ABILITY_ITEM, sourceOf } from "../sheet/ability-item.mjs";
import { linkNotes } from "../sheet/notes.mjs";
import { ORIGIN } from "../sheet/origin.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { hash } from "../hash.mjs";
import { print } from "./keep-math.mjs";
import { keepAwake } from "./pack-awake.mjs";
import { planOf, still, wholeOf, writtenOf } from "./take-out-math.mjs";
import { bookIn } from "./scope.mjs";
import { typeless } from "../sheet/art-math.mjs";
import { boardHead } from "../sheet/board-parts.mjs";
import { esc, words } from "../text.mjs";
import { removal } from "../sheet/writes.mjs";
import { opensAt } from "../window-size.mjs";

const WHOLE = "whole";
/** The order the list shows them in, and they are deleted in: what uses others goes before what it uses. */
const KINDS = /** @type {const} */ (["fights", "scenes", "journals", "tables", "clues", "people", "origins", "abilities", "gear"]);
const t = words("TakeOut");

/** @typedef {{id: string, doc: any, kind: typeof KINDS[number], reasons: string[], usedBy: string[], note: string}} Row note: what play left on it, which goes with it */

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
const bookOf = (/** @type {any} */ doc) => String(doc.getFlag(MODULE_ID, "import")?.book ?? bookIn(doc.getFlag(MODULE_ID, "adventure")?.book ?? (doc.type === CLUE ? doc.system.book : "")));

/** @returns {any[]} the world's own compendia, where an import keeps what is not in play yet */
const packs = () => /** @type {any[]} */ ([...(game.packs ?? [])]).filter((p) => p.metadata.packageType === "world" && ["Actor", "Item", "JournalEntry"].includes(p.documentName));

/**
 * Every document a book brought, in the world and its compendia, but for heroes.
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
  return [...world, ...stored].filter((d) => bookOf(d) === book && !(d.documentName === "Actor" && d.type === "pc"));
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
 * @returns {Row["kind"]}
 */
function kindOf(doc) {
  if (doc.documentName === "Combat") return "fights";
  if (doc.documentName === "Scene") return "scenes";
  if (doc.documentName === "JournalEntry") return "journals";
  if (doc.documentName === "RollTable") return "tables";
  if (doc.documentName === "Actor") return "people";
  if (doc.type === CLUE) return "clues";
  if (doc.type === ORIGIN) return "origins";
  return doc.pack && ![ABILITY_ITEM, "investigativeAbility"].includes(doc.type) ? "gear" : "abilities";
}

/**
 * What uses a document: it goes only when they do.
 * @param {any} doc
 * @param {any[]} origins every Profession and Ancestry that may link to it
 * @returns {any[]}
 */
function usersOf(doc, origins) {
  const linking = origins.filter((o) => ["abilities", "forbidden", "attacks", "factions"].flatMap((of) => o.system[of]).some((/** @type {string} */ uuid) => uuid === doc.uuid || uuid.startsWith(`${doc.uuid}.`)));
  const scenes = /** @type {any[]} */ (game.scenes?.contents ?? []);
  const told = (/** @type {any} */ s) => s.getFlag(MODULE_ID, "adventure") ?? {};
  if (doc.pack) return linking;
  if (doc.documentName === "JournalEntry") return [...linking, ...scenes.filter((s) => told(s).journal === doc.id || s._source.journal === doc.id || s.notes.some((/** @type {any} */ n) => n.entryId === doc.id))];
  if (doc.type === CLUE) return scenes.filter((s) => told(s).book === doc.system.book && Object.values(told(s).sections ?? {}).some((/** @type {any} */ x) => Object.values(x.clues ?? {}).includes(doc.system.key)));
  if (doc.documentName === "Item") return /** @type {any[]} */ (game.actors?.contents ?? []).filter((a) => a.items.some((/** @type {any} */ i) => sourceOf(i) === doc.uuid));
  const fights = /** @type {any[]} */ (game.combats?.contents ?? []).filter((c) => bookOf(c));
  if (doc.documentName === "Scene") return fights.filter((c) => c.scene === doc);
  if (doc.documentName === "Actor") return [...fights.filter((c) => c.combatants.some((/** @type {any} */ x) => x.actorId === doc.id)), ...scenes.filter((s) => s.tokens.some((/** @type {any} */ x) => x.actorId === doc.id))];
  return [];
}

/**
 * @param {any} doc
 * @returns {string[]} why it stays unless the GM says otherwise
 */
function reasonsOf(doc) {
  const reasons = [];
  if (!doc.getFlag(MODULE_ID, WHOLE)) reasons.push(t("Why.unknown"));
  else if (!fits(doc)) reasons.push(t("Why.changed"));
  if (doc.documentName === "Combat" && doc.started) reasons.push(t("Why.started"));
  if (doc.documentName === "Scene" && doc.active) reasons.push(t("Why.active"));
  if (doc.documentName === "Actor" && !doc.pack && game.combats?.some((/** @type {any} */ c) => !bookOf(c) && c.combatants.some((/** @type {any} */ x) => x.actorId === doc.id))) reasons.push(t("Why.fight"));
  return reasons;
}

/** What play left on a scene. */
function noteOf(/** @type {any} */ doc) {
  if (doc.documentName !== "Scene") return "";
  const answered = Object.values(doc.getFlag(MODULE_ID, "adventure")?.start ?? {}).some((/** @type {any} */ q) => q?.answer);
  return [doc.tokens.size ? t("Note.tokens", { n: String(doc.tokens.size) }) : "", answered ? t("Note.answers") : ""].filter(Boolean).join("; ");
}

/** @param {Row[]} rows */
function listed(rows) {
  const plan = planOf(rows);
  const line = (/** @type {Row} */ r) => {
    const { goes, by } = plan.get(r.id) ?? { goes: false, by: "" };
    const whichWhy = () => {
      if (r.reasons.length) return r.reasons.join("; ");
      return by ? t("Why.used", { name: /** @type {any} */ (foundry.utils.fromUuidSync(by, { strict: false }))?.name ?? "" }) : r.note;
    };
    const why = whichWhy();
    return `<li><label><input type="checkbox" name="${esc(r.id)}" ${goes ? "checked" : ""}> ${esc(r.doc.name)}</label>${why ? ` <em class="sots-take-out-why">${esc(why)}</em>` : ""}</li>`;
  };
  return KINDS.map((kind) => {
    const of = rows.filter((r) => r.kind === kind).sort((a, b) => Number(plan.get(a.id)?.goes) - Number(plan.get(b.id)?.goes) || a.doc.name.localeCompare(b.doc.name));
    if (!of.length) return "";
    const stay = of.filter((r) => !plan.get(r.id)?.goes).length;
    return `<details ${stay || of.some((r) => r.note) ? "open" : ""}><summary><input type="checkbox" data-sots-all aria-label="${esc(t("All"))}"> ${esc(t(`Kind.${kind}`))} <span>${esc(t(stay ? "CountStay" : "Count", { n: String(of.length), stay: String(stay) }))}</span></summary><ul>${of.map(line).join("")}</ul></details>`;
  }).join("");
}

/** The tick beside a kind shows and sets those under it. */
function tickKinds(/** @type {HTMLElement} */ element) {
  for (const group of element.querySelectorAll("details")) {
    const all = /** @type {HTMLInputElement} */ (group.querySelector("[data-sots-all]"));
    const own = /** @type {HTMLInputElement[]} */ ([...group.querySelectorAll("li input")]);
    const show = () => {
      const n = own.filter((x) => x.checked).length;
      all.checked = n === own.length;
      all.indeterminate = n > 0 && n < own.length;
    };
    all.addEventListener("change", () => {
      for (const x of own) x.checked = all.checked;
    });
    group.addEventListener("change", show);
    show();
  }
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

/**
 * Deletes fights at once. Foundry goes on using the one its tracker shows as
 * each of the others goes, so that one is let go first.
 * @param {any[]} fights
 */
async function deleteFights(fights) {
  const tracker = /** @type {any} */ (ui.combat);
  if (fights.includes(tracker.viewed)) tracker.viewed = null;
  await foundry.documents.Combat.deleteDocuments(fights.map((f) => f.id));
  await tracker.render({ combat: null });
}

/**
 * Asks what goes, and takes it out.
 * @param {string} book its id, or what a site's articles are stamped with
 * @param {string} label its name
 * @returns {Promise<number|null>} how many documents of it are left; null when the GM thinks better of it
 */
export async function takeOut(book, label) {
  const brought = await broughtBy(book);
  const origins = [...new Set([.../** @type {any[]} */ (game.items?.contents ?? []), ...brought])].filter((d) => d.type === ORIGIN);
  /** @type {Row[]} */
  const rows = brought.map((doc) => ({ id: String(doc.uuid), doc, kind: kindOf(doc), reasons: reasonsOf(doc), note: noteOf(doc), usedBy: usersOf(doc, origins).map((u) => String(u.uuid)) }));
  const got = /** @type {Record<string, string>|false|null} */ (await foundry.applications.api.DialogV2.wait(/** @type {any} */ ({
    window: { title: t("Title", { book: label }), resizable: true },
    classes: ["sots-extras", "sots-roll-dialog", "sots-board", "sots-take-out"],
    position: opensAt("form"),
    content: `${boardHead({ name: label })}<p>${esc(t("Intro"))}</p><label class="sots-take-out-rules"><input type="checkbox" name="rules" checked> ${esc(t("Rules"))}</label><div class="sots-take-out-list" data-endless>${listed(rows)}</div><p class="hint">${esc(t("Stays"))}</p>`,
    buttons: [
      { action: "ok", icon: "fa-solid fa-trash", label: t("Ok"), callback: (/** @type {Event} */ _e, /** @type {any} */ button) => Object.fromEntries(new FormData(button.form).entries()) },
      // for null Foundry answers with the button's action
      { action: "cancel", label: t("Cancel"), default: true, callback: () => false },
    ],
    render: (/** @type {Event} */ _e, /** @type {any} */ dialog) => { tickKinds(dialog.element); },
    rejectClose: false,
  })));
  if (!got) return null;
  const going = rows.filter((r) => got[r.id]);
  if (got.rules) await setBookRules(book, null);
  for (const kind of KINDS) {
    for (const list of groupsOf(going.filter((r) => r.kind === kind), (r) => String(r.doc.pack ?? ""))) {
      const first = list.at(0);
      if (first && kind === "fights") await deleteFights(list.map((r) => r.doc));
      else if (first) {
        keepAwake(first.doc);
        await first.doc.constructor.deleteDocuments(list.map((r) => r.doc.id), { pack: first.doc.pack ?? undefined });
      }
    }
  }
  for (const id of new Set(going.map((r) => String(r.doc.pack ?? "")).filter(Boolean))) {
    const pack = /** @type {any} */ (game.packs?.get(id));
    if (pack && !pack.index.size) await pack.deleteCompendium();
  }
  await unlink(new Set(going.map((r) => r.id)));
  await clearFolders(book);
  const stay = rows.filter((r) => !got[r.id]);
  await foundry.documents.ChatMessage.create(/** @type {any} */ ({
    whisper: [game.user?.id],
    content: `<p>${esc(t("Done", { book: label, n: String(going.length) }))}</p>${stay.length ? `<p>${esc(t("Left"))}</p><ul>${stay.map((r) => `<li>@UUID[${r.id}]{${esc(r.doc.name)}}</li>`).join("")}</ul>` : ""}`,
  }));
  return stay.length;
}
