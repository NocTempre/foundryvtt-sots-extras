/**
 * The clue's own sheet, where the GM edits all of it.
 */
import { partyHeroes } from "../party.mjs";
import { WithItemPen } from "../pen.mjs";
import { trackName } from "../sheet/tracks.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { isMeant, readyName } from "../sheet/ready-heroes.mjs";
import { KeepsTyping, saidOnly } from "../sheet/writes.mjs";
import { namePickLists } from "../sheet/pick-names.mjs";
import { allegianceName, allegianceOptions } from "./allegiances.mjs";
import { beatsOf } from "./beats.mjs";
import { openers, openersFrom } from "../dashboard/clue-state.mjs";
import { placeClue } from "./scene-record.mjs";
import { seatName } from "./scene-names.mjs";
import { actorWith } from "../find.mjs";
import { clueChoices, CLUE, cluesOf, withUnknown, keyOf } from "./clue.mjs";
import { ClueData } from "./clue-data.mjs";
import { words } from "../text.mjs";
import { opensAt } from "../window-size.mjs";
import { partsOf, RedrawsParts, showPages } from "../sheet/parts.mjs";

const { HandlebarsApplicationMixin } = foundry.applications.api;

const t = words("Clue");

/** The clue's sheet: every field the GM may change, the lists one name a line. */
export class ClueSheet extends WithItemPen(KeepsTyping(RedrawsParts(HandlebarsApplicationMixin(foundry.applications.sheets.ItemSheetV2)))) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    classes: ["sots-extras", "sots-frame", "sots-clue"],
    position: opensAt("note"),
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: { giveTo: ClueSheet.#onGiveTo, unlink: ClueSheet.#onUnlink, noPlace: ClueSheet.#onNoPlace },
  });

  static PARTS = partsOf("clue-sheet", ["words", "who", "meant", "marks", "where", "place", "follows", "leads"]);

  static TABS = { primary: { initial: "says", tabs: ["says", "finds", "leads"].map((id) => ({ id, label: `SOTS-EXTRAS.Clue.Page.${id}` })) } };

  /** What its title bar shows (scripts/bar.mjs). */
  get bar() {
    const { name, system } = /** @type {any} */ (this.document);
    return { name, typed: this.editing, marks: [{ key: "clue", label: "" }, ...(game.user?.isGM && system.core ? [{ key: "core", label: t("Core") }] : [])], who: system.scene ? t("InScene", { n: system.scene }) : "" };
  }

  /** A world clue's "Give to…", for the GM: a copy on each hero chosen (found.mjs). */
  /** @override */
  _getHeaderControls() {
    const item = /** @type {any} */ (this.document);
    const give = game.user?.isGM && !item.parent ? [{ icon: "fa-solid fa-hand-holding", label: "SOTS-EXTRAS.Found.GiveTo", action: "giveTo" }] : [];
    return [...super._getHeaderControls(), ...give];
  }

  /** @this {ClueSheet} */
  static async #onGiveTo() {
    const { giveDialog } = await import("./found.mjs");
    await giveDialog(this.document);
  }

  /** A name an older world gave, taken off once the GM has linked its Allegiance or does not want it. */
  /** @this {ClueSheet} */
  static async #onUnlink(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const item = /** @type {any} */ (this.document);
    const name = target.dataset.name ?? "";
    await item.update({ "system.unlinked": item.system.unlinked.filter((/** @type {string} */ n) => n !== name) });
  }

  /** @this {ClueSheet} */
  static async #onNoPlace() {
    await this.document.update(/** @type {any} */ ({ "system.place": "" }));
  }

  /**
   * A journal entry dropped on the Allegiances adds it as one that finds the clue.
   * @override
   */
  async _onRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onRender(context, options);
    showPages(this);
    namePickLists(this.element);
    const drawn = (/** @type {string} */ id, /** @type {string} */ at) => (options.parts.includes(id) ? this.element.querySelector(at) : null);
    const zone = drawn("who", ".sots-clue-allies");
    zone?.addEventListener("dragover", (event) => {
      event.preventDefault();
    });
    zone?.addEventListener("drop", (event) => {
      void this.#onDropAllegiance(/** @type {DragEvent} */ (event));
    });
    const place = drawn("place", ".sots-clue-place");
    place?.addEventListener("dragover", (event) => {
      event.preventDefault();
    });
    place?.addEventListener("drop", (event) => {
      void this.#onDropPlace(/** @type {DragEvent} */ (event));
    });
  }

  /** @param {DragEvent} event */
  async #onDropPlace(event) {
    const data = /** @type {any} */ (foundry.applications.ux.TextEditor.implementation.getDragEventData(event));
    if (!["JournalEntry", "JournalEntryPage"].includes(data?.type) || !data.uuid || !this.editing) return;
    await this.document.update(/** @type {any} */ ({ "system.place": data.uuid }));
  }

  /** @param {DragEvent} event */
  async #onDropAllegiance(event) {
    const data = /** @type {any} */ (foundry.applications.ux.TextEditor.implementation.getDragEventData(event));
    if (data?.type !== "JournalEntry" || !data.uuid || !this.editing) return;
    const item = /** @type {any} */ (this.document);
    if (!item.system.allegiances.includes(data.uuid)) await item.update({ "system.allegiances": [...item.system.allegiances, data.uuid] });
  }

  /** @override */
  async _prepareContext(/** @type {any} */ options) {
    const context = await super._prepareContext(options);
    const item = /** @type {any} */ (this.document);
    const s = item.system;
    const beats = beatsOf(/** @type {any} */ (sceneOf(item))?.getFlag(MODULE_ID, "adventure"));
    // every other clue of its adventure may open it, by the key the screen finds them by
    const clues = cluesOf(String(s.book)).filter((i) => keyOf(i) !== keyOf(item)).sort((a, b) => (a.system.scene ?? Infinity) - (b.system.scene ?? Infinity) || String(a.name).localeCompare(String(b.name)));
    const opens = openers(s);
    const scenes = (game.scenes?.contents ?? []).filter((/** @type {any} */ x) => s.book && x.getFlag(MODULE_ID, "adventure")?.book === s.book).map((/** @type {any} */ x) => ({ value: Number(x.getFlag(MODULE_ID, "adventure").n), label: seatName(x) })).sort((a, b) => a.value - b.value);
    const openerOptions = [...clues.map((i) => ({ value: keyOf(i), label: i.system.scene ? t("OpenerIn", { scene: scenes.find((x) => x.value === i.system.scene)?.label ?? t("InScene", { n: String(i.system.scene) }), name: String(i.name) }) : String(i.name) })), ...opens.filter((k) => clues.every((i) => keyOf(i) !== k)).map((k) => ({ value: k, label: t("FollowsMissing") }))];
    const show = [{ value: "", label: t("ShowTable") }, { value: "true", label: t("ShowYes") }, { value: "false", label: t("ShowNo") }];
    return Object.assign(context, {
      item,
      system: s,
      editable: this.editing,
      isGM: Boolean(game.user?.isGM),
      // where it leads is the GM's to know
      pages: Object.values(context.tabs ?? {}).filter((tab) => tab.id !== "leads" || game.user?.isGM),
      // every ability the sheet prints, and any key the clue holds that the registry does not
      // every ability the GM's ability groups name, and any key the clue holds that they do not
      abilityOptions: withUnknown(clueChoices(), s.abilities),
      // every imported Allegiance, and any other journal entry the GM dropped in
      allegianceOptions: allegianceOptions(s.allegiances, (u) => allegianceName(u) || t("MissingAllegiance")),
      unlinked: s.unlinked,
      placeLink: s.place ? await foundry.applications.ux.TextEditor.implementation.enrichHTML(`@UUID[${s.place}]`) : "",
      // the party, and any other hero it already is for
      meantOptions: meantOptions(s.meant),
      costs: /** @type {const} */ (["health", "morale"]).map((track) => ({ name: `system.costs.${track}`, value: s.costs[track], label: trackName(track) })),
      // the beats of the clue's scene, the one it is in chosen
      beats: beats.map((b, i) => ({ id: b.id, label: b.title || t("BeatN", { n: String(i + 1) }), chosen: b.clues.includes(keyOf(item)) })),
      // shown once enough of the clues picked are found; a key no clue of the adventure has stays listed, marked
      opens,
      openerOptions,
      mustOptions: openerOptions.filter((o) => opens.includes(o.value)),
      several: opens.length > 1,
      sceneOptions: [...scenes, ...s.scenes.filter((/** @type {number} */ n) => scenes.every((x) => x.value !== n)).map((/** @type {number} */ n) => ({ value: n, label: t("InScene", { n: String(n) }) }))],
      beatOptions: [...beats.map((b, i) => ({ value: b.id, label: b.title || t("BeatN", { n: String(i + 1) }) })), ...s.beats.filter((/** @type {string} */ id) => beats.every((b) => b.id !== id)).map((/** @type {string} */ id) => ({ value: id, label: t("BeatMissing") }))],
      shows: [
        { name: "system.showSkills", label: t("ShowSkills"), value: String(s.showSkills ?? ""), options: show },
        { name: "system.showCore", label: t("ShowCore"), value: String(s.showCore ?? ""), options: show },
        { name: "system.showFound", label: t("ShowFound"), value: String(s.showFound ?? ""), options: show },
      ],
    });
  }

  /**
   * The beat picked is kept on the scene, which lists its beats' clues; the
   * clue itself stores no beat.
   * @override
   */
  _processFormData(/** @type {any} */ event, /** @type {any} */ form, /** @type {any} */ formData) {
    const data = /** @type {any} */ (saidOnly(form, super._processFormData(event, form, formData), event));
    const beat = typeof data.beat === "string" ? data.beat : null;
    delete data.beat;
    const item = /** @type {any} */ (this.document);
    // the clues that open it are one pick, kept as the book's own and the rest
    if (Array.isArray(data.opens)) data.system = Object.assign(data.system ?? {}, openersFrom(data.opens, { after: item.system.after, must: data.system?.must ?? item.system.must }));
    delete data.opens;
    const scene = /** @type {any} */ (sceneOf(item));
    if (beat !== null && scene) {
      const beats = beatsOf(scene.getFlag(MODULE_ID, "adventure"));
      const n = data.system && "scene" in data.system ? data.system.scene : item.system.scene;
      // a scene changed with it takes the clue along: the beats offered were the one before's
      if (n === item.system.scene && !beats.find((b) => b.id === beat)?.clues.includes(keyOf(item))) void placeClue(item, { n, beat });
    }
    return data;
  }
}

/**
 * The heroes a clue may be for: the party, and whoever it already names.
 * @param {string[]} held actor ids; one of a compendium's means whoever was dragged in from it
 */
function meantOptions(held) {
  const party = partyHeroes().map((/** @type {any} */ a) => ({ value: held.find((id) => isMeant(a, id)) ?? String(a.id), label: String(a.name) }));
  return [...party, ...held.filter((id) => !party.some((p) => p.value === id)).map((id) => ({ value: id, label: String(actorWith(id)?.name ?? readyName(id) ?? t("MeantGone")) }))];
}

/**
 * The Scene a clue is found in: its book's scene of its number.
 * @param {any} item
 */
const sceneOf = (item) => (item.system.scene ? (game.scenes?.contents ?? []).find((/** @type {any} */ s) => {
  const a = s.getFlag(MODULE_ID, "adventure");
  return a?.book === item.system.book && Number(a?.n) === item.system.scene;
}) : null);

export function registerClues() {
  Hooks.once("init", () => {
    Object.assign(CONFIG.Item.dataModels, { [CLUE]: ClueData });
    foundry.applications.apps.DocumentSheetConfig.registerSheet(foundry.documents.Item, MODULE_ID, ClueSheet, { types: /** @type {any} */ ([CLUE]), makeDefault: true, label: "SOTS-EXTRAS.Clue.Sheet" });
  });
}
