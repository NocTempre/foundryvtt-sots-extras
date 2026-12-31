/**
 * The designer: the sheet of an origin item, a Profession or an Ancestry. It
 * lays out the rules for making one and how this one stands by them, what it
 * brings, and the pieces of every other one in this world, to borrow. What is
 * done here is kept in the window until it is saved. One that came by import
 * is saved as a copy, so the example stays as the article has it.
 */
import { WithItemPen } from "../pen.mjs";
import { ABILITIES, ability } from "./abilities.mjs";
import { groupColor, groupOf } from "./ability-groups.mjs";
import { ClosesWithWindow, isWindowGone } from "./detached.mjs";
import { addLink, dropLink } from "./homes.mjs";
import { linkName, ORIGIN, ORIGIN_KINDS, PIECES } from "./origin.mjs";
import { checksOf, draftOf, fits, holds, offersOf, startedFrom, systemOf, toggled } from "./origin-math.mjs";
import { MODULE_ID } from "./pack.mjs";
import { RedrawsParts } from "./parts.mjs";
import { CIRCLES } from "./layout.mjs";
import { KeepsTyping } from "./writes.mjs";
import { int, whole } from "../numbers.mjs";
import { FROM, journalOf } from "../rules/option-on.mjs";
import { itemsFor, readItems } from "../rules/option-items.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { paletteColor } from "../rules/table-store.mjs";
import { esc, listOf, words } from "../text.mjs";
import { opensAt } from "../window-size.mjs";

/** @typedef {import("./origin-math.mjs").Draft} Draft */
/** @typedef {import("./origin-math.mjs").Offer} Offer */
/** @typedef {import("./origin-math.mjs").OriginKind} OriginKind */
/** @typedef {{uuid: string, name: string, system: any}} Example */

const { HandlebarsApplicationMixin, DialogV2 } = foundry.applications.api;
const t = words("Design");
const ROW_DRAG = "SotsExtrasPiece";
const ABILITY_ITEM = `${MODULE_ID}.ability`;
/** The switch that puts each kind into play, whose article tells the rules for it. */
const RULE = /** @type {const} */ ({ ancestry: "ancestries", profession: "ownProfessions" });
const MARKS = { ok: "fa-check", bad: "fa-triangle-exclamation", ask: "fa-circle-question", open: "fa-minus" };
/** What a filter shows when it is not set. */
const ALL = "";

const isPrinted = (/** @type {string} */ link) => Boolean(ability(link));
const itemClass = () => /** @type {any} */ (foundry.utils.getDocumentClass("Item"));
const mayMake = () => Boolean(itemClass().canUserCreate(game.user));

/** The group an ability a link names stands in. */
function groupAt(/** @type {string} */ link) {
  const printed = ability(link);
  if (printed) return printed.group;
  const doc = link ? /** @type {any} */ (foundry.utils.fromUuidSync(link)) : null;
  return doc?.system ? groupOf(doc) : "";
}

/**
 * The world's items of a kind of origin, those in its compendiums with them.
 * @param {OriginKind} kind
 * @returns {Promise<Example[]>}
 */
async function examplesOf(kind) {
  const packs = /** @type {any[]} */ (game.packs?.contents ?? []).filter((p) => p.documentName === "Item" && p.visible);
  const found = await Promise.all(packs.map(async (p) => {
    const index = await p.getIndex({ fields: ["system.kind"] });
    if (!index.some((/** @type {any} */ e) => e.type === ORIGIN && e.system?.kind === kind)) return [];
    return p.getDocuments({ type: ORIGIN });
  }));
  const own = /** @type {any[]} */ (game.items?.contents ?? []).filter((i) => i.visible);
  return [...found.flat(), ...own].filter((i) => i.type === ORIGIN && i.system.kind === kind).map((i) => ({ uuid: String(i.uuid), name: String(i.name), system: i.system })).toSorted((a, b) => a.name.localeCompare(b.name, game.i18n?.lang));
}

/**
 * A piece with a field of its row filled in.
 * @param {Draft["pieces"][number]} piece
 * @param {string} field
 * @param {string} value
 */
function typedIn(piece, field, value) {
  if (field === "cost") return { ...piece, cost: value.trim() ? whole(value) : null };
  if (field === "text") return { ...piece, text: value };
  const [gone = "", taken = ""] = piece.abilities;
  return { ...piece, abilities: field === "gone" ? [value, taken] : [gone, value] };
}

/** What an offer says of itself: its words, or the names of what it links to. */
function saysOf(/** @type {Offer} */ { is, text, abilities }) {
  if (is === "swap") return t("Swap", { gone: linkName(abilities[0]), taken: linkName(abilities[1]) });
  return text || t(`Offer.${is}`, { names: listOf(abilities.map(linkName)) });
}

/** The designer's window. */
export class OriginSheet extends ClosesWithWindow(WithItemPen(KeepsTyping(RedrawsParts(HandlebarsApplicationMixin(foundry.applications.sheets.ItemSheetV2))))) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    classes: ["sots-extras", "sots-frame", "sots-design"],
    position: opensAt("broad", "tall"),
    window: { resizable: true, icon: "fa-solid fa-compass-drafting" },
    form: { handler: OriginSheet.#onSave, submitOnChange: false, closeOnSubmit: false },
    actions: {
      addPiece: OriginSheet.#onAddPiece,
      removePiece: OriginSheet.#onRemovePiece,
      removeLink: OriginSheet.#onRemoveLink,
      openLink: OriginSheet.#onOpenLink,
      offer: OriginSheet.#onOffer,
      readRules: OriginSheet.#onReadRules,
      saveCopy: OriginSheet.#onSaveCopy,
    },
  });

  /** Its columns stand side by side. */
  static FRAMED = false;

  static PARTS = /** @type {any} */ ({
    rules: { template: `modules/${MODULE_ID}/templates/design-rules.hbs`, scrollable: [""] },
    made: { template: `modules/${MODULE_ID}/templates/design-made.hbs`, scrollable: [""] },
    shelf: { template: `modules/${MODULE_ID}/templates/design-shelf.hbs`, scrollable: [".sots-design-offers"] },
    foot: { template: `modules/${MODULE_ID}/templates/design-foot.hbs` },
  });

  /** @type {Draft|null} what is made so far; none until the window is drawn, and again once it is saved */
  #draft = null;

  /** @type {Draft["own"]} the ability of its own, kept while it is turned into a Profession, in case it is turned back */
  #ownWas = null;

  /** Whether something in it is not saved. */
  #changed = false;

  /** Whether players may pick it once it is saved. */
  #open = false;

  /** @type {Example[]} the others of its kind */
  #examples = [];

  /** @type {Offer[]} what they lend, in the order the shelf shows */
  #offers = [];

  /** What of the shelf is shown. */
  #show = { is: ALL, from: ALL, find: "" };

  /** @override */
  get title() {
    return t(`Title.${(this.#draft ?? /** @type {any} */ (this.document).system).kind}`);
  }

  /** What its title bar shows (scripts/bar.mjs). */
  get bar() {
    const { name, kind } = this.#now;
    return { name, typed: this.editing, who: this.editing ? "" : t(`Kind.${kind}`) };
  }

  /** @override */
  _configureRenderOptions(/** @type {any} */ options) {
    super._configureRenderOptions(options);
    // the window is called after its kind, which may change while it is open
    options.window = Object.assign(options.window ?? {}, { title: this.title });
  }

  /** Whether it stands in a compendium, where it is an example to copy. */
  get #lent() {
    return Boolean(/** @type {any} */ (this.document).pack);
  }

  /** One in a compendium can be worked on by whoever may make an item of their own of it. */
  get isEditable() {
    return this.#lent ? mayMake() : super.isEditable;
  }

  /** The draft, read from the item where there is none. */
  get #now() {
    const doc = /** @type {any} */ (this.document);
    if (!this.#draft) {
      this.#draft = draftOf(doc.name, doc.system.toObject(), isPrinted, linkName);
      this.#open = doc.ownership?.default >= CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER;
    }
    return this.#draft;
  }

  /**
   * Puts a changed draft in the window.
   * @param {Partial<Draft>} change
   * @param {string[]} [parts]
   */
  async #set(change, parts = ["rules", "made", "shelf"]) {
    this.#draft = { ...this.#now, ...change };
    this.#changed = true;
    await this.render({ parts });
  }

  /** @override */
  async _prepareContext(/** @type {any} */ options) {
    // changed elsewhere, it is read again, but never over what is not saved yet
    if (!this.#changed) this.#draft = null;
    const draft = this.#now;
    if (options.parts?.includes("foot") ?? true) {
      await readItems();
      this.#examples = (await examplesOf(draft.kind)).filter((x) => x.uuid !== this.document.uuid);
    }
    const doc = /** @type {any} */ (this.document);
    const profession = draft.kind === "profession";
    return Object.assign(await super._prepareContext(options), {
      draft,
      profession,
      editable: this.editing,
      // what was changed can be saved with the pen off again
      saves: this.editing || this.#changed,
      lent: this.#lent,
      copies: mayMake() && !doc.parent,
      shares: doc.isOwner && !doc.parent && !this.#lent,
      open: this.#open,
      color: profession ? paletteColor("ink") : paletteColor("ancestry"),
      ...this.#rulesContext(draft),
      ...this.#madeContext(draft),
      ...this.#shelfContext(draft),
    });
  }

  /** The rules, and how the draft stands by them. */
  #rulesContext(/** @type {Draft} */ draft) {
    const { originAbilities: abilities, originLeast: least, originBest: best } = /** @type {any} */ (rulesValues());
    const from = FROM.find((f) => f.options.includes(RULE[draft.kind]));
    return {
      checks: checksOf(draft, { abilities, least, best }, groupAt).map((c) => ({ ...c, icon: MARKS[c.state], name: t(`Check.${c.key}`), says: t(`Says.${c.key}${c.state === "open" ? "Open" : ""}`, { own: this.#ownName(draft), n: c.n ?? 0, groups: c.groups ?? 0, want: abilities ?? 0, printed: Math.max(0, whole(abilities) - 1), least: least ?? 0, best: best ?? 0 }), mark: t(`Mark.${c.state}`) })),
      article: from && journalOf(from) ? t("Read") : "",
    };
  }

  /** What an Ancestry's own ability is called: as typed, else after the Ancestry. */
  #ownName(/** @type {Draft} */ draft) {
    return draft.own?.name || t("OwnName", { name: draft.name });
  }

  /** What it brings. */
  #madeContext(/** @type {Draft} */ draft) {
    const printed = ABILITIES.filter((a) => a.kind === "investigative" && (draft.kind === "ancestry" || a.group !== "Social"));
    const profession = draft.kind === "profession";
    const house = profession ? itemsFor("divineMagic").map((i) => ({ key: i.uuid, name: i.name })) : [];
    const picksOf = (/** @type {string} */ now) => {
      const all = [...printed, ...house];
      if (now && !all.some((a) => a.key === now)) all.push({ key: now, name: linkName(now) });
      return all.filter((a) => a.key === now || !draft.grants.some((g) => g.link === a.key)).map((a) => ({ id: a.key, name: a.name, on: a.key === now }));
    };
    const linked = (/** @type {string[]} */ links) => links.map((link) => ({ link, name: linkName(link), opens: !isPrinted(link) }));
    const want = whole(/** @type {any} */ (rulesValues()).originAbilities) - (draft.own ? 1 : 0);
    const swapped = (/** @type {string} */ now, /** @type {string} */ field, /** @type {string} */ label) => ({ field, label: t(label), picks: [...ABILITIES.filter((a) => a.kind === "investigative" && a.key !== now), ...house, ...(now ? [{ key: now, name: linkName(now) }] : [])].map((a) => ({ id: a.key, name: a.name, on: a.key === now })) });
    const pieces = draft.pieces.map((p, at) => ({ ...p, at, spend: p.is === "spend", home: p.from ? linkName(p.from) : "", swaps: p.is === "swap" ? [swapped(p.abilities[0], "gone", "Given"), swapped(p.abilities[1], "taken", "Taken")] : [] }));
    const ref = draft.ref ? /** @type {any} */ (foundry.utils.fromUuidSync(draft.ref)) : null;
    const sections = PIECES.filter((is) => profession || is !== "gear").map((is) => ({ is, title: t(`Section.${is}`), pieces: pieces.filter((p) => p.is === is), list: { always: "attacks", ally: "factions" }[/** @type {string} */ (is)] ?? "" }));
    return {
      kinds: ORIGIN_KINDS.map((k) => ({ id: k, name: t(`Kind.${k}`), on: k === draft.kind })),
      starts: this.#examples.map((x) => ({ id: x.uuid, name: x.name })),
      own: draft.own && { ...draft.own, hint: t("OwnName", { name: draft.name }), group: "Sorcerer" },
      grants: draft.grants.map((g, at) => ({ ...g, at, group: groupAt(g.link), color: groupColor(groupAt(g.link)), picks: picksOf(g.link) })),
      more: this.editing && (want <= 0 || draft.grants.length < want) ? picksOf("") : null,
      suits: linked(draft.social),
      suitable: ABILITIES.filter((a) => a.group === "Social" && !draft.social.includes(a.key)),
      socialColor: groupColor("Social"),
      sections: sections.map((s) => ({ ...s, links: s.list ? linked(draft[/** @type {"attacks"|"factions"} */ (s.list)]) : [], hint: s.list ? t(`Drop.${s.list}`) : "" })),
      never: linked(draft.forbidden),
      others: ABILITIES.filter((a) => a.kind !== "track" && !draft.forbidden.includes(a.key) && !draft.grants.some((g) => g.link === a.key)),
      page: draft.ref ? String(ref?.name ?? t("Missing")) : "",
    };
  }

  /** The pieces the others lend. */
  #shelfContext(/** @type {Draft} */ draft) {
    const names = new Map(this.#examples.map((x) => [x.uuid, x.name]));
    const all = this.#examples.flatMap((x) => offersOf(x));
    const kinds = [...new Set(all.map((o) => o.is))];
    if (!names.has(this.#show.from)) this.#show.from = ALL;
    this.#offers = all.filter((o) => (!this.#show.is || o.is === this.#show.is) && (!this.#show.from || o.from === this.#show.from));
    return {
      lends: all.length > 0,
      find: this.#show.find,
      shows: [{ id: ALL, name: t("Every") }, ...kinds.map((is) => ({ id: is, name: t(`Section.${is}`) }))].map((o) => ({ ...o, on: o.id === this.#show.is })),
      homes: [{ id: ALL, name: t("From", { n: names.size }) }, ...this.#examples.map((x) => ({ id: x.uuid, name: x.name }))].map((o) => ({ ...o, on: o.id === this.#show.from })),
      offers: this.#offers.map((o, at) => ({ at, says: saysOf(o), kind: t(`Section.${o.is}`), from: o.from, home: names.get(o.from), has: holds(draft, o), fits: holds(draft, o) || fits(draft, o), hidden: !this.#finds(saysOf(o)) })),
    };
  }

  /** Whether an offer's words hold what is looked for. */
  #finds(/** @type {string} */ says) {
    return says.toLocaleLowerCase().includes(this.#show.find.trim().toLocaleLowerCase());
  }

  /** @override */
  async _onFirstRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onFirstRender(context, options);
    this.element.querySelector(":scope > .window-header")?.addEventListener("change", (/** @type {Event} */ event) => {
      void this.#onChange(/** @type {HTMLInputElement} */ (event.target));
    });
  }

  /** @override */
  async _onRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onRender(context, options);
    // the frame takes the colour of an Ancestry
    this.element.classList.toggle("is-ancestry", this.#now.kind === "ancestry");
  }

  /** @override */
  _attachPartListeners(/** @type {string} */ part, /** @type {HTMLElement} */ html, /** @type {any} */ options) {
    super._attachPartListeners(part, html, options);
    html.addEventListener("change", (event) => {
      void this.#onChange(/** @type {HTMLInputElement} */ (event.target));
    });
    if (part === "shelf") {
      html.querySelector("[name='show.find']")?.addEventListener("input", (event) => {
        this.#show.find = /** @type {HTMLInputElement} */ (event.target).value;
        for (const el of /** @type {NodeListOf<HTMLElement>} */ (html.querySelectorAll("[data-offer]"))) el.hidden = !this.#finds(el.dataset.says ?? "");
      });
    }
    if (part === "made" && this.editing) this.#listenDrops(html);
    if (part === "foot") {
      html.querySelector(".sots-design-drag")?.addEventListener("dragstart", (event) => {
        // one in a compendium cannot be saved where it stands, and would be given without what was changed
        if (this.#changed && this.#lent) {
          event.preventDefault();
          ui.notifications?.warn(t("DragCopy"), { console: false });
          return;
        }
        /** @type {DragEvent} */ (event).dataTransfer?.setData("text/plain", JSON.stringify(/** @type {any} */ (this.document).toDragData()));
        // the hero is given the item, so what is only in the window goes there first
        if (this.#changed) void this.#save();
      });
    }
  }

  /** A row moves by its handle, and what is dropped joins the list it belongs to. */
  #listenDrops(/** @type {HTMLElement} */ html) {
    const pieceAt = (/** @type {Event} */ event) => /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (event.target).closest("[data-piece]"))?.dataset.piece;
    html.addEventListener("dragstart", (event) => {
      event.dataTransfer?.setData("text/plain", JSON.stringify({ type: ROW_DRAG, at: int(pieceAt(event)), item: this.document.uuid }));
    });
    html.addEventListener("dragover", (event) => {
      event.preventDefault();
    });
    html.addEventListener("drop", (event) => {
      event.preventDefault();
      event.stopPropagation();
      const data = /** @type {any} */ (foundry.applications.ux.TextEditor.implementation.getDragEventData(event));
      if (data?.type !== ROW_DRAG) {
        void this.#drop(String(data?.uuid ?? ""), Boolean(/** @type {HTMLElement} */ (event.target).closest("[data-drop=forbidden]")));
        return;
      }
      const to = pieceAt(event);
      if (data.item !== this.document.uuid || to === undefined) return;
      const pieces = [...this.#now.pieces];
      const [moved] = pieces.splice(int(data.at), 1);
      // on a row of another kind it stays what it is, in its own section
      pieces.splice(int(to), 0, moved);
      void this.#set({ pieces }, ["made"]);
    });
  }

  /**
   * @param {string} uuid
   * @param {boolean} forbids whether it was dropped among what its heroes may not have
   */
  async #drop(uuid, forbids) {
    const doc = uuid ? /** @type {any} */ (await foundry.utils.fromUuid(uuid)) : null;
    if (!doc) return;
    const draft = this.#now;
    const key = String(doc.getFlag(MODULE_ID, "key") ?? "");
    const link = isPrinted(key) ? key : uuid;
    const rated = ["investigativeAbility", "generalAbility"].includes(doc.type);
    if (forbids && rated) await this.#set({ forbidden: addLink(draft.forbidden, link) });
    else if (doc.type === ABILITY_ITEM && doc.system.kind === "attack") await this.#set({ attacks: addLink(draft.attacks, uuid) });
    // an ability that is not printed is the one an Ancestry has of its own
    else if (doc.type === "investigativeAbility" && draft.own && link === uuid) await this.#set({ own: { ...draft.own, link, name: String(doc.name) } });
    else if (doc.type === "investigativeAbility" && !draft.grants.some((g) => g.link === link)) await this.#set({ grants: [...draft.grants, { link, stands: "" }] });
    else if (doc.documentName === "JournalEntry") await this.#set({ factions: addLink(draft.factions, uuid) });
    else if (doc.documentName === "JournalEntryPage") await this.#set({ ref: uuid });
    // what has no place here is refused, not stored: say so, as table feedback
    else ui.notifications?.warn(t("Refused", { name: String(doc.name) }), { console: false });
  }

  /** A field was typed in or picked. */
  async #onChange(/** @type {HTMLInputElement} */ el) {
    const [what, a, b] = el.name.split(".");
    const draft = this.#now;
    const value = el.value.trim();
    if (what === "show") {
      if (a !== "find") {
        Object.assign(this.#show, { [a]: el.value });
        await this.render({ parts: ["shelf"] });
      }
      return;
    }
    if (what === "open") {
      this.#open = el.checked;
      this.#changed = true;
      return;
    }
    if (what === "kind") await this.#turnInto(/** @type {OriginKind} */ (value));
    if (what === "start") await this.#startFrom(value);
    if (what === "own" && draft.own) await this.#set({ own: { ...draft.own, [a]: value } });
    if (what === "name" || what === "note") await this.#set({ [what]: value });
    if (what === "armor" || what === "lifestyle") await this.#set({ [what]: whole(value) });
    if ((what === "social" || what === "forbidden") && value) await this.#set({ [what]: addLink(draft[what], value) });
    if (what === "piece") await this.#set({ pieces: draft.pieces.map((p, i) => (i === int(a) ? typedIn(p, b, value) : p)) });
    if (what === "grant") await this.#set({ grants: this.#granted(a, b, value) });
  }

  /**
   * The abilities it opens, once a field of theirs says something else.
   * @param {string} at the row, or "new"
   * @param {string} field
   * @param {string} value
   */
  #granted(at, field, value) {
    const { grants } = this.#now;
    if (at === "new") return value ? [...grants, { link: value, stands: "" }] : grants;
    if (field === "stands") return grants.map((g, i) => (i === int(at) ? { ...g, stands: value } : g));
    // another ability stands for something else, and none takes the row off
    return grants.map((g, i) => (i === int(at) ? { link: value, stands: "" } : g)).filter((g) => g.link);
  }

  /** The other kind of origin: an Ancestry has an ability of its own, a Profession none. */
  async #turnInto(/** @type {OriginKind} */ kind) {
    this.#show = { is: ALL, from: ALL, find: "" };
    const { own } = this.#now;
    this.#ownWas = own ?? this.#ownWas;
    this.#draft = { ...this.#now, kind, own: kind === "ancestry" ? (this.#ownWas ?? { link: "", name: "", stands: "" }) : null };
    this.#changed = true;
    await this.render();
  }

  /** Everything of an example, under the name this one has. */
  async #startFrom(/** @type {string} */ uuid) {
    const example = this.#examples.find((x) => x.uuid === uuid);
    if (example) await this.#set(startedFrom(this.#now, draftOf(example.name, example.system.toObject(), isPrinted, linkName), uuid));
  }

  /** @this {OriginSheet} */
  static async #onAddPiece(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const is = /** @type {any} */ (target.dataset.is);
    const at = this.#now.pieces.length;
    await this.#set({ pieces: [...this.#now.pieces, { is, text: "", cost: null, abilities: [], from: "" }] });
    /** @type {HTMLElement|null} */ (this.element.querySelector(`[name="piece.${at}.text"]`))?.focus();
  }

  /** @this {OriginSheet} */
  static async #onRemovePiece(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const at = int(/** @type {HTMLElement} */ (target.closest("[data-piece]")).dataset.piece);
    await this.#set({ pieces: this.#now.pieces.filter((_, i) => i !== at) });
  }

  /** @this {OriginSheet} */
  static async #onRemoveLink(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const list = /** @type {"attacks"|"factions"|"social"|"forbidden"|"ref"} */ (target.dataset.list);
    await this.#set(list === "ref" ? { ref: "" } : { [list]: dropLink(this.#now[list], String(target.dataset.link)) });
  }

  /** @this {OriginSheet} */
  static async #onOpenLink(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const doc = /** @type {any} */ (await foundry.utils.fromUuid(String(target.dataset.link)));
    if (doc?.documentName === "JournalEntryPage") doc.parent.sheet.render(true, { pageId: doc.id });
    else doc?.sheet?.render(true);
  }

  /** @this {OriginSheet} */
  static async #onOffer(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    await this.#set(toggled(this.#now, this.#offers[int(target.dataset.at)]));
  }

  /** @this {OriginSheet} */
  static async #onReadRules() {
    const from = FROM.find((f) => f.options.includes(RULE[this.#now.kind]));
    await /** @type {any} */ (from && journalOf(from))?.sheet?.render({ force: true });
  }

  /**
   * The Save button, or Enter in a field.
   * @this {OriginSheet}
   */
  static async #onSave() {
    // a field left by the key that saves has not said yet that it changed
    const el = /** @type {HTMLElement|null} */ (this.element.querySelector(":focus"));
    if (el instanceof HTMLInputElement && el.name && el.type !== "checkbox") await this.#onChange(el);
    if (this.#lent) await this.#copy();
    else await this.#save();
  }

  /** @this {OriginSheet} */
  static async #onSaveCopy() {
    await this.#copy();
  }

  /** Writes what is made to the item. */
  async #save() {
    const draft = this.#now;
    await store(this.document, draft, this.#open);
    this.#changed = false;
    await this.render();
    ui.notifications?.info(t("Saved", { name: draft.name }), { console: false });
  }

  /** Makes an item of its own of what is made, and goes on with that one. */
  async #copy() {
    const draft = this.#now;
    const made = await itemClass().create({ name: this.#lent ? draft.name : t("Copy", { name: draft.name }), type: ORIGIN, img: /** @type {any} */ (this.document).img, system: { kind: draft.kind } });
    if (!made) return;
    await store(made, { ...draft, name: String(made.name) }, this.#lent || this.#open);
    this.#changed = false;
    await this.close();
    await made.sheet.render({ force: true });
  }

  /** The field typed in and not left yet: a browser window that closes doesn't say that it changed. */
  get #halfTyped() {
    const el = /** @type {HTMLInputElement|null} */ (this.element.ownerDocument.activeElement);
    const isTyped = el?.matches("input:not([type=checkbox], [name^='show.']), textarea") && this.element.contains(el) && el.name && el.value !== el.defaultValue;
    return isTyped ? el : null;
  }

  /**
   * What is not saved is asked about before the window goes.
   * @override
   */
  async close(/** @type {any} */ options = {}) {
    const gone = isWindowGone(this);
    const typed = gone ? this.#halfTyped : null;
    if ((this.#changed || typed) && this.rendered && foundry.utils.fromUuidSync(this.document.uuid)) {
      if (gone) {
        await super.close(options);
        if (typed) await this.#onChange(typed);
        const { pen } = this;
        await this.render({ force: true });
        // an opening turns the pen off, and this is the same work going on
        this.pen = pen;
        await this.render();
      }
      const answer = await DialogV2.wait(/** @type {any} */ ({
        classes: ["sots-extras", "sots-roll-dialog", "sots-board"],
        window: { title: this.title },
        content: `<p>${esc(t("Unsaved", { name: this.#now.name }))}</p>`,
        buttons: [{ action: "drop", label: t("DontSave") }, { action: "save", label: t(this.#lent ? "SaveCopy" : "Save"), default: true }],
        rejectClose: false,
      }));
      if (!answer) return this;
      this.#changed = false;
      if (answer === "save" && this.#lent) {
        await this.#copy();
        return this;
      }
      if (answer === "save") await store(this.document, this.#now, this.#open);
    }
    this.#draft = null;
    return super.close(options);
  }
}

/**
 * Writes a draft to an item. An Ancestry's own ability is an item too, made
 * the first time and kept in step after: what it does is on it, for the hero
 * sheets that show it.
 * @param {any} doc
 * @param {Draft} draft
 * @param {boolean} open whether players may pick it
 */
async function store(doc, draft, open) {
  const levels = CONST.DOCUMENT_OWNERSHIP_LEVELS;
  const shared = doc.parent ? {} : { "ownership.default": open ? Math.max(levels.OBSERVER, doc.ownership.default) : levels.NONE };
  const own = draft.own && { ...draft.own, link: await ownAbility(doc, draft, open) };
  await doc.update({ name: draft.name || doc.name, ...Object.fromEntries(Object.entries(systemOf({ ...draft, own })).map(([k, v]) => [`system.${k}`, v])), ...shared });
}

/**
 * The item of an Ancestry's own ability, made or brought up to date.
 * @param {any} doc the origin's item
 * @param {Draft} draft
 * @param {boolean} open
 * @returns {Promise<string>} its uuid
 */
async function ownAbility(doc, draft, open) {
  const own = /** @type {NonNullable<Draft["own"]>} */ (draft.own);
  const name = own.name || t("OwnName", { name: draft.name || doc.name });
  const now = own.link ? /** @type {any} */ (await foundry.utils.fromUuid(own.link)) : null;
  const notes = draft.pieces.filter((p) => p.text && ["always", "spend"].includes(p.is)).map((p) => `<p>${p.is === "spend" && p.cost !== null ? `<strong>${esc(t("Points", { n: p.cost }))}</strong> ` : ""}${esc(p.text)}</p>`).join("");
  const ownership = { default: open ? CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER : CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE };
  if (now && now.getFlag(MODULE_ID, "designed") === doc.uuid) {
    if (now.isOwner) await now.update({ name, "system.notes": notes, ownership });
    return own.link;
  }
  // the same ability of another Ancestry is shared until it is called something else
  if (now?.name === name) return own.link;
  if (!mayMake()) return own.link;
  const made = await itemClass().create({ name, type: "investigativeAbility", folder: doc.folder?.id ?? null, ownership, system: { categoryId: game.i18n?.localize("SOTS-EXTRAS.Sheet.Ancestry"), rating: 0, pool: 0, min: 0, max: CIRCLES.investigative, notes }, flags: { [MODULE_ID]: { designed: doc.uuid } } });
  return String(made.uuid);
}

/** Whether this player may make an origin of their own. */
export const mayDesign = mayMake;

/**
 * Opens the designer on a new one, which players may pick once it is saved.
 * @param {OriginKind} kind
 */
export async function designNew(kind) {
  const made = await itemClass().create({ name: t(`New.${kind}`), type: ORIGIN, ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.OBSERVER }, system: { kind } });
  await made?.sheet.render({ force: true });
}

/** Makes the designer the sheet of every origin item. */
export function registerDesigner() {
  Hooks.once("init", () => {
    foundry.applications.apps.DocumentSheetConfig.registerSheet(foundry.documents.Item, MODULE_ID, OriginSheet, { types: /** @type {any} */ ([ORIGIN]), makeDefault: true, label: "SOTS-EXTRAS.Origin.Sheet" });
  });
}
