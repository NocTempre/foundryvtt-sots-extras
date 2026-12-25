/**
 * The hero sheet: a Foundry sheet of the module's own for the GUMSHOE system's
 * `pc` actors, laid out like the blank character sheet (docs/IP.md: its names
 * ship, its art does not). It reads and writes the system's own data, so the
 * system's sheet still works on the same actor:
 *
 * - abilities are the system's ability items, found by our key flag;
 * - Health and Morale are General abilities linked to resources, so token bars
 *   follow; the track's mark is the pool, its ring the rating;
 * - Thresholds, Armor and Grit are the system's stats; Gear is the system's
 *   equipment items, one per entry;
 * - what only this sheet prints (True Name, Adjectives, Wealth, Lifestyle, the
 *   boxes) is a flag, and so are its repeating boxes (What is Best in Life?,
 *   Allegiances, Sorcerous Spheres): lists the player grows and shrinks, each
 *   starting empty (lists.mjs). An Allegiance or Sphere may be dropped in
 *   from a compendium, or typed by hand;
 * - a circle clicked sets the current value (the pool, the track's mark), a
 *   circle right-clicked refills the row to its most, and the most (the rating,
 *   the track's maximum) is typed, never clicked, since it rarely changes;
 *   every row of circles also takes both typed, as X / Y;
 * - the party's pools of tokens are a world list the GM names, adds and
 *   removes (pools.mjs).
 *
 * Phase 0: values are entered, rolled and tracked; no rule effect is
 * automated. Rolls go through the system's own test and spend.
 */
import { CIRCLES, clickValue, routed } from "./layout.mjs";
import { abilityKey, roleOf } from "./abilities.mjs";
import { affliction } from "./afflictions.mjs";
import { ghostOffered, playGhost } from "../rules/fate.mjs";
import { openGrants } from "../rules/grants.mjs";
import { setFree, trackChoice } from "../rules/sorcery-track.mjs";
import { swap } from "../rules/effects.mjs";
import { harmId } from "../rules/harm.mjs";
import { effectField, setEffect } from "../rules/in-effect.mjs";
import { givenBy } from "../rules/ranks.mjs";
import { rollsOf, usesOf, wear } from "../rules/worn.mjs";
import { resistAffliction, takeAntidote } from "../rules/ailments.mjs";
import { command } from "../rules/diseases.mjs";
import { sayFaction } from "./buy.mjs";
import { giveBack, recharge, sayUse, useUp } from "../rules/uses.mjs";
import { callName } from "../rules/names.mjs";
import { addLine, changePage, makeJournal, removeLine } from "./hero-journal.mjs";
import { add, isList, read, remove, update } from "./lists.mjs";
import { sortAfter } from "./groups.mjs";
import { addTokens, changePartyPools, partyPools } from "./pools.mjs";
import { RedrawsParts, showPages } from "./parts.mjs";
import { noteOwn } from "./threshold.mjs";
import { inTurn, KeepsTyping, saidOnly } from "./writes.mjs";
import { MODULE_ID, PACK } from "./pack.mjs";
import { damageModifierOf } from "./cards.mjs";
import { boardAsked } from "./board.mjs";
import { hideWeapon, pickPocket, rollDamage, rollTest, spendInvestigative, usePoints } from "./rolls.mjs";
import { healWith } from "../rules/healing.mjs";
import { onRules } from "../rules/table-store.mjs";
import { spendAdvance } from "./advance.mjs";
import { LIFE_ACTIONS, listenLife } from "./lifestyle.mjs";
import { reload } from "../rules/loading.mjs";
import { takeOrigin } from "./origin.mjs";
import { takeToken } from "../rules/refresh.mjs";
import { weaponOf } from "./ability-item.mjs";
import { giveTableBlanks, groupOf } from "./ability-groups.mjs";
import { onPortrait } from "./art-picker.mjs";
import { takeClue } from "../adventure/found.mjs";
import { closestTo } from "../find.mjs";
import { holdForm } from "./lock.mjs";
import { WithPen } from "../frame.mjs";
import { boardHead } from "./board-parts.mjs";
import { onLinkSame, openSame } from "./same-person.mjs";
import { change as noteChange, tell } from "../rules/undo.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";
import { postCard } from "../chat.mjs";
import { opensAt, scaled, sizeForFont, WIDTHS } from "../window-size.mjs";
import { dropItem, dropOn, ENTRY_DRAG } from "./hero-drops.mjs";
import { typed } from "./hero-typed.mjs";
import { editRole, pickRole } from "./hero-asks.mjs";
import { FOLDED, MINI, abilitiesByKey, foldedGroups, heroContext, minis, numbers, stealthOf, talentOf } from "./hero-view.mjs";

const t = words("Sheet");
const SHEET = "sheet";

/** Whether a circle was right-clicked: that refills the row to its most. */
const refill = (/** @type {Event} */ event) => event.type === "contextmenu";

/** The client setting that picks the hero sheet's layout: page tabs, or the full printed page. */
export const LAYOUT = "sheetLayout";

/** @returns {boolean} whether this user reads hero sheets as one full page */
function fullSheet() {
  try {
    return game.settings?.get(MODULE_ID, LAYOUT) === "full";
  } catch {
    return false;
  }
}

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

/** What is set while the character is edited, and only read at any other time: the hero's own form, not what play spends and marks. */
const FORM = [
  "input[name=name], .sots-origin, .sots-statbox input, [data-action=iconic], [data-action=pickTrack]",
  "[data-list=profession], [data-list=ability][data-field=rating], [data-list=ability][data-field=pool], [data-list=ability][data-field=min]",
  "[data-list=gear], [data-list=spheres], [data-list=languages], [data-list=best], [data-list=advances], [data-list=changes], [data-list=allegiances], [data-list=buckets]:not([data-field=value])",
  ...["trueName", "gender", "adjectives", "advanceEarned", "learned"].map((name) => `[name="flags.${MODULE_ID}.sheet.${name}"]`),
].join(", ");

/** What is set while the sheet itself is edited, beside the fields drawn for that alone. */
const SHEET_FORM = "[data-list=groupName]";

/** @typedef {"character"|"sheet"|""} Editing what an open hero sheet lets its user set: the hero, the sheet itself, or nothing while playing */

/** The lists whose rows are typed in place: their + and Enter give a new line to type on. */
const TYPED = "[data-action=addEntry], [data-action=addGear], [data-action=addCorruption]";

/** The sheet of a `pc` actor. */
export class HeroSheet extends WithPen(KeepsTyping(RedrawsParts(HandlebarsApplicationMixin(ActorSheetV2))), "editCharacter") {
  /**
   * Wraps an action so a sheet the user may only view does nothing.
   * @param {(this: HeroSheet, event: PointerEvent, target: HTMLElement) => Promise<void>} fn
   * @returns {(this: HeroSheet, event: PointerEvent, target: HTMLElement) => Promise<void>}
   */
  static guard(fn) {
    return async function guarded(event, target) {
      if (this.isEditable) await fn.call(this, event, target);
    };
  }

  /**
   * Wraps an action that sets what the hero is: it does nothing unless the character is being edited.
   * @param {(this: HeroSheet, event: PointerEvent, target: HTMLElement) => Promise<void>} fn
   */
  static shape(fn) {
    return HeroSheet.guard(async function shaped(event, target) {
      if (this.editing === "character") await fn.call(this, event, target);
    });
  }

  /**
   * Wraps an action that sets what the sheet holds: it does nothing unless the sheet is being edited.
   * @param {(this: HeroSheet, event: PointerEvent, target: HTMLElement) => Promise<void>} fn
   */
  static layout(fn) {
    return HeroSheet.guard(async function laid(event, target) {
      if (this.editing === "sheet") await fn.call(this, event, target);
    });
  }

  /**
   * One of the Lifestyle tab's buttons.
   * @param {keyof typeof LIFE_ACTIONS} name
   */
  static life(name) {
    return HeroSheet.guard(async function lived(_event, target) {
      await LIFE_ACTIONS[name](this, target);
    });
  }

  /** @type {Editing} this window's own: nobody else's sheet of the hero turns with it */
  #editing = "";

  /** What this window lets its user set. */
  get editing() {
    return this.isEditable ? this.#editing : "";
  }

  /**
   * Turns to one kind of editing, or back to playing.
   * @param {Editing} what
   */
  async edit(what) {
    this.#editing = what;
    // the small view has nothing to set
    if (what && minis()[String(this.document.id)]) await HeroSheet.#onToggleMini.call(this);
    await this.render();
  }

  /** A sheet opens for playing; a hero nobody has given a rank yet opens to be made. */
  /** @override */
  _configureRenderOptions(options) {
    super._configureRenderOptions(options);
    if (options.isFirstRender) this.#editing = /** @type {any} */ (this.document).items.some((/** @type {any} */ i) => Number(i.system.rating) > 0) ? "" : "character";
  }

  /** The list a new line was asked for, and how many it had: the line is typed on once it is drawn. */
  /** @type {{add: string, rows: number}|null} */
  #typeOn = null;

  /** @param {Element} button a list's + */
  static #rowsBy(button) {
    return [...(button.parentElement?.querySelectorAll(":scope > .sots-entry input[type=text], :scope > [data-entry] input[type=text]") ?? [])].filter((el) => el.closest("[data-entry], [data-gear]"));
  }

  /** @param {HTMLElement} button a list's + */
  #willType(button) {
    if (!button.matches(TYPED)) return;
    const list = button.dataset.list;
    this.#typeOn = { add: `[data-action=${button.dataset.action}]${list ? `[data-list="${list}"]` : ""}`, rows: HeroSheet.#rowsBy(button).length };
  }

  /** The new line takes the focus, so gear, Spheres and the rest are typed one after another. */
  #typeNew() {
    const button = this.#typeOn ? this.element.querySelector(this.#typeOn.add) : null;
    const rows = button ? HeroSheet.#rowsBy(button) : [];
    if (!this.#typeOn || rows.length <= this.#typeOn.rows) return;
    this.#typeOn = null;
    const input = /** @type {HTMLInputElement} */ (rows.at(-1));
    input.focus();
    input.select();
  }

  /** Holds still what this window is not editing; what play changes it by still shows. */
  #holdForm() {
    const { element, isEditable, editing } = this;
    holdForm({ element, isEditable, locked: editing !== "character" }, FORM);
    holdForm({ element, isEditable, locked: editing !== "sheet" }, SHEET_FORM);
    element.classList.toggle("is-locked", !editing);
    element.classList.toggle("is-playing", !editing);
    for (const what of ["character", "sheet"]) element.classList.toggle(`is-editing-${what}`, editing === what);
    for (const el of /** @type {NodeListOf<HTMLElement>} */ (element.querySelectorAll(".sots-handle"))) el.draggable = editing === (el.closest(".sots-row, .sots-grow-row") ? "sheet" : "character");
  }

  /**
   * The window opens at a size that grows with core's Font Size, as its rem contents do.
   * @override
   */
  async _preFirstRender(context, options) {
    await super._preFirstRender(context, options);
    // a sheet closed in the mini view keeps its full size for when it leaves it
    const size = sizeForFont(this, options, opensAt("wide", "full"), this.#big ?? this.position);
    if (size && this.#big) this.#big = size;
  }

  static DEFAULT_OPTIONS = {
    classes: ["sots-extras", "sots-hero"],
    position: opensAt("wide", "full"),
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      pip: HeroSheet.guard(HeroSheet.#onPip),
      track: HeroSheet.guard(HeroSheet.#onTrack),
      test: HeroSheet.guard(HeroSheet.#onTest),
      damage: HeroSheet.guard(HeroSheet.#onDamage),
      openWeapon: HeroSheet.#onOpenWeapon,
      addAbilities: HeroSheet.guard(HeroSheet.#onAddAbilities),
      addAbility: HeroSheet.layout(HeroSheet.#onAddAbility),
      removeAbility: HeroSheet.layout(HeroSheet.#onRemoveAbility),
      mark: HeroSheet.guard(HeroSheet.#onMark),
      pickTrack: HeroSheet.shape(HeroSheet.#onPickTrack),
      endFree: HeroSheet.guard(HeroSheet.#onEndFree),
      partyPool: HeroSheet.#onPartyPool,
      addPartyPool: HeroSheet.#onAddPartyPool,
      removePartyPool: HeroSheet.#onRemovePartyPool,
      allegiance: HeroSheet.guard(HeroSheet.#onAllegiance),
      owed: HeroSheet.guard(HeroSheet.#onOwed),
      addEntry: HeroSheet.shape(HeroSheet.#onAddEntry),
      removeEntry: HeroSheet.shape(HeroSheet.#onRemoveEntry),
      addCorruption: HeroSheet.shape(HeroSheet.#onAddCorruption),
      removeCorruption: HeroSheet.shape(HeroSheet.#onRemoveCorruption),
      addGear: HeroSheet.shape(HeroSheet.#onAddGear),
      removeGear: HeroSheet.shape(HeroSheet.#onRemoveGear),
      openLink: HeroSheet.#onOpenLink,
      portrait: HeroSheet.guard(onPortrait),
      endEffect: HeroSheet.guard(HeroSheet.#onEndEffect),
      clearLasting: HeroSheet.guard(HeroSheet.#onClearLasting),
      takeToken: HeroSheet.guard(HeroSheet.#onTakeToken),
      spendAdvance: HeroSheet.guard(HeroSheet.#onSpendAdvance),
      playGhost: HeroSheet.#onPlayGhost,
      openSame,
      linkSame: onLinkSame,
      grant: HeroSheet.#onGrant,
      fold: HeroSheet.#onFold,
      bucket: HeroSheet.guard(HeroSheet.#onBucket),
      refillBucket: HeroSheet.guard(HeroSheet.#onRefillBucket),
      refillPartyPool: HeroSheet.#onRefillPartyPool,
      openClue: HeroSheet.#onOpenClue,
      takeClue: HeroSheet.#onTakeClue,
      openJournal: HeroSheet.#onOpenJournal,
      unlinkJournal: HeroSheet.shape(HeroSheet.#onUnlinkJournal),
      makeJournal: HeroSheet.guard(HeroSheet.#onMakeJournal),
      toggleLayout: HeroSheet.#onToggleLayout,
      editCharacter: HeroSheet.guard(async function editCharacter() { await this.edit(this.editing ? "" : "character"); }),
      editSheet: HeroSheet.guard(async function editSheet() { await this.edit("sheet"); }),
      toggleMini: HeroSheet.#onToggleMini,
      openFull: HeroSheet.#onOpenFull,
      step: HeroSheet.guard(HeroSheet.#onStep),
      talent: HeroSheet.guard(HeroSheet.#onTalent),
      iconic: HeroSheet.shape(HeroSheet.#onIconic),
      openOrigin: HeroSheet.#onOpenOrigin,
      stage: HeroSheet.guard(HeroSheet.#onStage),
      showCurse: HeroSheet.guard(HeroSheet.#onShowCurse),
      takePoison: HeroSheet.guard(HeroSheet.#onTakePoison),
      resist: HeroSheet.#onResist,
      command: HeroSheet.#onCommand,
      unsettle: HeroSheet.guard(HeroSheet.#onUnsettle),
      antidote: HeroSheet.guard(HeroSheet.#onAntidote),
      reload: HeroSheet.guard(HeroSheet.#onReload),
      hide: HeroSheet.guard(HeroSheet.#onHide),
      wear: HeroSheet.guard(HeroSheet.#onWear),
      use: HeroSheet.guard(HeroSheet.#onUse),
      recharge: HeroSheet.guard(HeroSheet.#onRecharge),
      removeOrigin: HeroSheet.shape(HeroSheet.#onRemoveOrigin),
      callName: HeroSheet.guard(HeroSheet.#onCallName),
      lifeLevel: HeroSheet.life("lifeLevel"),
      lifeLive: HeroSheet.life("lifeLive"),
      lifeAsk: HeroSheet.life("lifeAsk"),
      lifeSpend: HeroSheet.life("lifeSpend"),
      lifePrice: HeroSheet.life("lifePrice"),
      lifeRepute: HeroSheet.life("lifeRepute"),
      lifePile: HeroSheet.life("lifePile"),
    },
  };

  /** The frame, then what it holds: a change redraws only the parts that show it (parts.mjs). */
  static PARTS = {
    sheet: { template: `modules/${MODULE_ID}/templates/hero-sheet.hbs`, scrollable: ["", ".sots-tabs-body"] },
    ...Object.fromEntries(["who", "tracks", "effects", "investigative", "general", "side", "buckets", "gear", "spheres", "afflictions", "glyphs", "clues", "description", "corruption", "names", "journal", "lifestyle"].map((id) => [id, { template: `modules/${MODULE_ID}/templates/hero-${id}.hbs` }])),
  };

  /** The page tabs under the sheet's fixed top; the full layout shows every page at once. */
  static TABS = {
    primary: {
      initial: "abilities",
      tabs: [
        { id: "hero", label: "SOTS-EXTRAS.Sheet.Tab.hero" },
        { id: "abilities", label: "SOTS-EXTRAS.Sheet.Tab.abilities" },
        { id: "general", label: "SOTS-EXTRAS.Sheet.Tab.general" },
        { id: "inventory", label: "SOTS-EXTRAS.Sheet.Tab.inventory" },
        { id: "lifestyle", label: "SOTS-EXTRAS.Sheet.Tab.lifestyle" },
        { id: "journal", label: "SOTS-EXTRAS.Sheet.Tab.journal" },
      ],
    },
  };

  /** @override */
  async _prepareContext(options) {
    if (options.isFirstRender) HeroSheet.#opening.add(this);
    return Object.assign(await super._prepareContext(options), await heroContext(this));
  }

  /**
   * What an ability's roll window offers in its own menu: the part the ability plays in the rules.
   * @returns {object[]}
   */
  #abilityMenu(/** @type {any} */ item) {
    return [
      { label: "SOTS-EXTRAS.Sheet.Role.Menu", icon: "fa-solid fa-key", action: "sotsRole", visible: () => this.isEditable, onClick: () => pickRole(item) },
      { label: "SOTS-EXTRAS.Sheet.Does.Menu", icon: "fa-solid fa-gears", action: "sotsDoes", visible: () => this.isEditable, onClick: () => editRole(item) },
    ];
  }

  /**
   * The ability item a control stands for.
   * @param {HTMLElement} target
   * @returns {any}
   */
  itemOf(target) {
    const id = target.closest("[data-item-id]")?.getAttribute("data-item-id");
    return id ? /** @type {any} */ (this.document).items.get(id) : null;
  }

  /**
   * A rating circle: a click sets the pool; a right-click refills the pool to
   * the rating. The rating is typed in the row's X / Y.
   * @this {HeroSheet}
   */
  static async #onPip(/** @type {PointerEvent} */ event, /** @type {HTMLElement} */ target) {
    const item = this.itemOf(target);
    if (!item) return;
    const n = Number(target.dataset.n);
    const { rating, pool } = numbers(item);
    const next = refill(event) ? rating : Math.min(rating, clickValue(n, pool));
    if (next === pool) return;
    await item.system.setPool(next);
    // a line in chat for the table: what was spent, or what the pool is back to
    const line = next < pool ? t("Pip.Spent", { name: this.document.name, n: pool - next, ability: item.name }) : t("Pip.Back", { name: this.document.name, n: next, ability: item.name });
    await postCard(/** @type {any} */ (this.document), `<p>${esc(line)}</p>`, { kind: "pip" });
  }

  /**
   * A track circle: a click marks the current value; a right-click fills the
   * track to its maximum, as a hero starts the session. The maximum is typed.
   * @this {HeroSheet}
   */
  static async #onTrack(/** @type {PointerEvent} */ event, /** @type {HTMLElement} */ target) {
    const item = this.itemOf(target);
    if (!item) return;
    const n = Number(target.dataset.n);
    if (refill(event)) await item.system.setPool(Number(item.system.rating ?? 0));
    else await item.system.setPool(n);
  }

  /**
   * Clears what reaching a second band added until the adventure ends.
   * @this {HeroSheet}
   */
  static async #onClearLasting(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const actor = /** @type {any} */ (this.document);
    const track = target.dataset.track === "morale" ? "morale" : "health";
    const n = int(actor.getFlag(MODULE_ID, "lasting")?.[track]);
    const says = words("Band");
    await tell(actor, `<p>${esc(says("Cleared", { name: actor.name, n, track: says(track) }))}</p>`, { changes: await noteChange(actor, { [`flags.${MODULE_ID}.lasting.${track}`]: 0 }) });
  }

  /**
   * Puts a Refresh token into an ability, or opens the window for how many.
   * @this {HeroSheet}
   */
  static async #onTakeToken(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    await takeToken(this.itemOf(target), boardAsked());
  }

  /** @this {HeroSheet} */
  /**
   * Uses an unlocked Talent: a combat Talent's attack (the card reaches more
   * foes), Bind Wounds' healing, the test to pick a pocket, or a card telling the table it was used.
   * @this {HeroSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onTalent(_event, target) {
    const item = /** @type {any} */ (this.document).items.get(String(target.dataset.itemId));
    const use = String(target.dataset.use);
    if (!item) return;
    if (use === "attack") {
      await rollTest(item);
      return;
    }
    if (use === "heal") {
      await healWith(item);
      return;
    }
    if (use === "pocket") {
      await pickPocket(item, String(target.dataset.talent));
      return;
    }
    if (use !== "announce") return;
    await postCard(/** @type {any} */ (this.document), `<p>${esc(t("Talent.Used", { name: this.document.name, talent: String(target.dataset.talent), ability: item.name }))}</p>`, { kind: "special" });
  }

  /** @this {HeroSheet} */
  static async #onTest(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const item = this.itemOf(target);
    if (!item) return;
    if (item.type === "investigativeAbility") await spendInvestigative(item, { menu: this.#abilityMenu(item) });
    else await rollTest(item, { menu: this.#abilityMenu(item) });
  }

  /**
   * Folds a group of abilities under its title, or opens it. Each user's
   * folds are their own, and stay on every hero sheet they open.
   * @this {HeroSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onFold(_event, target) {
    const group = String(target.dataset.group);
    const now = foldedGroups();
    await game.settings?.set(MODULE_ID, FOLDED, now.includes(group) ? now.filter((g) => g !== group) : [...now, group]);
  }

  /**
   * One of the hero's own token buckets steps by one, kept between 0 and its most.
   * @this {HeroSheet}
   */
  static async #onBucket(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const id = target.closest("[data-entry]")?.getAttribute("data-entry") ?? "";
    const step = Number(target.dataset.step);
    await this.changeList("buckets", (now) => {
      const entry = read("buckets", now).find((e) => e.id === id);
      const next = (entry?.value ?? 0) + step;
      return update("buckets", now, id, { value: entry?.max ? Math.min(entry.max, next) : next });
    });
  }

  /** @this {HeroSheet} */
  static async #onSpendAdvance() {
    await spendAdvance(this.document);
  }

  /** @this {HeroSheet} */
  static async #onRefillBucket(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const id = target.closest("[data-entry]")?.getAttribute("data-entry") ?? "";
    const entry = read("buckets", this.#sheet().buckets).find((e) => e.id === id);
    if (entry?.max) await this.changeList("buckets", (now) => update("buckets", now, id, { value: entry.max }));
  }

  /** A party pool back to its most; only a GM moves the party's pools. */
  static async #onRefillPartyPool(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    if (!game.user?.isGM) return;
    const id = target.closest("[data-pool]")?.getAttribute("data-pool") ?? "";
    const pool = partyPools().find((p) => p.id === id);
    if (pool?.max) await changePartyPools((pools) => update("pools", pools, id, { value: pool.max }));
  }

  /** @this {HeroSheet} */
  static async #onOpenClue(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    await this.itemOf(target)?.sheet?.render(true);
  }

  /** The GM takes a found clue back off the hero. */
  /** @this {HeroSheet} */
  static async #onTakeClue(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    if (game.user?.isGM) await takeClue(this.itemOf(target));
  }

  /** @this {HeroSheet} */
  static async #onOpenJournal() {
    const uuid = /** @type {any} */ (this.document).getFlag(MODULE_ID, "journal");
    const entry = uuid ? /** @type {any} */ (await foundry.utils.fromUuid(uuid)) : null;
    await entry?.sheet?.render(true);
  }

  /** @this {HeroSheet} */
  static async #onUnlinkJournal() {
    await /** @type {any} */ (this.document).unsetFlag(MODULE_ID, "journal");
  }

  /** A new journal for the hero, owned as the hero is, linked to the sheet. */
  /** @this {HeroSheet} */
  static async #onMakeJournal() {
    await makeJournal(this.document);
  }

  /** Shrinks this hero's sheet to the mini view, or opens it again; each user keeps their own. */
  /** @this {HeroSheet} */
  static async #onToggleMini() {
    const id = String(this.document.id);
    const now = minis();
    await game.settings?.set(MODULE_ID, MINI, { ...now, [id]: !now[id] });
  }

  /** Opens the whole sheet from the small view, over the hotbar or the shrunk one. */
  /** @this {HeroSheet} */
  static async #onOpenFull() {
    const id = String(this.document.id);
    if (minis()[id]) await game.settings?.set(MODULE_ID, MINI, { ...minis(), [id]: false });
    await /** @type {any} */ (this.document).sheet?.render({ force: true });
  }

  /**
   * Health or Morale up or down by one, from its own Min to its maximum.
   * @this {HeroSheet}
   */
  static async #onStep(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const item = this.itemOf(target);
    if (!item) return;
    const { rating, pool } = numbers(item);
    await item.system.setPool(Math.min(rating, Math.max(Number(item.system.min) || 0, pool + Number(target.dataset.step))));
  }

  /** The sheet's size before it shrank to the mini view. */
  /** @type {{width: number, height: number|"auto"}|null} */
  #big = null;

  /** Flips this user's hero sheets between page tabs and the full page. */
  static async #onToggleLayout() {
    await game.settings?.set(MODULE_ID, LAYOUT, fullSheet() ? "tabbed" : "full");
  }

  /** Opens what the GM gives, for this hero. */
  static #onGrant() {
    void openGrants({ who: [/** @type {any} */ (this).actor] });
  }

  /** Puts a dead hero, played on as a ghost, into a body. */
  static #onPlayGhost() {
    void playGhost(/** @type {any} */ (this).actor);
  }

  /** The header's layout switch, beside Foundry's own controls. */
  /** @override */
  _getHeaderControls() {
    const full = fullSheet();
    const edits = this.isEditable ? [
      { icon: "fa-solid fa-table-list", label: "SOTS-EXTRAS.Sheet.Edit.Sheet", action: "editSheet" },
    ] : [];
    const ghost = ghostOffered(this.actor) ? [{ icon: "fa-solid fa-ghost", label: "SOTS-EXTRAS.Fate.Ghost", action: "playGhost" }] : [];
    return [...super._getHeaderControls(), ...edits, ...(game.user?.isGM ? [{ icon: "fa-solid fa-gift", label: "SOTS-EXTRAS.Grants.Give", action: "grant" }] : []), ...ghost, { icon: full ? "fa-solid fa-folder-open" : "fa-solid fa-scroll", label: full ? "SOTS-EXTRAS.Sheet.Layout.ToTabs" : "SOTS-EXTRAS.Sheet.Layout.ToFull", action: "toggleLayout" }];
  }

  /** @this {HeroSheet} */
  static async #onDamage(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const item = this.itemOf(target);
    if (!item) return;
    // a click on an Investigative ability's name spends it, so its swords make the attack itself; a hit rolls the damage
    if (item.type === "investigativeAbility") {
      await rollTest(item);
      return;
    }
    const role = roleOf(item, MODULE_ID);
    // the hero's weapon for this ability offers its damage modifier
    const weapon = weaponOf(this.document, abilityKey(item, MODULE_ID));
    await rollDamage({ actor: this.document, name: item.name, ability: abilityKey(item, MODULE_ID), modifier: damageModifierOf(weapon, Number(item.system.rating ?? 0), this.document, abilityKey(item, MODULE_ID)), tracks: trackChoice(item).open, dodgeable: role.dodgeable, ...routed(role) });
  }

  /**
   * Opens the weapon a combat row shows, where its name and damage are edited.
   * @this {HeroSheet}
   */
  static #onOpenWeapon(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    /** @type {any} */ (this.document).items.get(String(target.dataset.weaponId))?.sheet?.render({ force: true });
  }

  /** Adds whichever sheet abilities the actor lacks, from the module's compendium. */
  /** @this {HeroSheet} */
  static async #onAddAbilities() {
    const actor = /** @type {any} */ (this.document);
    const have = abilitiesByKey(actor);
    const pack = game.packs?.get(`${MODULE_ID}.${PACK}`);
    if (!pack) return;
    const docs = /** @type {any[]} */ (await pack.getDocuments()).filter((d) => !have.has(d.getFlag(MODULE_ID, "key")));
    // one at a time: the system's createItem hook makes Health's and Morale's resources as each arrives;
    // each lands unsorted, so the birth hook puts it where the ability groups table says
    for (const doc of docs) await actor.createEmbeddedDocuments("Item", [{ ...doc.toObject(), sort: 0 }]);
    // an ability the GM added to the table that the compendium lacks comes as a blank of that name
    await giveTableBlanks(actor, new Set([...have.keys(), ...docs.map((d) => d.getFlag(MODULE_ID, "key"))]));
  }

  /**
   * A new ability, last in the group whose + was clicked; its own sheet opens
   * to name it.
   * @this {HeroSheet}
   */
  static async #onAddAbility(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const box = /** @type {HTMLElement | null} */ (target.closest("[data-category]"));
    if (box) await this.#newAbility(String(box.dataset.type), String(box.dataset.category));
  }

  /**
   * @param {string} type
   * @param {string} category
   */
  async #newAbility(type, category) {
    const actor = /** @type {any} */ (this.document);
    const rows = actor.items.filter((/** @type {any} */ i) => i.type === type && i.system.categoryId === category);
    const investigative = type === "investigativeAbility";
    const [item] = await actor.createEmbeddedDocuments("Item", [
      {
        type,
        name: t("NewAbility"),
        sort: sortAfter(rows),
        system: { categoryId: category, rating: 0, pool: 0, min: 0, max: investigative ? CIRCLES.investigative : CIRCLES.general },
      },
    ]);
    await item?.sheet?.render(true);
  }

  /** Takes an ability off the hero, after asking: its rating goes with it. */
  /** @this {HeroSheet} */
  static async #onRemoveAbility(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const item = this.itemOf(target);
    if (!item) return;
    const yes = await /** @type {any} */ (foundry.applications.api.DialogV2).confirm({
      window: { title: item.name },
      classes: ["sots-extras", "sots-roll-dialog", "sots-board"],
      content: `${boardHead({ name: item.name, who: item.parent?.name ?? "", category: groupOf(item) })}<p>${t("RemoveAbility", { name: esc(item.name) })}</p>`,
    });
    if (yes) await item.delete();
  }

  /**
   * A row's handle drags the row's ability, so it can be dropped elsewhere in
   * its group, in another group, or on another sheet.
   * @override
   */
  async _onDragStart(event) {
    const handle = /** @type {HTMLElement} */ (event.currentTarget);
    const id = handle.classList.contains("sots-handle") ? handle.closest("[data-item-id]")?.getAttribute("data-item-id") : null;
    const item = id ? /** @type {any} */ (this.document).items.get(id) : null;
    if (!item) {
      await super._onDragStart(event);
      return;
    }
    event.dataTransfer?.setData("text/plain", JSON.stringify(item.toDragData()));
  }

  /** @override */
  async _onDropItem(event, item) {
    return await dropItem(this, event, item, () => super._onDropItem(event, item));
  }

  /** An Allegiance circle: a click sets the line's pool, a right-click refills it to the rating. */
  /** @this {HeroSheet} */
  static async #onAllegiance(/** @type {PointerEvent} */ event, /** @type {HTMLElement} */ target) {
    const id = target.closest("[data-entry]")?.getAttribute("data-entry") ?? "";
    const entry = read("allegiances", this.#sheet().allegiances).find((e) => e.id === id);
    if (!entry) return;
    const n = Number(target.dataset.n);
    const change = refill(event) ? { pool: entry.rating } : { pool: Math.min(entry.rating, clickValue(n, entry.pool)) };
    const list = () => /** @type {any} */ (this.document).toObject().flags?.[MODULE_ID]?.sheet?.allegiances;
    const was = list();
    await this.changeList("allegiances", (now) => update("allegiances", now, id, change));
    if (change.pool < entry.pool) await sayFaction(this.document, entry, [{ uuid: String(this.document.uuid), path: `flags.${MODULE_ID}.sheet.allegiances`, was, now: list() }], { secret: Boolean(game.user?.isGM) && entry.side === "against" });
  }

  /**
   * The dashed bubble: a Favor or Grudge gained, or spent; a right-click adds one more.
   * @this {HeroSheet}
   */
  static async #onOwed(/** @type {PointerEvent} */ event, /** @type {HTMLElement} */ target) {
    const id = target.closest("[data-entry]")?.getAttribute("data-entry") ?? "";
    await this.changeList("allegiances", (now) => {
      const had = Number(read("allegiances", now).find((e) => e.id === id)?.unranked ?? 0);
      return update("allegiances", now, id, { unranked: refill(event) || !had ? had + 1 : had - 1 });
    });
  }

  /** @returns {any} this sheet's own flags */
  #sheet() {
    return /** @type {any} */ (this.document).getFlag(MODULE_ID, SHEET) ?? {};
  }

  /**
   * Changes a list, after any change before it is saved.
   * @param {import("./lists.mjs").ListName} list
   * @param {(entries: any) => any[]} change
   */
  async changeList(list, change) {
    const actor = /** @type {any} */ (this.document);
    await inTurn(actor, () => actor.setFlag(MODULE_ID, SHEET, { [list]: change(this.#sheet()[list]) }));
  }

  /**
   * A new blank line at the end of a list.
   * @this {HeroSheet}
   */
  static async #onAddEntry(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const list = /** @type {any} */ (target.dataset.list);
    if (!isList(list)) return;
    await this.changeList(list, (now) => add(list, now, foundry.utils.randomID()));
  }

  /**
   * Takes a line out of a list.
   * @this {HeroSheet}
   */
  static async #onRemoveEntry(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const list = /** @type {any} */ (target.closest("[data-list-name]")?.getAttribute("data-list-name"));
    const id = target.closest("[data-entry]")?.getAttribute("data-entry") ?? "";
    if (!isList(list)) return;
    await this.changeList(list, (now) => remove(list, now, id));
  }

  /**
   * A new blank line of what internalized Corruption did, on the hero's journal page.
   * @this {HeroSheet}
   */
  static async #onAddCorruption() {
    await changePage(this.document, "corruption", addLine);
  }

  /** @this {HeroSheet} */
  static async #onRemoveCorruption(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const n = Number(target.closest("[data-entry]")?.getAttribute("data-entry"));
    await changePage(this.document, "corruption", (html) => removeLine(html, n));
  }

  /**
   * A new Gear entry: one of the system's equipment items.
   * @this {HeroSheet}
   */
  static async #onAddGear() {
    await /** @type {any} */ (this.document).createEmbeddedDocuments("Item", [{ type: "equipment", name: t("NewGear"), system: { categoryId: "general" } }]);
  }

  /**
   * Marks a Gear entry as the hero's iconic gear, or unmarks it: a flag on its item.
   * @this {HeroSheet}
   */
  static async #onIconic(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const item = /** @type {any} */ (this.document).items.get(target.closest("[data-gear]")?.getAttribute("data-gear") ?? "");
    await item?.setFlag(MODULE_ID, "iconic", !item.getFlag(MODULE_ID, "iconic"));
  }

  /** @this {HeroSheet} */
  static async #onOpenOrigin(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    await /** @type {any} */ (this.document).items.get(target.closest("[data-origin]")?.getAttribute("data-origin") ?? "")?.sheet?.render(true);
  }

  /** The hero's true name is called on, once an adventure. */
  /** @this {HeroSheet} */
  static async #onCallName() {
    await callName(this.document);
  }

  /** Takes the origin item off; the typed Profession or Ancestry line stays. */
  /** @this {HeroSheet} */
  static async #onRemoveOrigin(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const item = /** @type {any} */ (this.document).items.get(target.closest("[data-origin]")?.getAttribute("data-origin") ?? "");
    if (item) await takeOrigin(this.document, [item]);
  }

  /** @this {HeroSheet} */
  static async #onRemoveGear(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const id = target.closest("[data-gear]")?.getAttribute("data-gear");
    if (id) await /** @type {any} */ (this.document).items.get(id)?.delete();
  }

  /** A disease or a curse a stage worse or better: a flag on the hero's copy. */
  /** @this {HeroSheet} */
  static async #onStage(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const item = /** @type {any} */ (this.document).items.get(target.closest("[data-gear]")?.getAttribute("data-gear") ?? "");
    if (!item) return;
    const { kind, stage, stages } = affliction(item);
    if (kind === "curse" && !game.user?.isGM) return;
    await item.setFlag(MODULE_ID, "stage", Math.max(0, Math.min(stages, stage + Number(target.dataset.step))));
  }

  /** The GM shows the players a curse's stages or its escape clause, or hides them again. */
  /** @this {HeroSheet} */
  static async #onShowCurse(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const item = /** @type {any} */ (this.document).items.get(target.closest("[data-gear]")?.getAttribute("data-gear") ?? "");
    const field = target.dataset.shows === "escape" ? "showsEscape" : "showsStages";
    if (item && game.user?.isGM) await item.update({ [`system.fields.${field}`]: item.system.fields[field] !== true });
  }

  /** A carried poison is taken: it leaves the Gear list for what ails the hero. */
  /** @this {HeroSheet} */
  static async #onTakePoison(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    await /** @type {any} */ (this.document).items.get(target.closest("[data-gear]")?.getAttribute("data-gear") ?? "")?.setFlag(MODULE_ID, "taken", true);
  }

  /** Gear is put on or taken off; what it does counts while it is on. */
  /** @this {HeroSheet} */
  static async #onWear(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const item = /** @type {any} */ (this.document).items.get(target.closest("[data-gear]")?.getAttribute("data-gear") ?? "");
    if (item) await wear(item);
  }

  /** One use of what runs out; a right-click gives it back. */
  /** @this {HeroSheet} */
  static async #onUse(/** @type {PointerEvent} */ event, /** @type {HTMLElement} */ target) {
    const item = /** @type {any} */ (this.document).items.get(target.closest("[data-gear]")?.getAttribute("data-gear") ?? "");
    const u = usesOf(item);
    const gives = item && givenBy(item).length > 0;
    if (!u) {
      if (gives) await usePoints(item);
      else if (rollsOf(item)) await sayUse(item);
      return;
    }
    if (refill(event)) {
      await giveBack(item);
      return;
    }
    if (!u.ready) {
      void ui.notifications?.info(game.i18n?.format(`SOTS-EXTRAS.Uses.${u.left ? "Rests" : "Spent"}`, { item: item.name }) ?? "");
      return;
    }
    if (gives) {
      await usePoints(item);
      return;
    }
    await sayUse(item, "", await useUp(item));
  }

  /** Refresh tokens, or Wealth given away, recharge it. */
  /** @this {HeroSheet} */
  static async #onRecharge(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    await recharge(/** @type {any} */ (this.document).items.get(target.closest("[data-gear]")?.getAttribute("data-gear") ?? ""));
  }

  /** A weapon that was shot is loaded again. */
  /** @this {HeroSheet} */
  static async #onReload(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const weapon = /** @type {any} */ (this.document).items.get(target.closest("[data-gear]")?.getAttribute("data-gear") ?? "");
    if (weapon) await reload(weapon);
  }

  /** @this {HeroSheet} */
  static async #onHide(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const actor = /** @type {any} */ (this.document);
    const weapon = actor.items.get(target.closest("[data-gear]")?.getAttribute("data-gear") ?? "");
    const stealth = stealthOf(actor);
    if (weapon && stealth) await hideWeapon(stealth, weapon);
  }

  /** The Health or Morale test that resists a disease or a poison, its Difficulty filled in. */
  /** @this {HeroSheet} */
  static async #onResist(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const track = /** @type {any} */ (this.document).items.find((/** @type {any} */ i) => i.system?.linkToResource && i.system?.resourceId === target.dataset.track);
    const ail = /** @type {any} */ (this.document).items.get(target.closest("[data-gear]")?.getAttribute("data-gear") ?? "");
    if (track && ail) await resistAffliction(ail, track, Number(target.dataset.difficulty));
  }

  /** What commands a hero through a disease tells them to do something. */
  /** @this {HeroSheet} */
  static async #onCommand(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const ail = /** @type {any} */ (this.document).items.get(target.closest("[data-gear]")?.getAttribute("data-gear") ?? "");
    if (ail) await command(ail);
  }

  /** What is in effect is ended before its time. */
  /** @this {HeroSheet} */
  static async #onEndEffect(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    await setEffect(this.document, target.closest("[data-entry]")?.getAttribute("data-entry") ?? "", 0);
  }

  /** One of a poison's own antidotes is taken: what it goes on doing ends, and it ails the hero no more. */
  /** @this {HeroSheet} */
  static async #onAntidote(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const item = /** @type {any} */ (this.document).items.get(target.closest("[data-gear]")?.getAttribute("data-gear") ?? "");
    if (item) await takeAntidote(item);
  }

  /** A poison's effect is taken back: it is as it was before its test. */
  /** @this {HeroSheet} */
  static async #onUnsettle(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const id = target.closest("[data-gear]")?.getAttribute("data-gear") ?? "";
    await /** @type {any} */ (this.document).items.get(id)?.unsetFlag(MODULE_ID, "effect");
    await swap(this.document, [harmId(id)]);
  }

  /** Opens the document an entry was dropped from. */
  static async #onOpenLink(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const uuid = target.dataset.uuid;
    const doc = uuid ? /** @type {any} */ (await foundry.utils.fromUuid(uuid)) : null;
    await doc?.sheet?.render(true);
  }

  /** @override */
  async _onDrop(event) {
    await dropOn(this, event, () => super._onDrop(event));
  }

  /** Health or Morale, picked with the first rank of Corruption. */
  /** @this {HeroSheet} */
  static async #onPickTrack(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    await this.itemOf(target)?.update({ [`flags.${MODULE_ID}.role.track`]: target.dataset.track });
  }

  /** The scene the free choice was bought for is over. */
  /** @this {HeroSheet} */
  static async #onEndFree() {
    await setFree(this.document, false);
  }

  /** A flag-only mark: a best-thing circle, a Sphere's Health or Morale, a General ability's box. */
  /** @this {HeroSheet} */
  static async #onMark(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const actor = /** @type {any} */ (this.document);
    const sheet = foundry.utils.deepClone(actor.getFlag(MODULE_ID, SHEET) ?? {});
    const { kind, key } = target.dataset;
    if (kind === "best" || kind === "health" || kind === "morale") {
      // what a Sphere affects is how the hero is made
      if (kind !== "best" && this.editing !== "character") return;
      const list = kind === "best" ? "best" : "spheres";
      const field = kind === "best" ? "mark" : kind;
      const id = target.closest("[data-entry]")?.getAttribute("data-entry") ?? "";
      const entry = /** @type {any} */ (read(list, sheet[list]).find((e) => e.id === id));
      if (!entry) return;
      await this.changeList(list, (now) => update(list, now, id, { [field]: !read(list, now).find((e) => e.id === id)?.[field] }));
      return;
    } else if (kind === "box" && key) {
      sheet.boxes = { ...sheet.boxes, [key]: !sheet.boxes?.[key] };
    } else return;
    await actor.setFlag(MODULE_ID, SHEET, sheet);
  }

  /** A party pool steps by one; the pools are a world setting, so only a GM moves them. */
  static async #onPartyPool(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    if (!game.user?.isGM) return;
    const id = target.closest("[data-pool]")?.getAttribute("data-pool") ?? "";
    if (partyPools().some((p) => p.id === id)) await addTokens(id, Number(target.dataset.step));
  }

  /** A new party pool, named by the GM. */
  static async #onAddPartyPool() {
    if (game.user?.isGM) await changePartyPools((pools) => add("pools", pools, foundry.utils.randomID(), { name: t("NewPool") }));
  }

  static async #onRemovePartyPool(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const id = target.closest("[data-pool]")?.getAttribute("data-pool") ?? "";
    if (game.user?.isGM) await changePartyPools((pools) => remove("pools", pools, id));
  }

  /** @override */
  _processFormData(event, form, formData) {
    return noteOwn(this.document, saidOnly(this.document, form, super._processFormData(event, form, formData)));
  }

  /**
   * Text fields of the flag arrays need their whole array written back.
   * @override
   */
  async _onChangeForm(formConfig, event) {
    if (!this.isEditable) return undefined;
    const el = /** @type {HTMLInputElement} */ (event.target);
    const inPlay = effectField(/** @type {any} */ (this), el);
    if (inPlay) {
      await inPlay;
      return undefined;
    }
    return await (el.dataset.list ? typed(this, el) : super._onChangeForm(formConfig, event));
  }

  /**
   * Sheets whose first drawing is under way: Foundry lists a sheet only once it is on screen.
   * @type {Set<HeroSheet>}
   */
  static #opening = new Set();

  /**
   * Draws the open hero sheets again, and one that is being drawn right now once it has been.
   * @param {(actor: any) => boolean} [which]
   */
  static redraw(which = () => true) {
    for (const app of new Set([...HeroSheet.#opening, ...foundry.applications.instances.values()])) if (app instanceof HeroSheet && (HeroSheet.#opening.has(app) || app.state > 0) && which(app.document)) void app.render();
  }

  /**
   * A journal changed, in Foundry's own window or on another seat: the open sheets of its hero show it, and those with an ability that links to a page of it.
   * @param {any} entry
   */
  static showJournal(entry) {
    const linked = (/** @type {any} */ i) => [i.getFlag(MODULE_ID, "ref"), talentOf(i)?.system?.ref].some((ref) => String(ref ?? "").startsWith(`${entry?.uuid}.`));
    const shows = (/** @type {any} */ actor) => actor.getFlag(MODULE_ID, "journal") === entry?.uuid || actor.items.some(linked);
    HeroSheet.redraw(shows);
  }

  /** The party pools move often and from other seats: every open sheet shows them as they are. */
  static showPartyPools() {
    HeroSheet.redraw();
  }

  /**
   * Right-click refills a row of circles: Foundry's actions answer left clicks
   * only, so right-clicks on circles are sent to the same handlers.
   * @override
   */
  async _onRender(context, options) {
    HeroSheet.#opening.delete(this);
    await super._onRender(context, options);
    this.element.classList.toggle("is-full", fullSheet());
    showPages(this);
    const mini = Boolean(/** @type {any} */ (context).mini);
    this.element.classList.toggle("is-mini", mini);
    // the mini view shrinks the window to fit; leaving it gives the old size back
    if (mini && !this.#big) {
      this.#big = { width: Number(this.position.width), height: Number(this.position.height) };
      this.setPosition({ width: scaled(WIDTHS.page), height: "auto" });
    } else if (!mini && this.#big) {
      this.setPosition(this.#big);
      this.#big = null;
    }
    this.#holdForm();
    this.#typeNew();
    // the window element outlives each render: bind once
    if (!options.isFirstRender) return;
    listenLife(this);
    this.element.addEventListener("click", (event) => {
      const button = closestTo(event.target, TYPED);
      if (button && this.editing === "character") this.#willType(button);
    }, { capture: true });
    // Enter on a list's line keeps it and gives the next one
    this.element.addEventListener("keydown", (event) => {
      const input = /** @type {HTMLInputElement} */ (event.target);
      if (event.key !== "Enter" || event.isComposing || !input.matches("[data-entry] input[type=text], [data-gear] input[type=text]")) return;
      const button = /** @type {HTMLElement|null} */ (input.closest(".sots-list")?.querySelector(TYPED) ?? null);
      if (!button || this.editing !== "character") return;
      event.preventDefault();
      // leaving the field saves what it says
      input.blur();
      button.click();
    });
    // a list row's grip drags the entry within its list
    this.element.addEventListener("dragstart", (event) => {
      const handle = closestTo(event.target, ".sots-entry-handle");
      const row = handle?.closest("[data-entry]");
      const list = row?.closest("[data-list-name]")?.getAttribute("data-list-name");
      if (!row || !list || !event.dataTransfer) return;
      event.dataTransfer.setData("text/plain", JSON.stringify({ type: ENTRY_DRAG, list, id: row.getAttribute("data-entry"), actor: this.document.uuid }));
    });
    this.element.addEventListener("contextmenu", (event) => {
      const target = closestTo(event.target, "[data-action=pip], [data-action=track], [data-action=allegiance], [data-action=owed], [data-action=use]");
      if (!(target instanceof HTMLElement) || /** @type {HTMLButtonElement} */ (target).disabled) return;
      event.preventDefault();
      const handler = { pip: HeroSheet.#onPip, track: HeroSheet.#onTrack, allegiance: HeroSheet.#onAllegiance, owed: HeroSheet.#onOwed, use: HeroSheet.#onUse }[String(target.dataset.action)];
      if (handler && this.isEditable) void handler.call(this, /** @type {PointerEvent} */ (event), target);
    });
  }

  /** @returns {string} */
  get title() {
    return /** @type {any} */ (this.document).name || t("Title");
  }
}

// the palette, the group colours and the bands are rules tables: an open hero sheet redraws when the GM saves them
onRules(() => {
  HeroSheet.redraw();
});
