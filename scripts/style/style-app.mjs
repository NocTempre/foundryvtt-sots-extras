/**
 * The Style window: every colour, icon, picture, shape and starting font of
 * the module in one place, for the GM. A change shows at once in the preview
 * beside it and nowhere else until it is saved for everyone; closing the
 * window lets it go.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { pickWorldArt } from "../sheet/art-picker.mjs";
import { iconHtml } from "../sheet/icons.mjs";
import { abilityGroups } from "../sheet/ability-groups.mjs";
import { groupKey, seedOf, wornBy } from "../rules/table-store.mjs";
import { words } from "../text.mjs";
import { changedKeys, draftOf, restyles, saveDraft, startOf } from "./style-draft.mjs";
import { baseOf, isGone, isStyle, ownStyles, SHIPPED, styleDoc, usedStyle, useStyle } from "./style-doc.mjs";
import { STYLE_HOOK } from "./style.mjs";
import { FACE_IDS, FONT_KINDS, PAGE, PICKS, SIZES, START, isColor, styleWarnings, twinOf, wholeStyle } from "./style-math.mjs";
import { pickIcon } from "./icon-picker.mjs";
import { previewBoard, previewHtml, previewVars } from "./style-preview.mjs";
import { opensAt } from "../window-size.mjs";
import { partsOf, RedrawsParts } from "../sheet/parts.mjs";
import { AsksToClose, mayLeave } from "../sheet/leaving.mjs";

/** @typedef {import("./style-draft.mjs").Draft} Draft */
/** @typedef {{near: string}|{read: true}} Warning */

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
const t = words("Style");

/** The palette's rows in the groups the window shows; the ability groups and the tracks stand apart. */
const MARKS = {
  who: ["hero", "foe", "ally", "enemy", "ancestry", "spirit"],
  points: ["corruption", "talent", "advance", "temporary", "wealth", "lifestyle", "refresh", "uses", "iconic", "defense", "offense", "cover"],
  // on the tab of paper and words
  page: ["ink", "bar", "turn", "good", "link", "sanctum"],
};
/** The Adventure board has a tab of its own: what its cards are marked with, and their frames. */
const BOARD = { adventure: ["core", "critical", "reward", "clue", "askGm", "askTable", "askHeroes"], cards: ["cardClue", "cardQuestion", "cardReward"] };
const TRACKS = /** @type {const} */ (["health", "morale"]);
const BANDS = ["", "1", "2", "3"];
const ART = /** @type {const} */ (["logo", "paper", "backdrop", "spirit"]);
/** The shapes in the order the window shows them, in two columns; the fonts end the second. */
const SHAPES = [{ frames: ["tint", "titles", "frame", "edge", "window", "bend", "handle", "journals"], boxes: ["box", "cut", "banner"] }, { sizes: ["corner", "line", "pip", "gap", "inside"] }];

/**
 * The tab a value is changed on.
 * @returns {string}
 */
function tabOf(/** @type {string} */ key) {
  if (["title", "pictures"].includes(key) || key.startsWith("art-")) return "pictures";
  if (Object.values(BOARD).flat().includes(key.replace(/^icon-/u, ""))) return "board";
  if (MARKS.page.includes(key.replace(/^icon-/u, "")) || Object.values(PAGE).some((group) => key in group)) return "paper";
  return key in START ? "shapes" : "colours";
}

/** What a style dragged inside the window is, by its key. */
const DRAG = "sots-extras-style";

/** What a style is called: a shipped one by the module, another by its table. */
const nameOf = (/** @type {string} */ id) => (id in SHIPPED ? t(`Shipped.${id || "own"}`) : String(styleDoc(id)?.name ?? ""));

/** A name no other style has: with a number where one has it. */
function freeName(/** @type {string} */ name, id = "") {
  const taken = new Set([...Object.keys(SHIPPED).map(nameOf), ...ownStyles().filter((doc) => doc.id !== id).map((doc) => String(doc.name))]);
  let free = name;
  for (let n = 2; taken.has(free); n += 1) free = t("Again", { name, n });
  return free;
}

/** Draws the whole preview smaller when wide spacing or a tall wordmark would cut off its end. */
function fitPreview(/** @type {Element} */ room) {
  const fit = /** @type {HTMLElement|null} */ (room.querySelector(".sots-style-fit"));
  if (!fit) return;
  fit.style.zoom = "1";
  const { paddingTop, paddingBottom } = getComputedStyle(room);
  fit.style.zoom = String(Math.min(1, (room.clientHeight - parseFloat(paddingTop) - parseFloat(paddingBottom)) / fit.offsetHeight));
}

/** The window, for the GM. */
export class StyleApp extends AsksToClose(RedrawsParts(HandlebarsApplicationMixin(ApplicationV2))) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    id: "sots-extras-style",
    classes: ["sots-extras", "sots-frame", "sots-loose", "sots-style"],
    window: { title: "SOTS-EXTRAS.Style.Title" },
    position: opensAt("broad", "tall"),
    actions: {
      restore: StyleApp.#onRestore,
      socket: StyleApp.#onSocket,
      shape: StyleApp.#onShape,
      icon: StyleApp.#onIcon,
      art: StyleApp.#onArt,
      artOff: StyleApp.#onArtOff,
      save: StyleApp.#onSave,
    },
  });

  static PARTS = partsOf("style", ["tabs", "pane", "socket", "foot"], { pane: [""] });

  static TABS = { primary: { initial: "colours", tabs: ["colours", "board", "paper", "pictures", "shapes"].map((id) => ({ id, label: `SOTS-EXTRAS.Style.Tab.${id}` })) } };

  /** The style in the window's socket: a shipped one's key or a table's id; for everyone once saved. */
  #style = usedStyle();
  #draft = draftOf(this.#style);
  /** The same as the world had it when last looked at, to tell what is changed here from what changed there. */
  #was = { ...this.#draft };
  #start = startOf(this.#style);
  /** Its name, as typed. */
  #name = nameOf(this.#style);
  /** Foundry gives the window its height only after it is drawn. */
  #sized = new ResizeObserver((entries) => {
    for (const { target } of entries) if (target.isConnected) fitPreview(target);
  });

  /** The ability groups as the table orders them, by their keys in the draft. */
  #groups() {
    return abilityGroups().map((g) => ({ key: groupKey(g), name: g.name, abilities: g.abilities }));
  }

  /** The name of a colour. */
  #nameOf(/** @type {string} */ key) {
    const band = /^(?<track>health|morale)(?<n>\d)$/u.exec(key)?.groups;
    if (band) return `${t(`Row.${band.track}`)}: ${t(`Band.${band.n}`)}`;
    return this.#groups().find((g) => g.key === key)?.name ?? t(`Row.${key}`);
  }

  /** The keys of everything that has a colour and an icon. */
  #marks() {
    return [...TRACKS, ...this.#groups().map((g) => g.key), ...Object.values(MARKS).flat(), ...BOARD.adventure];
  }

  /** The name of the meaning that has an icon already, or empty. */
  #twin(/** @type {string} */ key, /** @type {string} */ icon) {
    const other = twinOf(key, icon, Object.fromEntries(this.#marks().map((k) => [k, String(this.#draft[`icon-${k}`] ?? "")])));
    return other ? this.#nameOf(other) : "";
  }

  /** What is wrong with a changed icon. */
  #iconSays(/** @type {string} */ key, inside = false) {
    const icon = String(this.#draft[`icon-${key}`] ?? "");
    const name = icon === this.#start[`icon-${key}`] ? "" : this.#twin(key, icon);
    return name ? t(inside ? "Inside.Same" : "Same", { name }) : "";
  }

  /** What is wrong with a changed frame of a card: another kind has the same. */
  #frameSays(/** @type {string} */ key, inside = false) {
    const other = this.#draft[key] === this.#start[key] ? undefined : BOARD.cards.find((k) => k !== key && this.#draft[k] === this.#draft[key]);
    return other ? t(inside ? "Inside.Framed" : "Framed", { name: this.#nameOf(other) }) : "";
  }

  /** What is wrong with the draft's colours, by key. */
  #warnings() {
    const keys = this.#marks();
    const colors = (/** @type {Draft} */ from) => Object.fromEntries(keys.filter((key) => isColor(from[key])).map((key) => [key, String(from[key])]));
    return styleWarnings(colors(this.#draft), colors(this.#start), wholeStyle(this.#draft));
  }

  #says(/** @type {Warning|undefined} */ warning, inside = false) {
    if (!warning) return "";
    const at = inside ? "Inside." : "";
    return "near" in warning ? t(`${at}Near`, { name: this.#nameOf(warning.near) }) : t(`${at}Read`);
  }

  /** Whether a value, or its icon, is not as it starts; one with no start never is. */
  #isChanged(/** @type {string} */ key) {
    return [key, `icon-${key}`].some((k) => k in this.#start && this.#draft[k] !== this.#start[k]);
  }

  /** How many changes wait for the Save button. */
  get unsaved() {
    return changedKeys(this.#draft, this.#was).length + Number(this.#name !== nameOf(this.#style)) + Number(this.#style !== usedStyle() || isGone());
  }

  /** What the foot says of the unsaved changes, and the first of the warnings. */
  #foot() {
    const n = this.unsaved;
    const said = [...Object.entries(this.#warnings()).map(([key, warning]) => [key, this.#says(warning, true)]), ...this.#marks().map((key) => [key, this.#iconSays(key, true)]), ...BOARD.cards.map((key) => [key, this.#frameSays(key, true)])];
    const warned = said.filter(([, warning]) => warning).map(([key = "", warning = ""]) => t("Warned", { name: this.#nameOf(key), warning }));
    const [first = "", ...more] = warned;
    const says = n === 1 ? t("One") : t("Many", { n });
    const warns = more.length > 0 ? t("More", { first, n: more.length }) : t("Only", { first });
    // a shipped style stays as it is: what is changed in it makes one of the GM's own
    const shipped = this.#style in SHIPPED;
    const lines = [];
    if (restyles(this.#draft, this.#was)) lines.push(says, shipped ? t("Makes", { name: freeName(t("Made", { name: this.#name })) }) : t("Changes", { name: nameOf(this.#style) }));
    else if (this.#style !== usedStyle() || isGone()) lines.push(t("Not", { name: this.#name }));
    else lines.push(n > 0 ? says : t("None"));
    return { dirty: n > 0, says: lines.join(" "), warns: n > 0 && first ? warns : "" };
  }

  /** The socket: the style in it, and the others that can go there. */
  #socket() {
    const others = [...Object.keys(SHIPPED), ...ownStyles().map((doc) => doc.id)].filter((id) => id !== this.#style);
    const gone = isGone() && this.#style === "";
    return { own: !(this.#style in SHIPPED), name: this.#name, gone, others: others.map((id) => ({ id, name: nameOf(id) })) };
  }

  /** Puts a style in the socket, its look in the preview; the pictures picked stay, as they are the world's. */
  async wear(/** @type {string} */ id) {
    if (id === this.#style && this.rendered) return;
    if (restyles(this.#draft, this.#was) && !(await mayLeave())) return;
    const pictures = Object.fromEntries(Object.entries(this.#draft).filter(([key]) => key.startsWith("art-")));
    this.#take(id);
    Object.assign(this.#draft, pictures);
    const [had, onSocket] = [this.#left, this.rendered && Boolean(this.element.ownerDocument.activeElement?.closest(".sots-style-others"))];
    await this.render({ force: true });
    // the style that was pressed went up: the keyboard stays among the others
    if (onSocket) /** @type {HTMLElement|null} */ (this.element.querySelector(`[data-style="${CSS.escape(had)}"]`))?.focus();
  }

  /** The style that was in the socket before this one. */
  #left = "";

  #take(/** @type {string} */ id) {
    this.#left = this.#style;
    this.#style = id;
    this.#draft = draftOf(id);
    this.#was = { ...this.#draft };
    this.#start = startOf(id);
    this.#name = nameOf(id);
    this.#called = this.#name;
    this.#base = baseOf(id);
  }

  /** Something was dropped in the socket. */
  async #onDrop(/** @type {DragEvent} */ event) {
    const data = /** @type {any} */ (foundry.applications.ux.TextEditor.implementation.getDragEventData(event));
    if (data?.type === DRAG) {
      await this.wear(String(data.id));
      return;
    }
    const doc = data?.type === "RollTable" ? await foundry.utils.fromUuid(String(data.uuid)) : null;
    if (doc && isStyle(doc) && !(/** @type {any} */ (doc).pack)) await this.wear(String(doc.id));
    else ui.notifications?.warn(t("NoStyle"), { console: false });
  }

  /**
   * A style changed on some seat: what is not changed in this window follows.
   * The changes made here stay, also where the style was deleted: they are
   * then changes to the shipped one it began as.
   */
  #follow = () => {
    if (!(this.#style in SHIPPED) && !styleDoc(this.#style)) {
      if (restyles(this.#draft, this.#was)) {
        this.#style = this.#base;
        this.#was = draftOf(this.#style);
        this.#name = nameOf(this.#style);
      } else this.#take(usedStyle());
    } else {
      const now = draftOf(this.#style);
      for (const [key, value] of Object.entries(now)) if (this.#draft[key] === this.#was[key]) this.#draft[key] = value;
      if (this.#name === this.#called) this.#name = nameOf(this.#style);
      this.#was = now;
    }
    this.#called = nameOf(this.#style);
    this.#start = startOf(this.#style);
    void this.render();
  };

  /** The shipped style it began as, known also once the table is gone. */
  #base = baseOf(this.#style);
  /** What the world calls it. */
  #called = this.#name;

  #tabs() {
    const unsaved = new Set(changedKeys(this.#draft, this.#was).map(tabOf));
    return Object.values(this._prepareTabs("primary")).map((tab) => ({ ...tab, dirty: unsaved.has(tab.id) }));
  }

  /** @override */
  async _prepareContext(/** @type {any} */ options) {
    const context = await super._prepareContext(options);
    const draft = this.#draft;
    const warnings = /** @type {Record<string, Warning>} */ (this.#warnings());
    const base = (/** @type {string} */ key, name = this.#nameOf(key)) => ({ key, name, value: draft[key], changed: this.#isChanged(key) });
    const row = (/** @type {string} */ key, /** @type {boolean} */ icons) => ({ ...base(key), warning: [this.#says(warnings[key]), icons ? this.#iconSays(key) : ""].filter(Boolean).join(". "), icons, alone: icons && !draft[key], icon: iconHtml(draft[`icon-${key}`], draft[key] || draft[wornBy(key)], wholeStyle(draft)) });
    const shape = (/** @type {string} */ key) => {
      if (key in PICKS) return { ...base(key), options: PICKS[/** @type {keyof typeof PICKS} */ (key)].map((id) => ({ id, label: t(`Shape.${id}`), on: id === draft[key] })) };
      return { ...base(key), ...SIZES[/** @type {keyof typeof SIZES} */ (key)] };
    };
    const group = (/** @type {string} */ id, /** @type {string[]} */ keys, icons = true) => ({ title: t(`Group.${id}`), rows: keys.map((key) => row(key, icons)) });
    const fonts = words("Fonts");
    return Object.assign(context, {
      tabs: this.#tabs(),
      foot: this.#foot(),
      socket: this.#socket(),
      bands: BANDS.map((_, n) => t(`Band.${n}`)),
      tracks: TRACKS.map((key) => ({ ...row(key, true), shades: BANDS.map((band) => row(`${key}${band}`, false)) })),
      marks: [
        [group("abilities", this.#groups().map((g) => g.key)), group("who", MARKS.who)],
        [group("points", MARKS.points)],
      ],
      board: { marks: group("adventure", BOARD.adventure), frames: { title: t("Group.cards"), rows: BOARD.cards.map((key) => ({ ...shape(key), warning: this.#frameSays(key) })) } },
      pages: [["page", "words"], ["pages", "screen", "windows"]].map((side) => side.map((id) => (id === "page" ? group(id, MARKS.page) : group(id, Object.keys(PAGE[id] ?? {}), false)))),
      title: row("title", false),
      under: shape("pictures"),
      art: ART.map((id) => ({ id, name: t(`Art.${id}`), hint: t(`Art.${id}Hint`), path: draft[`art-${id}`] })),
      shapes: SHAPES.map((side, i) => ({ groups: Object.entries(side).map(([id, keys]) => ({ title: t(`Group.${id}`), note: id === "frames" ? t("FramesNote") : "", rows: keys.map((key) => shape(key)) })), fonts: i === SHAPES.length - 1 })),
      fonts: FONT_KINDS.map((kind) => ({
        ...base(`font-${kind}`, fonts(`Kind.${kind}`)),
        options: [...(kind === "all" ? [] : [{ id: "", label: fonts("Same") }]), ...FACE_IDS.map((id) => ({ id, label: fonts(`Face.${id}`) }))].map((o) => ({ ...o, on: o.id === draft[`font-${kind}`] })),
      })),
    });
  }

  /** @override */
  async _onFirstRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onFirstRender(context, options);
    Hooks.on(/** @type {any} */ (STYLE_HOOK), this.#follow);
    const inSocket = (/** @type {Event} */ event) => Boolean(/** @type {Element} */ (event.target).closest(".sots-style-socket"));
    this.element.addEventListener("dragstart", (event) => {
      const id = /** @type {HTMLElement|null} */ (/** @type {Element} */ (event.target).closest("[data-style]"))?.dataset.style;
      if (id !== undefined) event.dataTransfer?.setData("text/plain", JSON.stringify({ type: DRAG, id }));
    });
    this.element.addEventListener("dragover", (event) => {
      if (inSocket(event)) event.preventDefault();
    });
    this.element.addEventListener("drop", (event) => {
      if (!inSocket(event)) return;
      event.preventDefault();
      void this.#onDrop(event);
    });
    this.element.addEventListener("input", (event) => {
      const at = /** @type {HTMLInputElement} */ (event.target);
      if (at.name === "styleName") {
        this.#name = at.value.trim() || nameOf(this.#style);
        this.#showFoot();
      }
      this.#onInput(/** @type {HTMLInputElement} */ (event.target));
    });
    // a pick or a finished colour draws the rows again, with their warnings
    this.element.addEventListener("change", (event) => {
      if (/** @type {HTMLElement} */ (event.target).dataset.key) void this.render();
    });
  }

  /** @override */
  async _onRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onRender(context, options);
    // what was said in place may stand in a part left alone
    this.#showFoot();
    this.#showPreview();
    this.#sized.disconnect();
    const room = this.element.querySelector(".sots-style-preview");
    if (room) this.#sized.observe(room);
  }

  /** @override */
  _onClose(/** @type {any} */ options) {
    void super._onClose(options);
    Hooks.off(/** @type {any} */ (STYLE_HOOK), this.#follow);
  }

  #showPreview() {
    const vars = Object.entries(previewVars(this.#draft, seedOf("palette").map((r) => String(r.key))));
    for (const el of /** @type {NodeListOf<HTMLElement>} */ (this.element.querySelectorAll(".sots-style-preview, .sots-style-pictures"))) for (const [name, value] of vars) el.style.setProperty(name, value);
    const fit = this.element.querySelector(".sots-style-fit");
    if (!fit?.parentElement) return;
    fit.innerHTML = this.tabGroups.primary === "board" ? previewBoard(this.#draft) : previewHtml(this.#draft, { groups: this.#groups(), health: t("Row.health"), morale: t("Row.morale") });
    fitPreview(fit.parentElement);
  }

  /** Follows a colour, a slider or a list while it is being changed, without drawing its field again. */
  #onInput(/** @type {HTMLInputElement} */ field) {
    const { key } = field.dataset;
    if (!key) return;
    const size = Object.entries(SIZES).find(([id]) => id === key)?.[1];
    let value = /** @type {string|number} */ (field.value);
    if (size) {
      if (field.value === "") return;
      value = Math.min(size.max, Math.max(size.min, Number(field.value)));
    } else if (field.matches("input")) {
      if (!isColor(field.value)) return;
      value = field.value.toLowerCase();
    }
    this.#draft[key] = value;
    for (const twin of /** @type {NodeListOf<HTMLInputElement>} */ (this.element.querySelectorAll(`[data-key="${CSS.escape(key)}"]`))) if (twin !== field) twin.value = String(value);
    const row = /** @type {HTMLElement|null} */ (field.closest("[data-row]"));
    row?.classList.toggle("is-changed", this.#isChanged(key));
    if (isColor(value)) row?.style.setProperty("--sots-extras-dot", String(value));
    this.#showPreview();
    this.#showFoot();
  }

  /** Brings the foot and the tabs' dots up to date in place. */
  #showFoot() {
    const foot = this.#foot();
    const set = (/** @type {string} */ at, /** @type {(el: any) => void} */ change) => {
      const el = this.element.querySelector(at);
      if (el) change(el);
    };
    set(".sots-style-count", (el) => (el.textContent = foot.says));
    set(".sots-style-warns", (el) => (el.textContent = foot.warns));
    set("[data-action=save]", (el) => (el.disabled = !foot.dirty));
    for (const { id, dirty } of this.#tabs()) set(`[data-tab="${id}"]`, (el) => el.classList.toggle("is-dirty", dirty));
  }

  /** Puts a value in the draft and draws the window again. */
  #put(/** @type {string} */ key, /** @type {string} */ value) {
    this.#draft[key] = value;
    void this.render();
  }

  /**
   * Only the open page is in the window.
   * @override
   */
  changeTab(/** @type {any} */ tab, /** @type {any} */ group, /** @type {any} */ options) {
    super.changeTab(tab, group, options);
    if (this.rendered) void this.render();
  }

  /**
   * @this {StyleApp}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static #onRestore(_event, target) {
    const key = String(target.dataset.restore);
    for (const k of [key, `icon-${key}`]) if (k in this.#start) this.#draft[k] = this.#start[k] ?? "";
    void this.render();
  }

  /**
   * @this {StyleApp}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static #onSocket(_event, target) {
    void this.wear(String(target.dataset.style));
  }

  /**
   * @this {StyleApp}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static #onShape(_event, target) {
    this.#put(String(target.dataset.shape), String(target.dataset.value));
  }

  /**
   * @this {StyleApp}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static #onIcon(_event, target) {
    const key = String(target.dataset.icon);
    void pickIcon({
      key,
      name: this.#nameOf(key),
      color: String(this.#draft[key]),
      style: wholeStyle(this.#draft),
      current: String(this.#draft[`icon-${key}`] ?? ""),
      twin: (icon) => this.#twin(key, icon),
      use: (icon) => {
        this.#put(`icon-${key}`, icon);
      },
    });
  }

  /**
   * @this {StyleApp}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static #onArt(_event, target) {
    const where = /** @type {typeof ART[number]} */ (target.dataset.art);
    void pickWorldArt(where, String(this.#draft[`art-${where}`]), async (path) => {
      this.#draft[`art-${where}`] = path;
      await this.render();
    });
  }

  /**
   * @this {StyleApp}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static #onArtOff(_event, target) {
    this.#put(`art-${String(target.dataset.art)}`, "");
  }

  /** @this {StyleApp} */
  static async #onSave() {
    const name = this.#style in SHIPPED ? this.#name : freeName(this.#name, this.#style);
    const id = await saveDraft(this.#draft, this.#style, freeName(t("Made", { name })));
    const doc = styleDoc(id);
    if (doc && id === this.#style && doc.name !== name) await doc.update({ name });
    if (id !== usedStyle() || isGone()) await useStyle(id);
    this.#take(id);
    await this.render();
  }
}

/** Puts the window in the module's settings, for the GM. */
export function registerStyleWindow() {
  Hooks.once("init", () => {
    game.settings?.registerMenu(MODULE_ID, "style", {
      name: "SOTS-EXTRAS.Style.Title",
      label: "SOTS-EXTRAS.Style.Open",
      hint: "SOTS-EXTRAS.Style.Hint",
      icon: "fa-solid fa-palette",
      type: /** @type {any} */ (StyleApp),
      restricted: true,
    });
  });
}
