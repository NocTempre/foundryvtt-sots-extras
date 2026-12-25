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
import { CIRCLES, GENDERS, INVESTIGATIVE, TALENT_CIRCLE, TRACKS, bubbles, circles, clickValue, routeFrom, routed, talentIn, trackCircles, useCircles } from "./layout.mjs";
import { ability, abilityKey, defaultRole, keysFor, roleOf, storedRole } from "./abilities.mjs";
import { affliction, ails, asPlayer, isGear } from "./afflictions.mjs";
import { ghostOffered, ghostRanksOf, playGhost } from "../rules/fate.mjs";
import { openGrants } from "../rules/grants.mjs";
import { freeNow, pickedTracks, setFree, trackChoice } from "../rules/sorcery-track.mjs";
import { outOfPlay } from "../rules/options.mjs";
import { barredBy, otherTalent } from "../rules/option-play.mjs";
import { effectChoices } from "../rules/effect-form.mjs";
import { swap } from "../rules/effects.mjs";
import { harmId } from "../rules/harm.mjs";
import { effectField, inEffect, setEffect } from "../rules/in-effect.mjs";
import { givenBy, nameOf, ranksNow } from "../rules/ranks.mjs";
import { statNow } from "../rules/round-boost.mjs";
import { isWorn, rollsOf, spheresLent, usesOf, wear, wearable, withWorn } from "../rules/worn.mjs";
import { resistAffliction, takeAntidote } from "../rules/ailments.mjs";
import { command } from "../rules/diseases.mjs";
import { sayFaction } from "./buy.mjs";
import { giveBack, recharge, sayUse, useUp } from "../rules/uses.mjs";
import { glyphsOf } from "../rules/curses.mjs";
import { callName, namesView } from "../rules/names.mjs";
import { addLine, changePage, heroPage, linesOf, makeJournal, removeLine, setLine } from "./hero-journal.mjs";
import { add, isList, move, read, remove, update } from "./lists.mjs";
import { groupAbilities, sortAfter } from "./groups.mjs";
import { addTokens, changePartyPools, otherPools, partyPools } from "./pools.mjs";
import { RedrawsParts } from "./parts.mjs";
import { landsOf } from "./lands.mjs";
import { noteOwn } from "./threshold.mjs";
import { inTurn, KeepsTyping, saidOnly } from "./writes.mjs";
import { MODULE_ID, PACK } from "./pack.mjs";
import { damageModifierOf } from "./cards.mjs";
import { boardAsked, lessStack, planShown } from "./board.mjs";
import { hideWeapon, pickPocket, rollDamage, rollTest, spendInvestigative, usePoints } from "./rolls.mjs";
import { healWith } from "../rules/healing.mjs";
import { bandName, heroBands } from "../rules/band-watch.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { getTable, onRules, paletteColor } from "../rules/table-store.mjs";
import { bandOf, edgesOf } from "../rules/bands.mjs";
import { advanceRow, spendAdvance, spendsOffered } from "./advance.mjs";
import { goodFor, temporaryOf } from "./temporary.mjs";
import { advancement } from "./homes.mjs";
import { sorceryRanks, countsOf, professionOf, typeProfession } from "./hero-build.mjs";
import { LIFE_ACTIONS, lifeContext, listenLife } from "./lifestyle.mjs";
import { factionLink, factionsFor } from "./factions.mjs";
import { hasTag } from "../rules/fight-math.mjs";
import { reload, toLoad } from "../rules/loading.mjs";
import { changedInto, grantedBy, isOrigin, originOf, takeOrigin } from "./origin.mjs";
import { dropOrigin } from "./origin-give.mjs";
import { takeShown, takeToken } from "../rules/refresh.mjs";
import { noteOf as pageNote, noteUnder, ownNote, refNote } from "./notes.mjs";
import { copyOf, isAbilityItem, weaponOf } from "./ability-item.mjs";
import { bestIcon, bestSays, bestWorks } from "./best-thing.mjs";
import { abilityGroups, giveTableBlanks, groupColor, groupOf } from "./ability-groups.mjs";
import { onPortrait } from "./art-picker.mjs";
import { CLUE } from "../adventure/clue.mjs";
import { foundClues, giveClue, takeClue } from "../adventure/found.mjs";
import { byScene } from "../adventure/found-list.mjs";
import { adventures, sceneDocs } from "../adventure/scenes.mjs";
import { seatName } from "../adventure/scene-names.mjs";
import { holdForm } from "./lock.mjs";
import { WithPen } from "../frame.mjs";
import { boardHead } from "./board-parts.mjs";
import { onLinkSame, openSame, sameView } from "./same-person.mjs";
import { esc, words } from "../text.mjs";
import { int, whole } from "../numbers.mjs";
import { postCard } from "../chat.mjs";
import { opensAt, scaled, sizeForFont, WIDTHS } from "../window-size.mjs";

const t = words("Sheet");
const SHEET = "sheet";

/**
 * The actor's abilities by their registry key; one with no key is the hero's own.
 * @param {any} actor
 * @returns {Map<string, any>}
 */
export function abilitiesByKey(actor) {
  const map = new Map();
  for (const item of actor.items) {
    if (item.type !== "investigativeAbility" && item.type !== "generalAbility") continue;
    const key = abilityKey(item, MODULE_ID);
    if (key && !map.has(key)) map.set(key, item);
  }
  return map;
}

/**
 * The colour an ability's dots take in place of their group's: Corruption's
 * own, and what an Ancestry grants a hero; empty for every other ability.
 * @param {any} actor
 * @returns {(item: any, key: string) => string}
 */
export function grantedColors(actor) {
  const granted = grantedBy([changedInto(actor), originOf(actor)].find((o) => o?.system.kind === "ancestry"));
  return (item, key) => (roleOf(item, MODULE_ID).corruption ? paletteColor("corruption") : granted(item, key) ? paletteColor("ancestry") : "");
}

/**
 * A hero's track for the quick views, its bubbles below 0 shaded by the bands.
 * @param {string} key the track's
 * @param {number} pool
 */
export function quickTrack(key, pool) {
  const edges = edgesOf(getTable(`${key}Bands`));
  return bubbles(pool, edges ? (n) => bandOf(n, edges) : undefined);
}

/** @param {any} item */
const numbers = (item) => ({ rating: Number(item?.system.rating ?? 0), pool: Number(item?.system.pool ?? 0) });

/** The drag data type of a list row moved by its grip. */
const ENTRY_DRAG = "SotsExtrasEntry";

/** Whether a circle was right-clicked: that refills the row to its most. */
const refill = (/** @type {Event} */ event) => event.type === "contextmenu";

/** The client setting that holds the groups this user keeps folded. */
export const FOLDED = "folded";

/**
 * The Talent item a General ability links to (`flags.<module>.talent`), if it is there.
 * @param {any} item
 * @returns {any}
 */
function talentOf(item) {
  const ref = item.getFlag(MODULE_ID, "talent");
  const found = typeof ref === "string" && ref ? /** @type {any} */ (foundry.utils.fromUuidSync(ref, { strict: false })) : null;
  return found?.system && isAbilityItem(found, "talent") ? found : null;
}

/**
 * A hero's abilities of one type, wherever they came from, less those an optional rule takes out; Health and Morale are the tracks.
 * @param {any} actor
 * @param {"investigativeAbility"|"generalAbility"} type
 * @returns {any[]}
 */
const placed = (actor, type) =>
  actor.items
    .filter((/** @type {any} */ i) => i.type === type && !i.system.linkToResource && !outOfPlay(i))
    .map((/** @type {any} */ item) => ({ id: item.id, name: item.name, category: groupOf(item), sort: Number(item.sort ?? 0), key: abilityKey(item, MODULE_ID) || item.id, isNew: item.name === t("NewAbility"), temporary: Boolean(temporaryOf(item)), good: goodFor(item), item, ...numbers(item) }));

/**
 * The Talent of a General ability: its name, whether it is open, and what
 * using it does, which depends on the ability.
 * @param {any} item
 * @param {string} gender the hero's, for a Talent named by it
 */
function talentView(item, gender) {
  // the Talent's name is the system's unlock, as the GM edits it; a linked Talent item gives its page
  const other = otherTalent(abilityKey(item, MODULE_ID));
  const name = other?.name ?? talentIn(String(item.system.unlocks?.[0]?.description || ability(abilityKey(item, MODULE_ID))?.talent || ""), gender);
  if (!name) return null;
  const role = roleOf(item, MODULE_ID);
  // the Talent's circle: the rules' rank, else the rank the ability item keeps
  const at = Number(rulesValues().talentRank ?? item.system.unlocks?.[0]?.rating ?? TALENT_CIRCLE);
  const open = numbers(item).rating >= at;
  const use = other ? (role.heals === "health" ? "heal" : "announce") : role.talentUse === "dodge" ? "card" : role.talentUse === "heal" || role.talentUse === "pocket" ? role.talentUse : role.hurts.length > 0 ? "attack" : "announce";
  const hint = open ? t(`Talent.${use}`) : t("Talent.At", { ability: item.name, n: String(at) });
  return { id: item.id, name, ability: item.name, note: other ? `<p>${esc(other.note)}</p>` : (refNote(talentOf(item)?.system?.ref) ?? noteUnder(item, name) ?? null), at, open, use, rolls: use === "attack" || use === "pocket", usable: open && use !== "card", hint, label: `${name}: ${hint}` };
}

/**
 * The small view of a hero, over the hotbar and as the shrunk sheet: Health
 * and Morale with the band each is in, and the trained abilities, each open
 * Talent beside its own.
 * @param {any} actor
 */
export function smallView(actor) {
  const byKey = abilitiesByKey(actor);
  const granted = grantedColors(actor);
  const gender = String(actor.getFlag(MODULE_ID, SHEET)?.gender ?? "");
  const trained = (/** @type {"investigativeAbility"|"generalAbility"} */ type, /** @type {string[]} */ groups) =>
    groupAbilities(placed(actor, type), groups).flatMap((g) => g.rows).filter((r) => r.rating > 0).map((r) => {
      const talent = type === "generalAbility" ? talentView(r.item, gender) : null;
      return { id: r.id, name: r.name, plan: planShown(r.item), take: takeShown(r.item), talent: talent?.open ? talent : null, color: granted(r.item, r.key) || groupColor(r.category), circles: lessStack(r.item, circles(r.rating, r.rating, r.pool)).map((c) => ({ ...c, ghost: c.n <= ghostRanksOf(r.item) })) };
    });
  return {
    actor: { name: actor.name, img: actor.img },
    tracks: TRACKS.filter(({ key }) => byKey.has(key)).map(({ name, key }) => {
      const track = /** @type {"health"|"morale"} */ (key);
      const { pool } = numbers(byKey.get(key));
      const edges = edgesOf(getTable(`${track}Bands`));
      return { name, key, id: byKey.get(key).id, pool, color: paletteColor(key), bubbles: quickTrack(key, pool), band: edges ? bandName(track, bandOf(pool, edges)) : "", bands: edges ? getTable(`${track}Bands`).map((_, i) => bandName(track, i)) : [] };
    }),
    investigative: trained("investigativeAbility", abilityGroups("investigative").map((g) => g.name)),
    general: trained("generalAbility", ["General"]),
  };
}

/** The client setting that picks the hero sheet's layout: page tabs, or the full printed page. */
export const LAYOUT = "sheetLayout";

/** The client setting that holds the heroes this user keeps shrunk to the mini view, by actor id. */
export const MINI = "sheetMini";

/** @returns {Record<string, boolean>} */
function minis() {
  try {
    return /** @type {Record<string, boolean>} */ (game.settings?.get(MODULE_ID, MINI)) ?? {};
  } catch {
    return {};
  }
}

/** @returns {boolean} whether this user reads hero sheets as one full page */
function fullSheet() {
  try {
    return game.settings?.get(MODULE_ID, LAYOUT) === "full";
  } catch {
    return false;
  }
}

/**
 * A scene's name for a found clue's heading, as this seat may read it: the adventure's Scene, else its number.
 * @param {string} book
 * @param {number|null} n
 */
function sceneTitle(book, n) {
  const f = words("Found");
  if (n === null) return f("NoScene");
  const journal = adventures().find((/** @type {any} */ j) => String(j.getFlag(MODULE_ID, "adventure")) === book);
  const scene = journal ? sceneDocs(journal).find((/** @type {any} */ x) => Number(x.getFlag(MODULE_ID, "adventure")?.n) === n) : null;
  return scene ? seatName(scene) : f("Scene", { n: String(n) });
}

/** @returns {string[]} */
function foldedGroups() {
  try {
    return /** @type {string[]} */ (game.settings?.get(MODULE_ID, FOLDED)) ?? [];
  } catch {
    return [];
  }
}

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

/**
 * An item's uses as its Gear line shows them, null for what never runs out.
 * @param {any} item
 */
function usesView(item) {
  const u = usesOf(item);
  if (!u) return null;
  const say = words("Uses");
  return { dots: useCircles(u.most, u.left), rests: !u.ready && u.left > 0, label: say(u.ready || !u.left ? "Left" : "LeftRests", { n: u.left, most: u.most }), recharge: u.used && (u.price || u.each || u.wealth) ? say(u.wealth ? "RechargeWealth" : "RechargeHint", { item: item.name, n: u.wealth || u.price || 1 }) : "" };
}

/**
 * A combat row's weapon: its name and damage modifier, as the row shows it.
 * @param {any} weapon an attack item, or null
 * @returns {{id: string, label: string}|null}
 */
function weaponLine(weapon) {
  if (!weapon) return null;
  const n = Number(weapon.system.damage.modifier) || 0;
  return { id: String(weapon.id), label: `${weapon.name} ${n < 0 ? n : `+${n}`}` };
}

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

/** The most ranks an Investigative ability may have without the GM's word: its own, else the rules'; null while neither says. */
const capOf = (/** @type {any} */ item) => item.getFlag(MODULE_ID, "cap") ?? rulesValues().investigativeCap ?? null;

/** What a hero hides a weapon with. */
const stealthOf = (/** @type {any} */ actor) => actor.items.find((/** @type {any} */ i) => i.type === "generalAbility" && abilityKey(i, MODULE_ID) === "stealth");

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
    const context = await super._prepareContext(options);
    const actor = /** @type {any} */ (this.document);
    const byKey = abilitiesByKey(actor);
    const sheet = actor.getFlag(MODULE_ID, SHEET) ?? {};
    // the hero's origin item, a copy of a Profession or Ancestry the GM keeps (origin.mjs)
    const originItem = originOf(actor);
    const became = changedInto(actor);
    // what an Ancestry grants stays in its own group, its dots in the Ancestry's colour
    const grantedOf = grantedColors(actor);
    const grantedColor = (/** @type {any} */ r) => grantedOf(r.item, r.key);
    // an ability with no reminder yet says where one comes from
    const unread = `<p class="sots-note-empty">${esc(t("NoNote"))}</p>`;
    // an ability with no key plays no part in the rules: its tip says how to give it one
    const keyless = `<p class="sots-note-empty">${esc(t("Role.Keyless"))}</p>`;
    const noteOf = (/** @type {any} */ r) => pageNote(r.item) ?? ownNote(r.item) ?? (temporaryOf(r.item) ? `<p class="sots-note-empty">${esc(game.i18n?.localize("SOTS-EXTRAS.Temporary.Title") ?? "")}</p>` : r.key === r.id ? keyless : unread);
    const investigative = placed(actor, "investigativeAbility").map((r) => ({ ...r, notes: noteOf(r) }));
    const folded = new Set(foldedGroups());
    // the groups in the order the ability groups table keeps (the blank sheet's, until the GM changes it)
    const placedIn = /** @type {{group: string, printed: boolean, rows: any[]}[]} */ (groupAbilities(investigative, abilityGroups("investigative").map((g) => g.name)));
    // a hero with an Ancestry has a box for its own ability, empty until it is added or dropped in
    const ancestry = (originItem?.system.kind ?? sheet.origin) === "ancestry";
    if ((ancestry || became) && placedIn.every((g) => g.printed)) placedIn.push({ group: t("Ancestry"), printed: false, rows: [] });
    const ranks = ranksNow(actor);
    const groups = placedIn.map((g) => ({
      ...g,
      folded: folded.has(g.group),
      color: groupColor(g.group),
      type: "investigativeAbility",
      rows: g.rows.map(({ item, ...r }) => ({ ...r, color: grantedColor({ ...r, item }), attacks: roleOf(item, MODULE_ID).hurts.length > 0, cap: capOf(item), over: capOf(item) !== null && r.rating > capOf(item), ...this.#wornRanks(ranks[r.key], r) })),
    }));
    const generalItems = placed(actor, "generalAbility");
    const general = /** @type {any[]} */ (groupAbilities(generalItems, ["General"])[0].rows).map(({ item, ...r }) => {
      const combat = roleOf(item, MODULE_ID).hurts.length > 0;
      const notes = noteOf({ ...r, item });
      const view = talentView(item, String(sheet.gender ?? ""));
      const talent = view ? { ...view, tip: `${view.note ?? notes ?? ""}<p class="sots-talent-hint">${esc(view.hint)}</p>` } : null;
      return {
        ...r,
        color: grantedColor({ ...r, item }),
        talent,
        combat,
        plan: planShown(item),
        take: takeShown(item),
        weapon: weaponLine(weaponOf(this.document, r.key)),
        notes,
        box: Boolean(sheet.boxes?.[r.key]),
        circles: lessStack(item, circles(Math.max(CIRCLES.general, r.rating), r.rating, r.pool)).map((c) => ({ ...c, ghost: c.n <= ghostRanksOf(item), talent: c.n === talent?.at ? talent : null })),
      };
    });
    const stats = actor.system.stats ?? {};
    const bands = heroBands(actor);
    // a stat that gear or an effect changes shows what it comes to: in its box while playing, beside the hero's own while that can be typed over
    const own = (/** @type {string} */ stat) => int(stats[stat]);
    const changed = (/** @type {string} */ stat) => statNow(actor, stat) !== own(stat);
    const now = (/** @type {string} */ stat) => (this.editing !== "character" && changed(stat) ? String(statNow(actor, stat)) : "");
    const worn = (/** @type {string} */ stat) => (this.editing !== "character" || !changed(stat) ? "" : statNow(actor, stat) === withWorn(actor, stat) ? t("WithGear", { n: withWorn(actor, stat) }) : (game.i18n?.format("SOTS-EXTRAS.InEffect.Now", { n: String(statNow(actor, stat)) }) ?? ""));
    const lasting = /** @type {Record<string, number>} */ (actor.getFlag(MODULE_ID, "lasting") ?? {});
    const tracks = TRACKS.map(({ name, key, threshold, soak, soakLabel }) => {
      const item = byKey.get(key);
      const { rating, pool } = numbers(item);
      // the band the track sits in, once the band values are imported; nothing while unharmed
      const band = bands.find((b) => b.track === key);
      const status = band && band.band > 0 ? { name: band.name, penalty: band.penalty, out: band.band >= 3 } : null;
      const rest = int(lasting[key]);
      // a broken Morale is counted, once the rules say what it costs
      const breaks = key === "morale" && typeof rulesValues().brokenBonus === "number";
      // each circle shaded by the band it falls in, as the quick reference darkens its bands
      const edges = edgesOf(getTable(`${key}Bands`));
      const low = Number(item?.system.min ?? CIRCLES.trackMin);
      const marked = trackCircles(pool, rating, low).map((c) => ({ ...c, band: edges ? bandOf(c.n, edges) : 0 }));
      return { name, key, id: item?.id ?? "", missing: !item, rating, pool, low, circles: marked, threshold, thresholdValue: stats[threshold] ?? 0, soak, soakLabel, soakValue: stats[soak] ?? 0, thresholdNow: now(threshold), soakNow: now(soak), thresholdWorn: worn(threshold), soakWorn: worn(soak), status, lasting: rest > 0 ? rest : 0, noted: Boolean(status) || rest > 0 || breaks, breaks, broken: int(sheet.broken) };
    });
    // a hero with no abilities at all can take the sheet's; one who removed some chose to
    const missing = investigative.length || generalItems.length ? 0 : abilityGroups().flatMap((g) => g.abilities).length + tracks.filter((r) => r.missing).length;
    const counts = countsOf(actor);
    return Object.assign(context, {
      actor,
      editable: this.isEditable,
      // what the window lets its user set (`editing`): the hero, or the sheet itself
      mode: { character: this.editing === "character", sheet: this.editing === "sheet" },
      sheet: {
        trueName: Boolean(sheet.trueName),
        genders: GENDERS.map((value) => ({ value, label: t(`Gender.${value}`), name: t(`Gender.${value}Name`), on: value === (sheet.gender === "m" ? "m" : "f") })),
        profession: professionOf(actor),
        // an Ancestry stands where the Profession is printed (the playtest Ancestry rules); an origin item decides it once there is one
        origin: ancestry ? "ancestry" : "profession",
        originItem: originItem ? { id: originItem.id, name: String(originItem.name) } : null,
        changed: became ? { id: became.id, name: String(became.name) } : null,
        adjectives: sheet.adjectives ?? "",
        learned: sheet.learned ?? "",
        best: read("best", sheet.best),
        // what checking one off is worth; the GM is told while nothing says so
        bestHint: bestWorks() ? bestIcon(bestSays("BestHint", t), { still: true }) : game.user?.isGM ? bestIcon(t("BestUnset"), { still: true }) : "",
      },
      groups: { social: groups[0], sentinel: groups[1], thief: groups[2], sorcerer: groups[3], warrior: groups[4] },
      extraGroups: groups.slice(INVESTIGATIVE.length),
      general,
      tracks,
      effects: inEffect(actor),
      effectChoices: effectChoices(this.document),
      // a line under the tracks naming their bands
      anyBand: tracks.some((r) => r.noted),
      // the colours the sheet marks things with, from the rules' palette and the ability groups
      colors: { general: groupColor("General") },
      gear: actor.items.filter(isGear).sort((/** @type {any} */ a, /** @type {any} */ b) => a.sort - b.sort).map((/** @type {any} */ i) => ({ id: i.id, name: i.name, uuid: i.uuid, unloaded: toLoad(i) > 0, obvious: isAbilityItem(i, "attack") && hasTag([...i.system.tags], "obvious") && Boolean(stealthOf(actor)), wearable: wearable(i) || isWorn(i), worn: isWorn(i), told: Boolean(isAbilityItem(i, "attack") || i.system.notes || Object.values(i.system.fields ?? {}).some(Boolean)), poison: i.system.categoryId === "poison", uses: usesView(i), rolls: !usesOf(i) && (rollsOf(i) || givenBy(i).length) ? game.i18n?.format(`SOTS-EXTRAS.Uses.${rollsOf(i) ? "Rolls" : "Plain"}`, { item: i.name }) : "", iconic: Boolean(i.getFlag(MODULE_ID, "iconic")) })),
      afflictions: actor.items.filter(ails).map(affliction).map((/** @type {any} */ a) => (game.user?.isGM ? a : asPlayer(a))).map((/** @type {any} */ a) => ({
        ...a,
        eye: a.kind === "curse" && game.user?.isGM ? { icon: a.shows.stages ? "fa-eye" : "fa-eye-slash", label: t(a.shows.stages ? "Ails.HideStages" : "Ails.ShowStages") } : null,
        // how a curse goes on is the GM's alone to say (core p. 123)
        steps: a.kind !== "curse" || game.user?.isGM,
        resistLabel: a.resist ? t("Ails.Resist", { track: tracks.find((r) => r.key === a.resist.track)?.name ?? "", n: String(a.resist.difficulty) }) : "",
        harderLabel: a.resist && a.harder ? t("Ails.Harder", { n: a.harder.difficulty }) : "",
        commandLabel: a.command && game.user?.isGM ? t("Ails.Command", { n: a.command.difficulty }) : "",
        lines: a.lines.map((/** @type {any} */ l) => ({ ...l, label: t(`Ails.Field.${l.field}`), eye: l.field === "escape" && game.user?.isGM ? { icon: a.shows.escape ? "fa-eye" : "fa-eye-slash", label: t(a.shows.escape ? "Ails.HideEscape" : "Ails.ShowEscape") } : null })),
      })),
      glyphs: glyphsOf(actor),
      names: namesView(actor),
      same: sameView(actor),
      iconicCount: actor.items.filter((/** @type {any} */ i) => isGear(i) && i.getFlag(MODULE_ID, "iconic")).length,
      spheres: read("spheres", sheet.spheres),
      sphereCount: counts.spheres,
      languages: read("languages", sheet.languages).map((l) => ({ ...l, short: counts.short[l.id] ?? "" })),
      languageCount: counts.languages,
      // how the hero came by it is asked of a sorcerer alone
      learns: sorceryRanks(actor) > 0 || Boolean(sheet.learned),
      learnedId: `${this.id}-learned`,
      sources: getTable("sorcerySources").map((r) => String(r.name ?? "")).filter(Boolean),
      sorcery: this.#sorceryHurts(),
      // the ones gear opens while it is on; the gear line takes them off again
      lentSpheres: spheresLent(actor).map((s) => ({ ...s, hurts: tracks.find((r) => r.key === s.track)?.name ?? "" })),
      changes: read("changes", sheet.changes),
      advance: { ...advancement(sheet), ...advanceRow(sheet), spends: this.isEditable && spendsOffered() },
      missing,
      allegiances: read("allegiances", sheet.allegiances).map((a) => {
        const owed = a.side === "against" ? "Grudge" : "Favor";
        return { ...a, circles: circles(CIRCLES.allegiance, a.rating, a.pool), owedMany: a.unranked > 1, owedLabel: `${game.i18n?.localize(`SOTS-EXTRAS.Homes.${owed}`)}: ${a.unranked}`, owedHint: game.i18n?.localize(`SOTS-EXTRAS.Homes.${owed}Hint`) };
      }),
      life: lifeContext(this),
      lands: landsOf(sheet),
      factions: factionsFor(sheet.land),
      isGM: Boolean(game.user?.isGM),
      partyPools: otherPools(),
      buckets: read("buckets", sheet.buckets),
      mini: minis()[actor.id] ? smallView(actor) : null,
      clues: byScene(foundClues(actor).map((/** @type {any} */ i) => ({ id: i.id, name: String(i.name), text: String(i.system.text ?? ""), scene: i.system.scene ?? null, book: String(i.system.book ?? "") }))).map((g) => ({
        title: sceneTitle(g.clues[0].book, g.scene),
        clues: g.clues,
      })),
      ...(await this.#journalContext()),
    });
  }

  /**
   * An Investigative ability's circles with what items on the hero make of it (rules/ranks.mjs): lent ranks as empty rings
   * of their own after the hero's, and the ability it counts as. Its rank is the hero's own while that can be typed.
   * @param {import("../rules/ranks-math.mjs").Rank|undefined} now
   * @param {{rating: number, pool: number}} row
   */
  #wornRanks(now, { rating, pool }) {
    const lent = now?.lent ?? 0;
    const row = circles(Math.max(CIRCLES.investigative, rating + lent), rating, pool);
    return {
      circles: row.map((c) => (c.n > rating && c.n <= rating + lent ? { ...c, state: "is-lent" } : c)),
      shown: rating + (this.editing === "character" ? 0 : lent),
      worn: now?.by.length ? t("ByItem", { item: now.by.join(", ") }) : "",
      as: now?.as ? t("CountsAs", { ability: nameOf(this.document, now.as) }) : "",
    };
  }

  /** The hero's linked journal: its first two pages as boxes of their own, the others as the reader may see them. */
  async #journalContext() {
    const uuid = String(/** @type {any} */ (this.document).getFlag(MODULE_ID, "journal") ?? "");
    const canMakeJournal = Boolean(/** @type {any} */ (foundry.documents.JournalEntry).canUserCreate?.(game.user));
    const boxes = { editable: true, description: "", descriptionShown: "", lines: /** @type {string[]} */ ([]) };
    // no journal yet: typing in either box makes it, for whoever may
    if (!uuid) return { journal: null, journalHidden: false, canMakeJournal, pages: this.isEditable && canMakeJournal ? boxes : null };
    const entry = /** @type {any} */ (foundry.utils.fromUuidSync(uuid));
    if (!entry?.testUserPermission?.(game.user, "OBSERVER")) return { journal: null, journalHidden: true, canMakeJournal, pages: null };
    boxes.editable = this.isEditable && entry.isOwner;
    const { TextEditor } = foundry.applications.ux;
    const pages = [];
    let own = false;
    for (const page of /** @type {any[]} */ (entry.pages.contents).sort((a, b) => a.sort - b.sort)) {
      if (!page.testUserPermission(game.user, "OBSERVER")) continue;
      const kind = heroPage(page);
      const html = page.type === "text" ? await TextEditor.implementation.enrichHTML(page.text.content ?? "", { secrets: page.isOwner, relativeTo: page }) : "";
      if (kind) own = true;
      if (kind === "description") Object.assign(boxes, { description: page.text.content ?? "", descriptionShown: html });
      // what is drawn from the reader's own view holds no secret; a page they own is read as written, which its lines count by
      else if (kind === "corruption") boxes.lines = linesOf(page.isOwner ? page.text.content ?? "" : html);
      else pages.push({ name: page.name, html, img: page.type === "image" ? page.src : "" });
    }
    return { journal: { name: entry.name, pages, empty: !pages.length && !own }, journalHidden: false, canMakeJournal, pages: boxes.editable || own ? boxes : null };
  }

  /**
   * What an ability's roll window offers in its own menu: the part the ability plays in the rules.
   * @returns {object[]}
   */
  #abilityMenu(/** @type {any} */ item) {
    return [
      { label: "SOTS-EXTRAS.Sheet.Role.Menu", icon: "fa-solid fa-key", action: "sotsRole", visible: () => this.isEditable, onClick: () => this.#pickRole(item) },
      { label: "SOTS-EXTRAS.Sheet.Does.Menu", icon: "fa-solid fa-gears", action: "sotsDoes", visible: () => this.isEditable, onClick: () => this.#editRole(item) },
    ];
  }

  /**
   * Asks which printed ability this one stands for, and keeps the answer as
   * the item's key: the key, never the name, is what the rules read.
   * @param {any} item
   */
  async #pickRole(item) {
    const now = abilityKey(item, MODULE_ID);
    // a key another of this hero's abilities holds is not offered: one ability per part
    const held = new Set(/** @type {any[]} */ (this.document.items.contents).filter((i) => i.id !== item.id).map((i) => abilityKey(i, MODULE_ID)));
    const options = [{ key: "", name: t("Role.None") }, ...keysFor(item.type).filter((a) => !held.has(a.key))].map((a) => `<option value="${esc(a.key)}" ${a.key === now ? "selected" : ""}>${esc(a.name)}</option>`).join("");
    const answer = await /** @type {any} */ (foundry.applications.api.DialogV2).input({
      window: { title: t("Role.Title", { name: item.name }) },
      classes: ["sots-extras", "sots-roll-dialog", "sots-board"],
      content: `${boardHead({ name: item.name, who: item.parent?.name ?? "", category: groupOf(item) })}<div class="form-group"><label for="sots-role">${esc(t("Role.Label"))}</label><div class="form-fields"><select id="sots-role" name="key">${options}</select></div><p class="hint">${esc(t("Role.Hint"))}</p></div>`,
    });
    if (!answer) return;
    const key = String(answer.key ?? "");
    // a new printed key brings what its ability does; keeping the key, or clearing it, keeps the role the GM set
    await item.update({ [`flags.${MODULE_ID}.key`]: key, ...(key && key !== now ? { [`flags.${MODULE_ID}.role`]: defaultRole(key) } : {}) });
  }

  /**
   * Asks what an ability does in the rules: the tracks its attacks hurt, the
   * track it heals, whether its hits can be dodged, what its Talent does or
   * whether its pool is the hero's Corruption. Kept as the item's role; any
   * ability, printed or the hero's own, plays the part it is given here.
   * @param {any} item
   */
  async #editRole(item) {
    const role = storedRole(item, MODULE_ID);
    const general = item.type === "generalAbility";
    const check = (/** @type {string} */ name, /** @type {boolean} */ on, /** @type {string} */ label) => `<label class="checkbox"><input type="checkbox" name="${name}" ${on ? "checked" : ""}> ${esc(label)}</label>`;
    const select = (/** @type {string} */ name, /** @type {string} */ now, /** @type {string[]} */ values) => `<select name="${name}">${values.map((v) => `<option value="${v}" ${v === now ? "selected" : ""}>${esc(t(`Does.${name}.${v || "none"}`))}</option>`).join("")}</select>`;
    const row = (/** @type {string} */ label, /** @type {string} */ fields) => `<div class="form-group"><label>${esc(label)}</label><div class="form-fields">${fields}</div></div>`;
    // any ability may attack (a dragon's lore beside its breath); healing and Talents are General, Corruption Investigative
    const content = [
      row(t("Does.Attacks"), check("attacks", role.hurts.length > 0, t("Does.Yes"))),
      row(t("Does.Hurts"), select("hurts", role.hurts.length > 1 ? "either" : (role.hurts[0] ?? "health"), ["health", "morale", "either"])),
      row(t("Does.Dodgeable"), check("dodgeable", role.dodgeable, t("Does.Yes"))),
      ...(general ? [row(t("Does.HealsLabel"), select("heals", role.heals, ["", "health", "morale"])), row(t("Does.TalentLabel"), select("talentUse", role.talentUse, ["", "dodge", "heal", "pocket"]))] : [row(t("Does.Corruption"), check("corruption", role.corruption, t("Does.Yes"))), row(t("Does.Languages"), check("languages", role.languages, t("Does.Yes"))), row(t("Does.Opens"), check("opens", role.opens, t("Does.Yes"))), row(t("Does.Lives"), check("lives", Boolean(role.lives), t("Does.Yes"))), row(t("Does.Wracks"), check("wracks", Boolean(role.wracks), t("Does.Yes")))]),
      ...(role.choose || !general ? [`<div class="form-group" data-track-pick ${role.choose || role.wracks ? "" : "hidden"}><label>${esc(t("Does.TrackLabel"))}</label><div class="form-fields">${select("track", role.track, ["", "health", "morale"])}</div></div>`] : []),
      row(t("Does.Drain"), `<input type="text" name="drain" value="${esc(role.drain.join(", "))}" placeholder="highest-general">`),
      row(t("Does.Tags"), `<input type="text" name="tags" value="${esc(role.tags.join(", "))}">`),
    ].join("");
    const answer = await /** @type {any} */ (foundry.applications.api.DialogV2).input({ window: { title: t("Does.Title", { name: item.name }) }, classes: ["sots-extras", "sots-roll-dialog", "sots-board"], position: opensAt("form"), render: (/** @type {Event} */ _event, /** @type {any} */ dialog) => {
      // the track is asked for once its points wear one down
      const wracks = dialog.element.querySelector("[name=wracks]");
      wracks?.addEventListener("change", () => {
        dialog.element.querySelector("[data-track-pick]").hidden = !role.choose && !wracks.checked;
      });
    }, content: `${boardHead({ name: item.name, who: item.parent?.name ?? "", category: groupOf(item) })}${content}<p class="hint">${esc(t("Does.Hint"))}</p>` });
    if (!answer) return;
    const attack = { hurts: /** @type {("health"|"morale")[]} */ (answer.attacks ? ["health", "morale"].filter((k) => answer.hurts === k || answer.hurts === "either") : []), dodgeable: Boolean(answer.dodgeable), track: answer.track ?? role.track, ...routeFrom(answer) };
    const next = general ? { ...role, ...attack, heals: answer.heals, talentUse: answer.talentUse } : { ...role, ...attack, corruption: Boolean(answer.corruption), opens: Boolean(answer.opens), languages: Boolean(answer.languages), lives: Boolean(answer.lives), wracks: Boolean(answer.wracks) };
    await item.update({ [`flags.${MODULE_ID}.role`]: next });
  }

  /**
   * The ability item a control stands for.
   * @param {HTMLElement} target
   * @returns {any}
   */
  #item(target) {
    const id = target.closest("[data-item-id]")?.getAttribute("data-item-id");
    return id ? /** @type {any} */ (this.document).items.get(id) : null;
  }

  /**
   * A rating circle: a click sets the pool; a right-click refills the pool to
   * the rating. The rating is typed in the row's X / Y.
   * @this {HeroSheet}
   */
  static async #onPip(/** @type {PointerEvent} */ event, /** @type {HTMLElement} */ target) {
    const item = this.#item(target);
    if (!item) return;
    const n = Number(target.dataset.n);
    const { rating, pool } = numbers(item);
    const next = refill(event) ? rating : Math.min(rating, clickValue(n, pool));
    if (next === pool) return;
    await item.system.setPool(next);
    // a line in chat for the table: what was spent, or what the pool is back to
    const line = next < pool ? t("Pip.Spent", { name: String(this.document.name), n: pool - next, ability: String(item.name) }) : t("Pip.Back", { name: String(this.document.name), n: next, ability: String(item.name) });
    await postCard(/** @type {any} */ (this.document), `<p>${esc(line)}</p>`, { kind: "pip" });
  }

  /**
   * A track circle: a click marks the current value; a right-click fills the
   * track to its maximum, as a hero starts the session. The maximum is typed.
   * @this {HeroSheet}
   */
  static async #onTrack(/** @type {PointerEvent} */ event, /** @type {HTMLElement} */ target) {
    const item = this.#item(target);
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
    await actor.setFlag(MODULE_ID, "lasting", { ...actor.getFlag(MODULE_ID, "lasting"), [String(target.dataset.track)]: 0 });
  }

  /**
   * Puts a Refresh token into an ability, or opens the window for how many.
   * @this {HeroSheet}
   */
  static async #onTakeToken(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    await takeToken(this.#item(target), boardAsked());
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
    await postCard(/** @type {any} */ (this.document), `<p>${esc(t("Talent.Used", { name: String(this.document.name), talent: String(target.dataset.talent), ability: String(item.name) }))}</p>`, { kind: "special" });
  }

  /** @this {HeroSheet} */
  static async #onTest(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const item = this.#item(target);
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
    await this.#changeList("buckets", (now) => {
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
    if (entry?.max) await this.#changeList("buckets", (now) => update("buckets", now, id, { value: entry.max }));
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
    await this.#item(target)?.sheet?.render(true);
  }

  /** The GM takes a found clue back off the hero. */
  /** @this {HeroSheet} */
  static async #onTakeClue(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    if (game.user?.isGM) await takeClue(this.#item(target));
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
    const item = this.#item(target);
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
    const item = this.#item(target);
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
    const item = this.#item(target);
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
    const id = handle?.classList?.contains("sots-handle") ? handle.closest("[data-item-id]")?.getAttribute("data-item-id") : null;
    const item = id ? /** @type {any} */ (this.document).items.get(id) : null;
    if (!item) {
      await super._onDragStart(event);
      return;
    }
    event.dataTransfer?.setData("text/plain", JSON.stringify(item.toDragData()));
  }

  /**
   * An ability dropped on a group joins it: one of the hero's own moves there
   * (and takes its place among the rows), one from a compendium or the
   * sidebar is added there. Anything else drops as Foundry drops it.
   * @override
   */
  async _onDropItem(event, item) {
    // what an optional rule brings takes that rule; what a hero has already may be moved about
    const barred = /** @type {any} */ (item).parent?.uuid === this.document.uuid ? null : barredBy(item);
    if (barred) {
      ui.notifications?.warn(game.i18n?.format("SOTS-EXTRAS.Options.Barred", { name: String(item.name), rule: game.i18n.localize(`SOTS-EXTRAS.Options.${barred}.Name`) }) ?? "", { console: false });
      return null;
    }
    if (isOrigin(item)) {
      // an origin dropped anywhere on the sheet becomes the hero's; an Ancestry asks how, once in play
      if (this.isEditable && /** @type {any} */ (item).parent?.uuid !== this.document.uuid) await dropOrigin(this.document, item);
      return null;
    }
    const onTalent = /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (event.target)?.closest?.("[data-talent-drop]"));
    if (onTalent && isAbilityItem(item, "talent")) {
      // a Talent item dropped on a Talent: the ability links to it and takes its name
      const owner = this.isEditable ? this.#item(onTalent) : null;
      const doc = /** @type {any} */ (item);
      // a link is read as the sheet draws, which cannot open a compendium: the world's copy is linked
      if (doc.inCompendium) {
        ui.notifications?.warn(t("Link.Compendium", { name: doc.name }), { console: false });
        return null;
      }
      const ref = doc.parent ? String(doc.getFlag(MODULE_ID, "source") ?? doc.uuid) : doc.uuid;
      const unlocks = [...(owner?.system.unlocks ?? [])];
      unlocks[0] = { ...unlocks[0], description: doc.name };
      if (owner) await owner.update({ [`flags.${MODULE_ID}.talent`]: ref, "system.unlocks": unlocks });
      return null;
    }
    const onCombat = /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (event.target)?.closest?.(".sots-grow-row[data-item-id]"));
    if (onCombat && isAbilityItem(item, "attack") && this.isEditable) {
      // an attack item dropped on a combat ability: the hero's weapon for it
      const key = abilityKey(this.#item(onCombat), MODULE_ID);
      const doc = /** @type {any} */ (item);
      if (!key) return null;
      if (doc.parent?.uuid === this.document.uuid) await doc.update({ "system.ability": key });
      else {
        await /** @type {any} */ (this.document).createEmbeddedDocuments("Item", [{ ...copyOf(doc, { ability: key }), name: doc.name }]);
      }
      return null;
    }
    if (/** @type {any} */ (item).type === CLUE) {
      // a world clue dropped on a hero: the GM gives it; a clue already on an actor drops as Foundry drops it
      if (/** @type {any} */ (item).parent) return super._onDropItem(event, item);
      if (game.user?.isGM) await giveClue(item, [this.document]);
      return null;
    }
    const box = /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (event.target)?.closest?.("[data-category]"));
    const doc = /** @type {any} */ (item);
    if (!box || doc.type !== box.dataset.type || !this.isEditable) return super._onDropItem(event, item);
    const actor = /** @type {any} */ (this.document);
    const category = String(box.dataset.category);
    const rows = actor.items.filter((/** @type {any} */ i) => i.type === doc.type && i.system.categoryId === category && i.id !== doc.id);
    if (doc.parent?.uuid === actor.uuid) {
      if (doc.system.categoryId !== category) await doc.update({ "system.categoryId": category, "sort": sortAfter(rows) });
      // a new hero's abilities arrive unsorted (all 0): number them as shown first, so a drop lands where it is dropped
      const shown = [...box.querySelectorAll("[data-item-id]")].map((el) => el.getAttribute("data-item-id"));
      const sorts = shown.map((id) => actor.items.get(id)?.sort ?? 0);
      if (new Set(sorts).size < sorts.length) {
        await actor.updateEmbeddedDocuments("Item", shown.map((id, i) => ({ _id: id, sort: (i + 1) * 100 })));
      }
      return super._onDropItem(event, item);
    }
    const data = doc.inCompendium ? /** @type {any} */ (game.items).fromCompendium(doc, { clearFolder: true }) : doc.toObject();
    foundry.utils.mergeObject(data, { sort: sortAfter(rows), system: { categoryId: category } });
    const [made] = await actor.createEmbeddedDocuments("Item", [data]);
    return made ?? null;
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
    await this.#changeList("allegiances", (now) => update("allegiances", now, id, change));
    if (change.pool < entry.pool) await sayFaction(this.document, entry, [{ uuid: String(this.document.uuid), path: `flags.${MODULE_ID}.sheet.allegiances`, was, now: list() }], { secret: Boolean(game.user?.isGM) && entry.side === "against" });
  }

  /**
   * The dashed bubble: a Favor or Grudge gained, or spent; a right-click adds one more.
   * @this {HeroSheet}
   */
  static async #onOwed(/** @type {PointerEvent} */ event, /** @type {HTMLElement} */ target) {
    const id = target.closest("[data-entry]")?.getAttribute("data-entry") ?? "";
    await this.#changeList("allegiances", (now) => {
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
  async #changeList(list, change) {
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
    await this.#changeList(list, (now) => add(list, now, foundry.utils.randomID()));
  }

  /**
   * Takes a line out of a list.
   * @this {HeroSheet}
   */
  static async #onRemoveEntry(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const list = /** @type {any} */ (target.closest("[data-list-name]")?.getAttribute("data-list-name"));
    const id = target.closest("[data-entry]")?.getAttribute("data-entry") ?? "";
    if (!isList(list)) return;
    await this.#changeList(list, (now) => remove(list, now, id));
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

  /**
   * A document dropped on Allegiances or Sorcerous Spheres becomes an entry
   * that keeps its link; anything else goes to the sheet's usual drop, so an
   * item dropped on the sheet (Gear) is added as the system adds it.
   * @override
   */
  async _onDrop(event) {
    const box = /** @type {HTMLElement} */ (event.target)?.closest?.("[data-list-name]");
    const list = /** @type {any} */ (box?.getAttribute("data-list-name"));
    const data = /** @type {any} */ (foundry.applications.ux.TextEditor.implementation.getDragEventData(event));
    if (data?.type === ENTRY_DRAG) {
      // a list row dragged by its grip, dropped on another row of the same list
      const target = /** @type {HTMLElement} */ (event.target)?.closest?.("[data-entry]")?.getAttribute("data-entry");
      if (!this.isEditable || data.actor !== this.document.uuid || data.list !== list || !target || !isList(list)) return;
      await this.#changeList(list, (now) => move(list, now, data.id, target));
      return;
    }
    // a page dropped on an ability's row: the page is what the ability does, shown on its hover
    const row = /** @type {HTMLElement | null} */ (/** @type {HTMLElement} */ (event.target)?.closest?.(".sots-row[data-item-id], .sots-grow-row[data-item-id], .sots-track[data-item-id]"));
    if (data?.type === "JournalEntryPage" && row) {
      const item = this.isEditable ? this.#item(row) : null;
      // the hover reads the page as the sheet draws, which cannot open a compendium
      if (String(data.uuid ?? "").startsWith("Compendium.")) ui.notifications?.warn(t("Link.Compendium", { name: String(item?.name ?? "") }), { console: false });
      else if (item && data.uuid) await item.setFlag(MODULE_ID, "ref", data.uuid);
      return;
    }
    if (data?.type === "JournalEntry" && /** @type {HTMLElement} */ (event.target)?.closest?.("[data-journal-drop]")) {
      if (this.isEditable && data.uuid) await /** @type {any} */ (this.document).setFlag(MODULE_ID, "journal", data.uuid);
      return;
    }
    const dropped = data?.type === "Item" && this.isEditable ? /** @type {any} */ (await foundry.utils.fromUuid(data.uuid)) : null;
    // a Sphere goes on the Spheres list wherever it is dropped, marked for what it affects
    const sphere = dropped?.type === "equipment" && dropped.system.categoryId === "sphere" ? { health: Boolean(dropped.system.fields?.health), morale: Boolean(dropped.system.fields?.morale) } : null;
    if (sphere && list !== "spheres") {
      await this.#changeList("spheres", (now) => add("spheres", now, foundry.utils.randomID(), { name: dropped.name, uuid: dropped.uuid, ...sphere }));
      return;
    }
    if (list !== "allegiances" && list !== "spheres" && list !== "languages") {
      await super._onDrop(event);
      return;
    }
    if (!this.isEditable) return;
    const doc = dropped ?? (data?.uuid ? /** @type {any} */ (await foundry.utils.fromUuid(data.uuid)) : null);
    if (!doc?.name) return;
    // dropped on a line already there: that line links to it, keeping its side and rating
    const onto = /** @type {HTMLElement} */ (event.target)?.closest?.("[data-entry]")?.getAttribute("data-entry");
    if (onto) {
      await this.#changeList(list, (now) => update(list, now, onto, { name: doc.name, uuid: doc.uuid, ...sphere }));
      return;
    }
    await this.#changeList(list, (now) => add(list, now, foundry.utils.randomID(), { name: doc.name, uuid: doc.uuid, ...sphere }));
  }

  /** What the hero's Sorcery hurts, for the Spheres box; null without an ability that has the choice. */
  #sorceryHurts() {
    const actor = /** @type {any} */ (this.document);
    const item = actor.items.find((/** @type {any} */ i) => {
      const r = roleOf(i, MODULE_ID);
      return r.choose && r.hurts.length > 1;
    });
    if (!item) return null;
    const picked = pickedTracks(item);
    return { id: item.id, free: freeNow(actor), tracks: TRACKS.map(({ key, name }) => ({ key, name, on: picked.length === 1 && picked[0] === key })) };
  }

  /** Health or Morale, picked with the first rank of Corruption. */
  /** @this {HeroSheet} */
  static async #onPickTrack(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    await this.#item(target)?.update({ [`flags.${MODULE_ID}.role.track`]: target.dataset.track });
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
      await this.#changeList(list, (now) => update(list, now, id, { [field]: !read(list, now).find((e) => e.id === id)?.[field] }));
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
    const list = el?.dataset?.list;
    const inPlay = effectField(/** @type {any} */ (this), el);
    if (inPlay) return inPlay;
    if (!list) return super._onChangeForm(formConfig, event);
    const actor = /** @type {any} */ (this.document);
    if (list === "profession") return typeProfession(actor, el.value);
    if (list === "groupName") {
      // a group of the hero's own, renamed: every ability in it follows
      const from = String(el.dataset.group ?? "");
      const to = el.value.trim();
      if (!to || to === from) return this.render();
      const moved = actor.items.filter((/** @type {any} */ i) => i.type === "investigativeAbility" && i.system.categoryId === from);
      // a group this user keeps folded stays folded under its new name
      const folded = foldedGroups();
      if (folded.includes(from)) await game.settings?.set(MODULE_ID, FOLDED, folded.map((g) => (g === from ? to : g)));
      return actor.updateEmbeddedDocuments("Item", moved.map((/** @type {any} */ i) => ({ "_id": i.id, "system.categoryId": to })));
    }
    // the hero's journal is the only home of these two: what is typed goes to its pages
    if (list === "description") return changePage(actor, "description", () => el.value);
    if (list === "corruption") {
      const n = Number(el.closest("[data-entry]")?.getAttribute("data-entry"));
      const text = el.value;
      return changePage(actor, "corruption", (html) => setLine(html, n, text));
    }
    const field = String(el.dataset.field ?? "");
    if (list === "ability") {
      // the X / Y after a row of circles: X the pool (or the track's mark), Y the rating (or its maximum)
      const item = this.#item(el);
      if (!item) return undefined;
      if (field === "name") return item.update({ name: el.value.trim() || item.name });
      const n = int(el.value);
      // the rules' own limit is kept as none of the ability's, so it follows them
      if (field === "cap") return item.update({ [`flags.${MODULE_ID}.cap`]: el.value.trim() === "" || n === rulesValues().investigativeCap ? null : Math.max(0, n) });
      if (field === "min") return game.user?.isGM ? item.update({ "system.min": Math.min(0, n) }) : undefined;
      return item.update({ system: field === "rating" ? { rating: n, pool: Math.min(Number(item.system.pool), n) } : { pool: n } });
    }
    if (list === "gear") {
      const item = actor.items.get(el.closest("[data-gear]")?.getAttribute("data-gear") ?? "");
      return item?.update({ name: el.value.trim() || t("NewGear") });
    }
    if (list === "partyPoolMax") {
      if (!game.user?.isGM) return undefined;
      const id = el.closest("[data-pool]")?.getAttribute("data-pool") ?? "";
      const max = whole(el.value);
      return changePartyPools((pools) => update("pools", pools, id, { max }));
    }
    if (list === "partyPool") {
      if (!game.user?.isGM) return undefined;
      const id = el.closest("[data-pool]")?.getAttribute("data-pool") ?? "";
      const name = el.value;
      return changePartyPools((pools) => update("pools", pools, id, { name }));
    }
    if (isList(list)) {
      const id = el.closest("[data-entry]")?.getAttribute("data-entry") ?? "";
      const value = el.type === "number" ? int(el.value) : el.value;
      // a faction the GM offers brings its page along
      const uuid = list === "allegiances" && field === "name" ? factionLink(String(value)) : "";
      return this.#changeList(/** @type {any} */ (list), (now) => update(/** @type {any} */ (list), now, id, { [field]: value, ...(uuid ? { uuid } : {}) }));
    }

    return undefined;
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
    // the open page: kept out of the frame's template, so turning to another redraws nothing
    for (const el of this.element.querySelectorAll('[data-group="primary"][data-tab]')) el.classList.toggle("active", el.getAttribute("data-tab") === this.tabGroups.primary);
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
      const button = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (event.target)?.closest?.(TYPED) ?? null);
      if (button && this.editing === "character") this.#willType(button);
    }, { capture: true });
    // Enter on a list's line keeps it and gives the next one
    this.element.addEventListener("keydown", (event) => {
      const input = /** @type {HTMLInputElement} */ (event.target);
      if (event.key !== "Enter" || event.isComposing || !input.matches?.("[data-entry] input[type=text], [data-gear] input[type=text]")) return;
      const button = /** @type {HTMLElement|null} */ (input.closest(".sots-list")?.querySelector(TYPED) ?? null);
      if (!button || this.editing !== "character") return;
      event.preventDefault();
      // leaving the field saves what it says
      input.blur();
      button.click();
    });
    // a list row's grip drags the entry within its list
    this.element.addEventListener("dragstart", (event) => {
      const handle = /** @type {HTMLElement} */ (event.target)?.closest?.(".sots-entry-handle");
      const row = handle?.closest("[data-entry]");
      const list = row?.closest("[data-list-name]")?.getAttribute("data-list-name");
      if (!row || !list || !event.dataTransfer) return;
      event.dataTransfer.setData("text/plain", JSON.stringify({ type: ENTRY_DRAG, list, id: row.getAttribute("data-entry"), actor: this.document.uuid }));
    });
    this.element.addEventListener("contextmenu", (event) => {
      const target = /** @type {HTMLElement} */ (event.target)?.closest?.("[data-action=pip], [data-action=track], [data-action=allegiance], [data-action=owed], [data-action=use]");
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
