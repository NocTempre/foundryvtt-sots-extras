/** The open question's own window, where the GM edits all of it. */
import { WithItemPen } from "../pen.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { KeepsTyping, inTurn, saidOnly } from "../sheet/writes.mjs";
import { partsOf, RedrawsParts } from "../sheet/parts.mjs";
import { rowAt } from "../find.mjs";
import { words } from "../text.mjs";
import { opensAt } from "../window-size.mjs";
import { beatsOf } from "./beats.mjs";
import { CLUE } from "./clue.mjs";
import { MARKS, QUESTION, questionOf, questionView, turnSeen, wireAnswers } from "./question.mjs";
import { QuestionData } from "./question-data.mjs";
import { WHO, movedRow } from "./question-math.mjs";
import { isTitle } from "./scene-flag.mjs";
import { flagOf } from "./scene-names.mjs";
import { adventures, sceneDocs } from "./scenes.mjs";

const { HandlebarsApplicationMixin } = foundry.applications.api;

const t = words("Question");

/** What a row of one of its lists is dragged as. */
const ROW_DRAG = `${MODULE_ID}.questionRow`;
/** What an answer may be, of what is dropped on it. */
const ANSWERS = ["Actor", "Item", "JournalEntry", "JournalEntryPage", "Scene"];
/** Starts the pick of an adventure's own opening, which no Scene stands for. */
const BEFORE = "before:";

const dropped = (/** @type {DragEvent} */ event) => /** @type {any} */ (foundry.applications.ux.TextEditor.implementation.getDragEventData(event));

/** Every adventure of the world with its scenes, each a place a question may be asked in. */
const askedPicks = (/** @type {import("./question-math.mjs").Question} */ q) => adventures().map((/** @type {any} */ journal) => {
  const book = String(journal.getFlag(MODULE_ID, "adventure"));
  const scenes = sceneDocs(journal).filter((s) => !isTitle(flagOf(s)));
  return {
    label: String(journal.name),
    picks: [{ value: `${BEFORE}${book}`, label: t("Before"), on: q.book === book && !q.asked }, ...scenes.map((s) => ({ value: String(s.uuid), label: String(s.name), on: q.asked === s.uuid }))],
  };
});

/** The window of an open question. */
export class QuestionSheet extends WithItemPen(KeepsTyping(RedrawsParts(HandlebarsApplicationMixin(foundry.applications.sheets.ItemSheetV2)))) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    classes: ["sots-extras", "sots-frame", "sots-question"],
    position: opensAt("form"),
    window: { resizable: true, icon: "fa-solid fa-circle-question" },
    form: { submitOnChange: true },
    actions: { addOption: QuestionSheet.#onAddOption, removeRow: QuestionSheet.#onRemoveRow, turnSeen: QuestionSheet.#onSeen },
  });

  static PARTS = partsOf("question-sheet", ["answer", "links"]);

  /** What its title bar shows (scripts/bar.mjs). */
  get bar() {
    const { mark, whoSays, critical } = questionView(questionOf(this.document), "", "bar");
    return { name: this.document.name, typed: this.editing, marks: [{ key: mark, label: whoSays }, ...(game.user?.isGM && critical ? [{ key: "critical", label: t("Critical") }] : [])] };
  }

  /** @override */
  async _prepareContext(/** @type {any} */ options) {
    const context = await super._prepareContext(options);
    const q = questionOf(this.document);
    const view = questionView(q, q.book, "sheet");
    const gm = Boolean(game.user?.isGM);
    return Object.assign(context, {
      q: view,
      isGM: gm,
      editable: this.editing,
      who: WHO.map((id) => ({ id, mark: MARKS[id], label: t(`Who.${id}`), on: q.who === id })),
      asks: gm ? askedPicks(q) : [],
      nowhere: !q.book || Boolean(q.asked && !foundry.utils.fromUuidSync(q.asked, { strict: false })),
      returns: gm ? q.returns.map((r, i) => ({ i, name: view.back?.[i], beats: beatsOf(flagOf(foundry.utils.fromUuidSync(r.uuid, { strict: false }))).filter((b) => b.title).map((b) => ({ value: b.id, label: b.title, on: b.id === r.beat })) })) : [],
    });
  }

  /** @override */
  async _onRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onRender(context, options);
    for (const id of options.parts) {
      const part = /** @type {HTMLElement|null} */ (this.element.querySelector(`[data-application-part="${id}"]`));
      if (part) this.#wire(part);
    }
  }

  /** The fields of a part that are no plain values, and what may be dropped there. */
  #wire(/** @type {HTMLElement} */ part) {
    wireAnswers(part);
    for (const field of /** @type {NodeListOf<HTMLInputElement|HTMLSelectElement>} */ (part.querySelectorAll("[data-row-field]"))) {
      field.addEventListener("change", (event) => {
        event.stopPropagation();
        const [list, name] = String(field.dataset.rowField).split(".");
        const at = Number(field.closest("[data-does]")?.getAttribute("data-does"));
        // a suggestion typed anew is no longer the one that was dropped
        void this.#change(list, (rows) => rows.map((r, i) => (i === at ? { ...r, [name]: field.value, ...(list === "options" ? { uuid: "" } : {}) } : r)));
      });
    }
    const asked = /** @type {HTMLSelectElement|null} */ (part.querySelector("[data-asked-in]"));
    asked?.addEventListener("change", (event) => {
      event.stopPropagation();
      if (!asked.value) return;
      const before = asked.value.startsWith(BEFORE);
      const book = before ? asked.value.slice(BEFORE.length) : String(flagOf(foundry.utils.fromUuidSync(asked.value))?.book ?? "");
      void this.document.update(/** @type {any} */ ({ system: { book, asked: before ? "" : asked.value } }));
    });
    for (const zone of /** @type {NodeListOf<HTMLElement>} */ (part.querySelectorAll("[data-drop]"))) {
      const list = String(zone.dataset.drop);
      zone.addEventListener("dragstart", (event) => event.dataTransfer?.setData("text/plain", JSON.stringify({ type: ROW_DRAG, at: Number(rowAt(event)), list, item: this.document.uuid })));
      zone.addEventListener("dragover", (event) => {
        event.preventDefault();
      });
      zone.addEventListener("drop", (event) => {
        event.stopPropagation();
        void this.#onDropped(list, dropped(event), rowAt(event));
      });
    }
  }

  /**
   * A row put in another place, or something of the world dropped on a list or on the answer.
   * @param {string} list
   * @param {any} data
   * @param {string|null} to the row it was let go on
   */
  async #onDropped(list, data, to) {
    if (data?.type === ROW_DRAG) {
      if (this.editing && data.item === this.document.uuid && data.list === list && to !== null) await this.#change(list, (rows) => movedRow(rows, data.at, Number(to)));
      return;
    }
    const doc = /** @type {any} */ (data?.uuid ? await foundry.utils.fromUuid(data.uuid) : null);
    if (!doc || !this.isEditable) return;
    if (list === "returns") {
      const may = doc.type === CLUE || (doc.documentName === "Scene" && flagOf(doc));
      if (!may) void ui.notifications?.warn(t("ReturnsWhat"), { console: false });
      else if (this.editing) await this.#change("returns", (rows) => (rows.some((r) => r.uuid === doc.uuid) ? rows : [...rows, { uuid: doc.uuid, beat: "" }]));
    } else if (ANSWERS.includes(doc.documentName)) {
      const said = { name: String(doc.name), uuid: String(doc.uuid) };
      if (list === "answer") await this.document.update(/** @type {any} */ ({ system: { answer: said.name, about: said.uuid } }));
      else if (this.editing) await this.#change("options", (rows) => [...rows, said]);
    }
  }

  /**
   * Changes one of its lists, after any change to it before.
   * @param {string} list
   * @param {(rows: any[]) => any[]} make
   */
  #change(list, make) {
    const item = /** @type {any} */ (this.document);
    // an array is written whole, so a row taken away is gone
    return inTurn(item, () => item.update({ [`system.${list}`]: make(item.system.toObject()[list]) }));
  }

  /** @this {QuestionSheet} */
  static async #onAddOption() {
    await this.#change("options", (rows) => [...rows, { name: "", uuid: "" }]);
  }

  /** @this {QuestionSheet} */
  static async #onRemoveRow(/** @type {Event} */ _event, /** @type {HTMLElement} */ target) {
    const at = Number(target.closest("[data-does]")?.getAttribute("data-does"));
    await this.#change(String(target.closest("[data-drop]")?.getAttribute("data-drop")), (rows) => rows.filter((_r, i) => i !== at));
  }

  /** @this {QuestionSheet} */
  static async #onSeen() {
    await turnSeen(this.document);
  }

  /** @override */
  _processFormData(/** @type {any} */ event, /** @type {any} */ form, /** @type {any} */ formData) {
    return saidOnly(form, super._processFormData(event, form, formData), event);
  }
}

export function registerQuestions() {
  Hooks.once("init", () => {
    Object.assign(CONFIG.Item.dataModels, { [QUESTION]: QuestionData });
    Object.assign(CONFIG.Item.typeIcons, { [QUESTION]: "fa-solid fa-circle-question" });
    foundry.applications.apps.DocumentSheetConfig.registerSheet(foundry.documents.Item, MODULE_ID, QuestionSheet, { types: /** @type {any} */ ([QUESTION]), makeDefault: true, label: "SOTS-EXTRAS.Question.Sheet" });
    void foundry.applications.handlebars.loadTemplates({ sotsAnswer: `modules/${MODULE_ID}/templates/answer.hbs`, sotsNeeded: `modules/${MODULE_ID}/templates/needed.hbs` });
  });
}
