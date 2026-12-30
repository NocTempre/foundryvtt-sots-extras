/**
 * The clue manager, for setting a scene up before play: its clues as rows,
 * by beat, every cell changed where it is read, and on top whether the heroes
 * at the table can get out of the scene. Its Chains draw the same clues, of
 * the whole adventure, by what opens what; its Questions list what the
 * adventure leaves open, with the answers. It keeps nothing: each cell writes
 * the clue's own item, and a clue's beat is written on its Scene.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { KeepsTyping } from "../sheet/writes.mjs";
import { namePickLists } from "../sheet/pick-names.mjs";
import { allegianceName, allegianceOptions } from "../adventure/allegiances.mjs";
import { beatsOf } from "../adventure/beats.mjs";
import { CLUE, clueAt, clueChoices, clueName, clueOf, cluesOf, finderName, keyOf, openClue, withUnknown } from "../adventure/clue.mjs";
import { dropQuestion, newQuestion, openQuestion, questionAt, questionItems, questionView, questionsFor, turnSeen, wireAnswers } from "../adventure/question.mjs";
import { placeClue } from "../adventure/scene-record.mjs";
import { sceneDocs } from "../adventure/scenes.mjs";
import { allLead, answerAfter, finders, finds, gapsOf, halves, openers, openersFrom } from "./clue-state.mjs";
import { chainsView, linkUp, openerRule, rowName, turn, unlink } from "./clue-chains.mjs";
import { sceneId } from "./chain-math.mjs";
import { exitsOf, withFacts } from "./clue-flow.mjs";
import { abilityNames, heroes } from "./table-heroes.mjs";
import { atHand, foundIn, keepsNew, scenesOf } from "./table-record.mjs";
import { WithPen } from "../frame.mjs";
import { closestTo } from "../find.mjs";
import { movedRow } from "../adventure/question-math.mjs";
import { listOf, words } from "../text.mjs";
import { opensAt } from "../window-size.mjs";
import { partsOf, RedrawsParts } from "../sheet/parts.mjs";

/** How long changes settle, in thousandths of a second, before the manager draws them. */
const SETTLES = 150;

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

const t = words("Dashboard");
const o = words("Question");
const m = (/** @type {string} */ key, data = {}) => t(`Manage.${key}`, data);

const ID = "sots-extras-clue-manager";
/** What a question's row is dragged as. */
const ROW_DRAG = `${MODULE_ID}.askedRow`;
/** The cells of a row that open to change. */
const CELLS = ["title", "lead", "learn", "found", "leads"];
/** The view of the clues that are in no beat of any scene. */
const LOOSE = "loose";

/**
 * A new clue in a beat of a scene.
 * @param {any} journal the adventure's journal
 * @param {any} scene its Scene
 * @param {string} beat the beat's id; the first beat when it is none
 * @param {Record<string, any>} [system]
 * @param {string} [behind] the clue it comes straight after, by key
 * @returns {Promise<any>}
 */
async function newClue(journal, scene, beat, system = {}, behind = "") {
  const n = Number(scene.getFlag(MODULE_ID, "adventure").n);
  const book = String(journal.getFlag(MODULE_ID, "adventure"));
  const data = { abilities: [], allegiances: [], general: false, text: "", ...system };
  const item = /** @type {any} */ (await foundry.documents.Item.create(/** @type {any} */ ({ name: data.text ? clueName(data, finderName) : m("New"), type: CLUE, system: { ...data, book, scene: n } })));
  await placeClue(item, { beat, behind });
  return item;
}

/**
 * The adventure's clues by id, read from the items themselves, so a clue with nothing left to open it still says so.
 * @param {string} book
 * @returns {Map<string, any>}
 */
function readClues(book) {
  return new Map(cluesOf(book).map(clueOf).map((c) => [c.id, c]));
}

/**
 * A beat's title, or its number while it has none.
 * @param {any} beat
 * @param {number} i
 */
const beatTitle = (beat, i) => beat.title || game.i18n?.format("SOTS-EXTRAS.Clue.BeatN", { n: String(i + 1) });

/**
 * Where a clue leads: the clues it opens, then beats, then scenes.
 * @param {any} c
 * @param {any[]} opened
 * @param {any} at
 * @returns {string[]}
 */
function leadsOf(c, opened, { beats, scenes }) {
  const beatNamed = (/** @type {string} */ id) => {
    const i = beats.findIndex((/** @type {any} */ b) => b.id === id);
    return m("ToBeat", { name: i === -1 ? "?" : beatTitle(beats[i], i) });
  };
  const titled = (/** @type {number} */ n) => scenes.find((/** @type {any} */ x) => x.n === n)?.title ?? t("SceneN", { n });
  return [...opened.map((x) => m("ToClue", { name: rowName(x) })), ...(c.beats ?? []).map(beatNamed), ...(c.scenes ?? []).map(titled)];
}

/** Whether the table sees a clue as soon as it is found, where the clue doesn't say: not one for some of the heroes, nor one its finder shows. */
const showsFound = (/** @type {any} */ { meant, general }, /** @type {any} */ journal) => !meant?.length && (Boolean(general) || !keepsNew(journal?.id));

/** What the adventure's switches say of each thing a clue may show the players. */
const TABLE = /** @type {Record<string, (journal: any, clue: any) => boolean>} */ ({
  showSkills: (journal) => journal?.getFlag(MODULE_ID, "hideTries") === false,
  showCore: (journal) => Boolean(journal?.getFlag(MODULE_ID, "showCore")),
  showFound: (journal, clue) => showsFound(clue, journal),
});

/**
 * What the players see of a clue, before and once it is found: its own answer, else the adventure's.
 * @param {any} c
 * @param {any} journal
 */
function seesOf(c, journal) {
  const labels = { showSkills: "SeeSkill", showCore: "SeeCore", showFound: "SeeFound" };
  return Object.entries(labels).filter(([field]) => !(c.general && field === "showSkills")).map(([field, label]) => {
    const on = c[field] ?? TABLE[field](journal, c);
    const own = typeof c[field] === "boolean";
    return { field, on, own, label: m(label), tip: `${m(`${label}${on ? "Yes" : "No"}`)} ${m(own ? "SeeOwn" : "SeeTable")}` };
  });
}

/**
 * What the fields of an open cell hold, and what each has to pick from.
 * @param {any} c
 * @param {any[]} opened the clues it opens
 * @param {any} at
 */
function fieldsOf(c, opened, { all, clues, scenes, beats, beat, names }) {
  const waits = openers(c);
  const homeOf = (/** @type {string} */ id) => scenes.find((/** @type {any} */ s) => s.sections.some((/** @type {any} */ y) => y.clues.some((/** @type {any} */ z) => z.id === id)));
  const others = clues.filter((/** @type {any} */ x) => x.id !== c.id).map((/** @type {any} */ x) => {
    const home = homeOf(x.id);
    return { value: x.id, label: home ? `${home.title}: ${rowName(x)}` : rowName(x) };
  });
  const missing = waits.filter((k) => !all.has(k)).map((k) => ({ value: k, label: game.i18n?.localize("SOTS-EXTRAS.Clue.FollowsMissing") }));
  const written = Object.fromEntries(["lead", "gm", "note", "fact", "rank"].map((k) => [k, c[k] ?? ""]));
  return {
    ...written,
    name: c.name,
    text: c.text,
    general: c.general,
    together: c.together,
    abilities: c.abilities,
    allegiances: c.allegiances,
    abilityOptions: withUnknown(clueChoices(), c.abilities),
    allegianceOptions: allegianceOptions(c.allegiances, (u) => names[u] || "?"),
    beat,
    beatOptions: beats.map((/** @type {any} */ b, /** @type {number} */ i) => ({ value: b.id, label: beatTitle(b, i) })),
    toBeats: c.beats ?? [],
    toScenes: c.scenes ?? [],
    sceneOptions: scenes.map((/** @type {any} */ x) => ({ value: x.n, label: x.title })),
    waits,
    opened: opened.map((x) => x.id),
    others: [...others, ...missing],
  };
}

/**
 * What a field says, as the clue keeps it.
 * @param {any} field
 * @param {string} name
 */
function saidIn(field, name) {
  if (field.type === "checkbox") return field.checked;
  if (name === "system.rank") return field.value ? Number(field.value) : null;
  return name === "system.scenes" ? [...field.value].map(Number) : field.value;
}

/**
 * The fields that write more than their own value, by name.
 * @type {Partial<Record<string, (item: any, field: any, scene: any) => Promise<unknown>>>}
 */
const WRITES = {
  beat: async (item, field) => {
    await placeClue(item, { n: item.system.scene, beat: field.value });
  },
  home: async (item, field) => {
    if (field.value) await placeClue(item, { n: Number(field.value) });
  },
  opens: (item, field) => item.update({ system: openersFrom([...field.value], item.system) }),
  opened: async (item, field) => {
    const key = keyOf(item);
    const want = new Set(field.value);
    const others = cluesOf(String(item.system.book)).filter((i) => i !== item);
    const updates = others.flatMap((i) => {
      const had = openers(clueOf(i));
      if (had.includes(key) === want.has(keyOf(i))) return [];
      return [{ _id: i.id, system: openersFrom(had.includes(key) ? had.filter((k) => k !== key) : [...had, key], i.system) }];
    });
    await /** @type {any} */ (foundry.documents.Item).updateDocuments(updates);
  },
  // an answer written for a clue that was all lead: what it said becomes the lead
  answer: async (item, field) => {
    if (field.value.trim()) await item.update({ "system.lead": item.system.text, "system.text": field.value });
  },
  // a clue is never left with no name
  name: (item, field) => item.update({ name: field.value.trim() ? field.value : clueName(clueOf(item), finderName) }),
};

/** The manager's window: the rows, and the Chains. */
export class ClueManager extends WithPen(KeepsTyping(RedrawsParts(HandlebarsApplicationMixin(ApplicationV2))), "editBoard") {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    id: ID,
    classes: ["sots-extras", "sots-frame", "sots-clue-manager"],
    window: { title: "SOTS-EXTRAS.Dashboard.Manage.Title", icon: "fa-solid fa-list-check", resizable: true },
    position: opensAt("broad", "tall"),
    actions: {
      edit: ClueManager.#onEdit,
      done: ClueManager.#onDone,
      core: ClueManager.#onCore,
      show: ClueManager.#onShow,
      only: ClueManager.#onOnly,
      editBoard: ClueManager.#onAll,
      add: ClueManager.#onAdd,
      split: ClueManager.#onSplit,
      sheet: openClue,
      view: ClueManager.#onView,
      question: openQuestion,
      questionAdd: ClueManager.#onQuestionAdd,
      questionRemove: dropQuestion,
      questionSeen: (/** @type {Event} */ _event, /** @type {HTMLElement} */ target) => { void turnSeen(questionAt(target)); },
      critical: (/** @type {Event} */ _event, /** @type {HTMLElement} */ target) => {
        const item = questionAt(target);
        void item?.update({ "system.critical": !item.system.critical });
      },
      card: ClueManager.#onCard,
      link: ClueManager.#onLink,
      unlink: ClueManager.#onUnlink,
      must: ClueManager.#onMust,
      need: ClueManager.#onNeed,
    },
  });

  static PARTS = partsOf("clue-manager", ["head", "chains", "panel", "exits", "groups", "questions"], { frame: [".sots-manage-list"], chains: [".sots-chains"] });

  /** The scene listed, by its number, or the clues in none. */
  /** @type {number|"loose"|null} */
  #scene = null;

  /** The cell being changed. */
  #cell = { uuid: "", field: "" };

  /** Whether every cell is open to change at once. */
  #all = false;

  /** Whether the clues are listed, or drawn by what opens what, or the open questions are listed. */
  /** @type {"list"|"chains"|"questions"} */
  #view = "list";

  get #chains() {
    return this.#view === "chains";
  }

  /** The card picked in the Chains, whether the next one clicked is linked to it, and what the last link did. */
  #pick = { id: "", linking: false, said: "" };

  /** The card or scene the next draw brings into view. */
  #reveal = "";

  /** The cell the next draw puts the cursor in. */
  /** @type {{uuid: string, field: string}|null} */
  #enter = null;

  /** The rows that lacked something since the list was cut down to those, so one just mended stays under the cursor. */
  /** @type {Set<string>} */
  #held = new Set();

  /** Whether only the clues that lack something are listed. */
  #gapsOnly = false;

  /** @type {[string, number][]} */
  #hooks = [];

  /** Every clue may be edited, or play move on, while it is open. */
  #follow = foundry.utils.debounce(() => { if (this.rendered) void this.render(); }, SETTLES);

  /** @override */
  get mayEdit() {
    return Boolean(game.user?.isGM);
  }

  /** Whether the pen is on. */
  get editing() {
    return this.#all && this.#view === "list";
  }

  /**
   * @param {number|null} n the scene to list
   * @param {"list"|"questions"|null} view none for the one it was on
   */
  async openAt(n, view) {
    if (n !== null) this.#scene = n;
    if (view) this.#view = view;
    this.#held.clear();
    this.#cell = { uuid: "", field: "" };
    await this.render({ force: true });
  }

  /** @override */
  async _prepareContext(/** @type {any} */ options) {
    const context = await super._prepareContext(options);
    const journal = atHand();
    if (!journal) return Object.assign(context, { empty: true });
    const scenes = scenesOf(journal);
    const all = readClues(String(journal.getFlag(MODULE_ID, "adventure")));
    const clues = [...all.values()];
    const placed = new Set(scenes.flatMap((x) => x.sections.flatMap((/** @type {any} */ y) => y.clues.map((/** @type {any} */ c) => c.id))));
    const loose = clues.filter((c) => !placed.has(c.id));
    const scene = this.#scene === LOOSE ? null : (scenes.find((x) => x.n === this.#scene) ?? scenes[0]);
    const names = abilityNames();
    for (const c of clues) for (const u of c.allegiances) if (!(u in names)) names[u] = allegianceName(u);
    const at = { journal, scenes, scene, all, clues, loose, table: heroes(), names, beats: scene?.sections ?? [] };
    const picks = [...scenes.map((x) => ({ value: String(x.n), label: x.title, on: x === scene })), ...(loose.length || !scene ? [{ value: LOOSE, label: m("Loose"), on: !scene }] : [])];
    const listed = this.#view === "questions" ? this.#questions(journal) : null;
    const shown = listed ?? (this.#chains ? { chains: chainsView({ scenes, loose, all, table: at.table, names, found: withFacts(clues, foundIn(journal)), wild: this.#wild(at), sel: this.#pick.id, linking: this.#pick.linking, said: this.#pick.said }) } : this.#listed(at));
    return Object.assign(context, { empty: false, adventure: journal.name, chains: false, questions: null, scenes: picks }, shown);
  }

  /** The questions the adventure asks, then those of others whose answer returns in it. */
  #questions(/** @type {any} */ journal) {
    const book = String(journal.getFlag(MODULE_ID, "adventure"));
    const rows = questionsFor(book).map((q) => {
      const view = questionView(q, book, "manage");
      return { ...view, mine: q.book === book, neededIn: view.back?.length ? o("NeededIn", { where: view.back[0] }) : o("Needed") };
    });
    const due = rows.filter((r) => r.due);
    if (this.#gapsOnly) for (const r of due) this.#held.add(r.uuid);
    const shown = this.#gapsOnly ? rows.filter((r) => this.#held.has(r.uuid)) : rows;
    const moves = !this.#gapsOnly && rows.filter((r) => r.mine).length > 1;
    const left = due.length === 1 ? o("LeftOne") : o("Left", { n: due.length });
    return {
      questions: { rows: shown.map((r) => ({ ...r, moves: moves && r.mine })), none: o(rows.length ? "NothingOwed" : "None") },
      summary: due.length ? `${left}.` : o(rows.some((r) => r.critical) ? "AllSet" : "NoneCritical"),
      only: this.#gapsOnly,
      canFilter: due.length > 0 || this.#gapsOnly,
    };
  }

  /**
   * The list of a scene's clues, beat by beat, or of those no scene has.
   * @param {any} at
   */
  #listed(at) {
    const { scene, all, loose } = at;
    const beatName = (/** @type {any} */ x) => (!x.title || x.title === scene.title ? t("Opening") : x.title);
    const groups = scene
      ? scene.sections.map((/** @type {any} */ x) => ({ id: x.id, title: beatName(x), rows: x.clues.map((/** @type {any} */ c) => this.#row(all.get(c.id) ?? c, { ...at, from: beatName(x), beat: x.id })) }))
      : [{ id: "", title: m("Loose"), rows: loose.map((/** @type {any} */ c) => this.#row(c, { ...at, from: "", beat: "" })) }];
    const rows = groups.flatMap((/** @type {any} */ g) => g.rows);
    const gaps = rows.filter((/** @type {any} */ r) => r.gaps.length).length;
    if (this.#gapsOnly && this.#all) for (const r of rows) if (r.gaps.length) this.#held.add(r.uuid);
    const stays = (/** @type {any} */ r) => r.gaps.length || r.uuid === this.#cell.uuid || this.#held.has(r.uuid);
    return {
      loose: !scene,
      summary: m(gaps ? "Gaps" : "Whole", { n: gaps, total: rows.length }),
      only: this.#gapsOnly,
      canFilter: gaps > 0 || this.#gapsOnly,
      exits: scene ? this.#exits(scene, at) : [],
      heroless: !at.table.length,
      groups: this.#gapsOnly ? groups.map((/** @type {any} */ g) => ({ ...g, rows: g.rows.filter(stays) })).filter((/** @type {any} */ g) => g.rows.length) : groups,
    };
  }

  /**
   * One clue's row, with the fields of the cell being changed.
   * @param {any} c
   * @param {any} at
   */
  #row(c, at) {
    const { all, clues, table, names } = at;
    const { lead, learn } = halves(c);
    const who = finders(c, table, names);
    const every = [...c.abilities.map((/** @type {string} */ k) => names[k] || k), ...c.allegiances.map((/** @type {string} */ k) => t("Ally", { name: names[k] || "?" }))];
    const opened = clues.filter((/** @type {any} */ x) => openers(x).includes(c.id));
    const waits = openers(c);
    const one = this.#cell.uuid === c.uuid && this.#cell.field ? [this.#cell.field] : [];
    const open = this.#all ? CELLS : one;
    return {
      uuid: c.uuid,
      id: c.id,
      name: rowName(c),
      core: c.core,
      lead: lead || "",
      from: m("From", { from: listOf(waits.map((k) => all.get(k)).filter(Boolean).map(rowName)) || at.from }),
      learn,
      whole: allLead(c),
      gm: c.gm ?? "",
      skills: c.general ? t("Anyone") : listOf(every, c.together ? "conjunction" : "disjunction"),
      rank: c.rank > 1 ? m("Rank", { n: c.rank }) : "",
      who: listOf(who.map((h) => h.name)),
      nobody: !who.length && table.length > 0,
      leads: leadsOf(c, opened, at),
      waits: waits.length ? m("Waits", { names: openerRule(c, all) }) : "",
      note: c.note ? m("Note", { note: c.note }) : "",
      fact: c.fact ? m("Fact", { fact: c.fact }) : "",
      sees: seesOf(c, at.journal),
      gaps: gapsOf(c, { all, names, placed: Boolean(at.beat), heroes: table }).map((g) => t(`Gap.${g}`)),
      // a field's id: a redraw puts the cursor back by it, and every row has the same names
      at: String(c.uuid).replaceAll(/\W/gu, "-"),
      open: Object.fromEntries(open.map((k) => [k, true])),
      editing: open.length && fieldsOf(c, opened, at),
    };
  }

  /**
   * Who at the table can point the way to any core clue, with one of the adventure's wild cards; "" for nobody.
   * @param {any} at
   */
  #wild({ journal, table, names }) {
    const wild = /** @type {string[]} */ (journal.getFlag(MODULE_ID, "wild") ?? []);
    const cards = table.flatMap((/** @type {any} */ h) => wild.filter((k) => finds(h, k)).map((k) => m("WildCard", { hero: h.name, ability: names[k] ?? k })));
    return cards.length ? m("ExitWild", { cards: listOf(cards) }) : "";
  }

  /**
   * Each way out of the scene, with whether the heroes at the table can find it and where it stops.
   * @param {any} scene
   * @param {any} at
   */
  #exits(scene, { journal, scenes, all, clues, table, names }) {
    const known = withFacts(clues, foundIn(journal));
    const wild = this.#wild({ journal, table, names });
    const said = (/** @type {any[]} */ list) => listOf(list.map(rowName));
    return exitsOf(scene.sections, scene.outs, all, table, known).map((x) => {
      const stuck = x.state === "no" || x.state === "part";
      return {
        state: x.state,
        good: x.state === "open" || x.state === "yes",
        title: m(`Exit.${x.state}`, { scene: scenes.find((/** @type {any} */ y) => y.n === x.n)?.title ?? t("SceneN", { n: x.n }) }),
        text: m(`ExitWhy.${x.state}`, { by: said(x.by), stops: said(x.stops ?? []) }) + (stuck ? ` ${(x.core && wild) || m("ExitStand")}` : ""),
      };
    });
  }

  /** @override */
  async _onFirstRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onFirstRender(context, options);
    this.element.addEventListener("change", (/** @type {Event} */ event) => {
      void this.#onChange(/** @type {any} */ (event.target));
    });
    this.element.addEventListener("keydown", (/** @type {KeyboardEvent} */ event) => {
      if (event.key !== "Escape") return;
      if (this.#chains) {
        if (!this.#pick.id) return;
        event.stopPropagation();
        this.#pick = { id: this.#pick.linking ? this.#pick.id : "", linking: false, said: "" };
        void this.render();
        return;
      }
      if (!(this.#cell.field || this.#all)) return;
      event.stopPropagation();
      if (this.#all) /** @type {HTMLElement|null} */ (document.activeElement)?.blur();
      else void ClueManager.#onDone.call(this);
    });
    for (const hook of ["createItem", "updateItem", "deleteItem", "updateScene", "updateActor", "updateJournalEntry", "updateSetting"]) this.#hooks.push([hook, Hooks.on(/** @type {any} */ (hook), this.#follow)]);
  }

  /** @override */
  async _onRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onRender(context, options);
    namePickLists(this.element);
    const asked = options.parts.includes("questions") && /** @type {HTMLElement|null} */ (this.element.querySelector('[data-application-part="questions"]'));
    if (asked) this.#wireQuestions(asked);
    const { uuid, field } = this.#enter ?? {};
    if (uuid) /** @type {HTMLElement|null} */ (this.element.querySelector(`[data-item="${uuid}"] [data-open="${field}"] :is(textarea, input, select)`))?.focus();
    this.#enter = null;
    if (this.#reveal && this.#chains) this.element.querySelector(`[data-band="${this.#reveal}"], [data-card="${this.#reveal}"]`)?.scrollIntoView({ block: "nearest", inline: this.element.querySelector(`[data-card="${this.#reveal}"].sots-chains-clue`) ? "nearest" : "start" });
    this.#reveal = "";
  }

  /** The answers typed in the list of questions, and its rows moved by their grips. */
  #wireQuestions(/** @type {HTMLElement} */ part) {
    wireAnswers(part);
    const idAt = (/** @type {Event} */ event) => closestTo(event.target, "[data-item-id]")?.getAttribute("data-item-id") ?? "";
    part.addEventListener("dragstart", (event) => event.dataTransfer?.setData("text/plain", JSON.stringify({ type: ROW_DRAG, id: idAt(event) })));
    part.addEventListener("dragover", (event) => {
      event.preventDefault();
    });
    part.addEventListener("drop", (event) => {
      const data = /** @type {any} */ (foundry.applications.ux.TextEditor.implementation.getDragEventData(event));
      if (data?.type !== ROW_DRAG) return;
      const list = questionItems(String(atHand()?.getFlag(MODULE_ID, "adventure")));
      const [from, to] = [data.id, idAt(event)].map((id) => list.findIndex((i) => i.id === id));
      const updates = movedRow(list, from, to).map((i, n) => ({ _id: i.id, sort: (n + 1) * /** @type {any} */ (CONST).SORT_INTEGER_DENSITY }));
      void foundry.documents.Item.updateDocuments(/** @type {any} */ (updates));
    });
  }

  /** A new question of the adventure's, open to fill in. */
  /** @this {ClueManager} */
  static async #onQuestionAdd() {
    const item = await newQuestion(atHand());
    item?.sheet.render(true);
  }

  /** @override */
  _onClose(/** @type {any} */ options) {
    void super._onClose(options);
    for (const [hook, id] of this.#hooks.splice(0)) Hooks.off(/** @type {any} */ (hook), id);
  }

  /** The Scene listed. */
  #doc() {
    const scenes = sceneDocs(atHand());
    return this.#scene === LOOSE ? null : (scenes.find((x) => Number(x.getFlag(MODULE_ID, "adventure").n) === this.#scene) ?? scenes[0] ?? null);
  }

  /**
   * Turns to another scene, or to the clues no scene has.
   * @param {string} value
   */
  async #turnTo(value) {
    const loose = value === LOOSE;
    this.#scene = loose ? LOOSE : Number(value);
    this.#held.clear();
    this.#cell = { uuid: "", field: "" };
    this.#reveal = loose ? LOOSE : sceneId(Number(value));
    await this.render();
  }

  /**
   * Writes what one field now says, on the clue, on the clues it opens or on the Scene.
   * @param {any} field
   */
  async #onChange(field) {
    const name = String(field.name ?? field.getAttribute?.("name") ?? "");
    if (!name) return;
    if (name === "scene") {
      await this.#turnTo(field.value);
      return;
    }
    const item = clueAt(field);
    if (!item) return;
    const write = WRITES[name];
    if (write) await write(item, field, this.#doc());
    else await item.update({ [name]: saidIn(field, name) });
  }

  /** @this {ClueManager} */
  static async #onEdit(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    this.#cell = { uuid: String(target.closest("[data-item]")?.getAttribute("data-item")), field: String(target.dataset.cell) };
    this.#enter = this.#cell;
    await this.render();
  }

  /** @this {ClueManager} */
  static async #onDone() {
    // a field still being typed in is saved as it is left
    if (document.activeElement instanceof HTMLElement && this.element.contains(document.activeElement)) document.activeElement.blur();
    this.#cell = { uuid: "", field: "" };
    await this.render();
  }

  /** @this {ClueManager} */
  static async #onCore(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    const item = clueAt(target);
    await item?.update({ "system.core": !item.system.core });
  }

  /** Turns whether players see a clue's finders, that it is core or the clue once found: the other way, that way for good, then as the table's switch says. */
  /** @this {ClueManager} */
  static async #onShow(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    const item = clueAt(target);
    const journal = atHand();
    const field = String(target.dataset.field);
    if (item) await item.update({ [`system.${field}`]: answerAfter(item.system[field], TABLE[field](journal, item.system)) });
  }

  /** @this {ClueManager} */
  static async #onOnly() {
    this.#gapsOnly = !this.#gapsOnly;
    this.#held.clear();
    await this.render();
  }

  /** Opens every cell of the list to change, or shows them all as they read; from the Chains it turns to the list. */
  /** @this {ClueManager} */
  static async #onAll() {
    this.#all = !this.editing;
    this.#view = "list";
    this.#held.clear();
    await ClueManager.#onDone.call(this);
  }

  /** @this {ClueManager} */
  static async #onAdd(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    const scene = this.#doc();
    if (!scene) return;
    const item = await newClue(atHand(), scene, (target.closest("[data-beat]")?.getAttribute("data-beat") ?? ""));
    this.#cell = { uuid: item.uuid, field: "learn" };
    this.#enter = this.#cell;
    await this.render();
  }

  /** Cuts a long clue in two where the cursor stands: what follows is a clue of its own, found the same way. */
  /** @this {ClueManager} */
  static async #onSplit(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    const item = clueAt(target);
    const scene = this.#doc();
    const box = /** @type {HTMLTextAreaElement|null} */ (target.closest(".is-editing")?.querySelector("textarea[name='system.text']"));
    if (!item || !scene || !box) return;
    const [first, rest] = [box.value.slice(0, box.selectionStart).trim(), box.value.slice(box.selectionStart).trim()];
    if (!first || !rest) {
      void ui.notifications?.warn(m("SplitWhere"), { console: false });
      return;
    }
    const s = item.system.toObject();
    const key = keyOf(item);
    const beat = beatsOf(scene.getFlag(MODULE_ID, "adventure")).find((b) => b.clues.includes(key))?.id ?? "";
    await item.update({ "system.text": first });
    await newClue(atHand(), scene, beat, { ...s, key: "", lead: "", gm: "", fact: "", text: rest }, key);
    this.#cell = { uuid: "", field: "" };
    await this.render();
  }

  /** Lists the clues, draws them as chains from the scene listed, or lists the open questions. */
  /** @this {ClueManager} */
  static async #onView(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    this.#view = /** @type {"list"|"chains"|"questions"} */ (target.dataset.view);
    this.#held.clear();
    this.#pick = { id: "", linking: false, said: "" };
    const doc = this.#doc();
    this.#reveal = doc ? sceneId(Number(doc.getFlag(MODULE_ID, "adventure").n)) : LOOSE;
    await ClueManager.#onDone.call(this);
  }

  /** Every clue item of the adventure on the screen, by the id its links go by. */
  static #items() {
    const book = String(atHand()?.getFlag(MODULE_ID, "adventure"));
    return new Map(cluesOf(book).map((i) => [keyOf(i), i]));
  }

  /** Follows a card's chain, or, while linking, links the picked clue to it. */
  /** @this {ClueManager} */
  static async #onCard(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    const id = (target.dataset.card ?? target.dataset.to ?? "");
    const was = this.#pick;
    if (was.linking && id && id !== was.id) {
      const { done, said } = await linkUp(was.id, id, ClueManager.#items());
      this.#pick = { id: was.id, linking: !done, said };
    } else {
      const pickedId = () => {
        if (was.linking) return was.id;
        return was.id === id ? "" : id;
      };
      this.#pick = { id: pickedId(), linking: false, said: "" };
      if (target.dataset.to) this.#reveal = id;
    }
    await this.render();
  }

  /** @this {ClueManager} */
  static async #onLink() {
    this.#pick = { ...this.#pick, linking: !this.#pick.linking, said: "" };
    await this.render();
  }

  /** @this {ClueManager} */
  static async #onUnlink(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    await unlink(String(target.dataset.from), String(target.dataset.to), ClueManager.#items());
  }

  /** @this {ClueManager} */
  static async #onMust(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    const item = ClueManager.#items().get(this.#pick.id);
    if (item) await turn(String(target.dataset.from), item);
  }

  /** @this {ClueManager} */
  static async #onNeed(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    await ClueManager.#items().get(this.#pick.id)?.update({ "system.need": Number(target.dataset.n) });
  }
}

/**
 * Opens the manager on a scene.
 * @param {number|null} n the scene's number, or null for the one it was on
 * @param {"list"|"questions"} [view]
 */
export async function openClueManager(n, view) {
  if (!game.user?.isGM) return;
  await (/** @type {any} */ (foundry.applications.instances.get(ID)) ?? new ClueManager()).openAt(n, view ?? null);
}
