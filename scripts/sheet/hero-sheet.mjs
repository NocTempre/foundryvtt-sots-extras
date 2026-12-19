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
import { CIRCLES, GENDERS, INVESTIGATIVE, TALENT_CIRCLE, TRACKS, bubbles, circles, clickValue, hitTracks, routeFrom, routed, talentIn, trackCircles } from "./layout.mjs";
import { ability, abilityKey, defaultRole, keysFor, roleOf } from "./abilities.mjs";
import { affliction, ails, isGear } from "./afflictions.mjs";
import { isWorn, spheresLent, usesOf, wear, wearable, withWorn } from "../rules/worn.mjs";
import { resistAffliction } from "../rules/ailments.mjs";
import { giveBack, recharge, sayUse, useUp } from "../rules/uses.mjs";
import { glyphsOf } from "../rules/curses.mjs";
import { callName, claimOwn, namesView } from "../rules/names.mjs";
import { addLine, changePage, heroPage, linesOf, makeJournal, removeLine, setLine } from "./hero-journal.mjs";
import { add, isList, move, read, remove, update } from "./lists.mjs";
import { groupAbilities, sortAfter } from "./groups.mjs";
import { addTokens, changePartyPools, partyPools } from "./pools.mjs";
import { RedrawsParts } from "./parts.mjs";
import { inTurn, KeepsTyping, saidOnly } from "./writes.mjs";
import { MODULE_ID, PACK } from "./pack.mjs";
import { rollDamage, rollTest, spendInvestigative } from "./rolls.mjs";
import { healWith } from "../rules/healing.mjs";
import { heroBands } from "../rules/band-watch.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { getTable, paletteColor, RULES_SETTING } from "../rules/table-store.mjs";
import { bandOf, edgesOf } from "../rules/bands.mjs";
import { spendAdvance, spendsOffered } from "./advance.mjs";
import { advancement, lifestyleLevels, wealthOf } from "./homes.mjs";
import { pointsFor, tally } from "./build.mjs";
import { startFrom, templates } from "./templates.mjs";
import { giveOrigin, isOrigin } from "./origin.mjs";
import { claimRefresh } from "../rules/refresh.mjs";
import { noteOf as pageNote, noteUnder, refNote } from "./notes.mjs";
import { PRESET } from "../gumshoe/preset.mjs";
import { copyOf, isAbilityItem, weaponOf } from "./ability-item.mjs";
import { abilityGroups, giveTableBlanks, groupColor } from "./ability-groups.mjs";
import { pickPortrait } from "./art-picker.mjs";
import { CLUE } from "../adventure/clue.mjs";
import { foundClues, giveClue, takeClue } from "../adventure/found.mjs";
import { byScene } from "../adventure/found-list.mjs";
import { adventures, sceneDocs } from "../adventure/scenes.mjs";
import { scaled, sizeForFont } from "./scale.mjs";

const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Sheet.${key}`, data) ?? key;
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
 * The colour of what an Ancestry grants a hero, which its dots take in place
 * of their group's: empty for every other ability.
 * @param {any} actor
 * @returns {(item: any, key: string) => string}
 */
export function grantedColors(actor) {
  const origin = actor.items.find(isOrigin);
  const granted = new Set(origin?.system.kind === "ancestry" ? origin.system.abilities : []);
  return (item, key) => ([key, item.getFlag(MODULE_ID, "source"), item._stats?.compendiumSource, item._stats?.duplicateSource].some((x) => x && granted.has(x)) ? paletteColor("ancestry") : "");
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

/**
 * @param {unknown} value
 * @param {number} length
 * @param {() => any} blank
 */
const padded = (value, length, blank) => Array.from({ length }, (_, i) => (Array.isArray(value) && value[i] != null ? value[i] : blank()));

/**
 * The system keeps the occupation as a personal detail item (slot -1) named
 * after the preset's label until it is typed; the sheet shows it blank then.
 * @param {any} actor
 * @returns {any}
 */
const occupation = (actor) => actor.items.find((/** @type {any} */ i) => i.type === "personalDetail" && i.system.slotIndex === -1);
const professionOf = (/** @type {any} */ actor) => {
  const name = occupation(actor)?.name ?? "";
  return name === PRESET.occupationLabel ? "" : name;
};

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
 * A scene's name for a found clue's heading: the adventure's Scene, else its number.
 * @param {string} book
 * @param {number|null} n
 */
function sceneTitle(book, n) {
  const f = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Found.${key}`, data) ?? key;
  if (n === null) return f("NoScene");
  const journal = adventures().find((/** @type {any} */ j) => String(j.getFlag(MODULE_ID, "adventure")) === book);
  const scene = journal ? sceneDocs(journal).find((/** @type {any} */ x) => Number(x.getFlag(MODULE_ID, "adventure")?.n) === n) : null;
  return scene ? String(scene.name) : f("Scene", { n: String(n) });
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
  const say = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Uses.${key}`, data) ?? key;
  return { left: u.left, spent: !u.ready, label: say(u.ready || !u.left ? "Left" : "LeftRests", { n: u.left, most: u.most }), recharge: u.used && (u.price || u.each) ? say("RechargeHint", { item: item.name, n: u.price || 1 }) : "" };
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

export class HeroSheet extends KeepsTyping(RedrawsParts(HandlebarsApplicationMixin(ActorSheetV2))) {
  /**
   * Wraps an action so a sheet the user may only view does nothing.
   * @param {(this: HeroSheet, event: PointerEvent, target: HTMLElement) => Promise<void>} fn
   * @returns {(this: HeroSheet, event: PointerEvent, target: HTMLElement) => Promise<void>}
   */
  static guard(fn) {
    return async function (event, target) {
      if (this.isEditable) await fn.call(this, event, target);
    };
  }

  /**
   * The window opens at a size that grows with core's Font Size, as its rem contents do.
   * @override
   */
  async _preFirstRender(context, options) {
    await super._preFirstRender(context, options);
    // a sheet closed in the mini view keeps its full size for when it leaves it
    const size = sizeForFont(this, options, 900, 1000, this.#big ?? this.position);
    if (size && this.#big) this.#big = size;
  }

  static DEFAULT_OPTIONS = {
    classes: ["sots-extras", "sots-hero"],
    position: { width: 900, height: 1000 },
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      pip: HeroSheet.guard(HeroSheet.#onPip),
      track: HeroSheet.guard(HeroSheet.#onTrack),
      test: HeroSheet.guard(HeroSheet.#onTest),
      damage: HeroSheet.guard(HeroSheet.#onDamage),
      openWeapon: HeroSheet.#onOpenWeapon,
      addAbilities: HeroSheet.guard(HeroSheet.#onAddAbilities),
      addAbility: HeroSheet.guard(HeroSheet.#onAddAbility),
      removeAbility: HeroSheet.guard(HeroSheet.#onRemoveAbility),
      mark: HeroSheet.guard(HeroSheet.#onMark),
      partyPool: HeroSheet.#onPartyPool,
      addPartyPool: HeroSheet.#onAddPartyPool,
      removePartyPool: HeroSheet.#onRemovePartyPool,
      allegiance: HeroSheet.guard(HeroSheet.#onAllegiance),
      owed: HeroSheet.guard(HeroSheet.#onOwed),
      addEntry: HeroSheet.guard(HeroSheet.#onAddEntry),
      removeEntry: HeroSheet.guard(HeroSheet.#onRemoveEntry),
      addCorruption: HeroSheet.guard(HeroSheet.#onAddCorruption),
      removeCorruption: HeroSheet.guard(HeroSheet.#onRemoveCorruption),
      addGear: HeroSheet.guard(HeroSheet.#onAddGear),
      removeGear: HeroSheet.guard(HeroSheet.#onRemoveGear),
      openLink: HeroSheet.#onOpenLink,
      portrait: HeroSheet.guard(HeroSheet.#onPortrait),
      clearLasting: HeroSheet.guard(HeroSheet.#onClearLasting),
      claimPool: HeroSheet.guard(HeroSheet.#onClaimPool),
      spendAdvance: HeroSheet.guard(HeroSheet.#onSpendAdvance),
      fold: HeroSheet.#onFold,
      bucket: HeroSheet.guard(HeroSheet.#onBucket),
      refillBucket: HeroSheet.guard(HeroSheet.#onRefillBucket),
      refillPartyPool: HeroSheet.#onRefillPartyPool,
      openClue: HeroSheet.#onOpenClue,
      takeClue: HeroSheet.#onTakeClue,
      openJournal: HeroSheet.#onOpenJournal,
      unlinkJournal: HeroSheet.guard(HeroSheet.#onUnlinkJournal),
      makeJournal: HeroSheet.guard(HeroSheet.#onMakeJournal),
      toggleLayout: HeroSheet.#onToggleLayout,
      toggleMini: HeroSheet.#onToggleMini,
      openImporter: HeroSheet.#onOpenImporter,
      openRules: HeroSheet.#onOpenRules,
      talent: HeroSheet.guard(HeroSheet.#onTalent),
      iconic: HeroSheet.guard(HeroSheet.#onIconic),
      openOrigin: HeroSheet.#onOpenOrigin,
      stage: HeroSheet.guard(HeroSheet.#onStage),
      takePoison: HeroSheet.guard(HeroSheet.#onTakePoison),
      resist: HeroSheet.#onResist,
      unsettle: HeroSheet.guard(HeroSheet.#onUnsettle),
      reload: HeroSheet.guard(HeroSheet.#onReload),
      wear: HeroSheet.guard(HeroSheet.#onWear),
      use: HeroSheet.guard(HeroSheet.#onUse),
      recharge: HeroSheet.guard(HeroSheet.#onRecharge),
      startFrom: HeroSheet.guard(HeroSheet.#onStartFrom),
      removeOrigin: HeroSheet.guard(HeroSheet.#onRemoveOrigin),
      callName: HeroSheet.guard(HeroSheet.#onCallName),
      claimOwn: HeroSheet.guard(HeroSheet.#onClaimOwn),
    },
  };

  /** The frame, then what it holds: a change redraws only the parts that show it (parts.mjs). */
  static PARTS = {
    sheet: { template: `modules/${MODULE_ID}/templates/hero-sheet.hbs`, scrollable: ["", ".sots-tabs-body"] },
    ...Object.fromEntries(["who", "tracks", "investigative", "general", "side", "buckets", "advance", "build", "gear", "spheres", "afflictions", "glyphs", "clues", "description", "corruption", "names", "journal"].map((id) => [id, { template: `modules/${MODULE_ID}/templates/hero-${id}.hbs` }])),
  };

  /** The page tabs under the sheet's fixed top; the full layout shows every page at once. */
  static TABS = {
    primary: {
      initial: "abilities",
      tabs: [
        { id: "abilities", label: "SOTS-EXTRAS.Sheet.Tab.abilities" },
        { id: "inventory", label: "SOTS-EXTRAS.Sheet.Tab.inventory" },
        { id: "journal", label: "SOTS-EXTRAS.Sheet.Tab.journal" },
      ],
    },
  };

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const actor = /** @type {any} */ (this.document);
    const byKey = abilitiesByKey(actor);
    const sheet = actor.getFlag(MODULE_ID, SHEET) ?? {};
    // the hero's origin item, a copy of a Profession or Ancestry the GM keeps (origin.mjs)
    const originItem = actor.items.find(isOrigin);
    // every ability the hero has, wherever it came from; Health and Morale are the tracks
    const placed = (/** @type {string} */ type) =>
      actor.items
        .filter((/** @type {any} */ i) => i.type === type && !i.system.linkToResource)
        .map((/** @type {any} */ item) => ({ id: item.id, name: item.name, category: String(item.system.categoryId ?? ""), sort: Number(item.sort ?? 0), key: abilityKey(item, MODULE_ID) || item.id, isNew: item.name === t("NewAbility"), item, ...numbers(item) }));
    // what an Ancestry grants stays in its own group, its dots in the Ancestry's colour
    const grantedOf = grantedColors(actor);
    const grantedColor = (/** @type {any} */ r) => grantedOf(r.item, r.key);
    // an ability with no reminder yet says where one comes from
    const unread = `<p class="sots-note-empty">${foundry.utils.escapeHTML(t("NoNote"))}</p>`;
    // an ability with no key plays no part in the rules: its tip says how to give it one
    const keyless = `<p class="sots-note-empty">${foundry.utils.escapeHTML(t("Role.Keyless"))}</p>`;
    const noteOf = (/** @type {any} */ r) => pageNote(r.item) ?? (r.key === r.id ? keyless : unread);
    const investigative = placed("investigativeAbility").map((r) => ({ ...r, notes: noteOf(r) }));
    const folded = new Set(foldedGroups());
    // the groups in the order the ability groups table keeps (the blank sheet's, until the GM changes it)
    const placedIn = /** @type {{group: string, printed: boolean, rows: any[]}[]} */ (groupAbilities(investigative, abilityGroups("investigative").map((g) => g.name)));
    // a hero with an Ancestry has a box for its own ability, empty until it is added or dropped in
    const ancestry = (originItem?.system.kind ?? sheet.origin) === "ancestry";
    if (ancestry && placedIn.every((g) => g.printed)) placedIn.push({ group: t("Ancestry"), printed: false, rows: [] });
    const groups = placedIn.map((g) => ({
      ...g,
      folded: folded.has(g.group),
      // a group of the hero's own (an Ancestry's) takes the palette's Ancestry colour
      color: groupColor(g.group) || (g.printed ? "" : paletteColor("ancestry")),
      type: "investigativeAbility",
      rows: g.rows.map(({ item, ...r }) => ({ ...r, color: grantedColor({ ...r, item }), attacks: roleOf(item, MODULE_ID).hurts.length > 0, circles: circles(CIRCLES.investigative, r.rating, r.pool) })),
    }));
    const generalItems = placed("generalAbility").map((r) => ({ ...r, category: "General" }));
    const general = /** @type {any[]} */ (groupAbilities(generalItems, ["General"])[0].rows).map(({ item, ...r }) => {
      // the Talent's name is the system's unlock, as the GM edits it; a linked Talent item gives its page
      const linked = talentOf(item);
      const name = talentIn(String(item.system.unlocks?.[0]?.description || ability(r.key)?.talent || ""), String(sheet.gender ?? ""));
      const role = roleOf(item, MODULE_ID);
      const combat = role.hurts.length > 0;
      const notes = noteOf({ ...r, item });
      // the Talent's circle: the rules' rank, else the rank the ability item keeps
      const at = Number(rulesValues().talentRank ?? item.system.unlocks?.[0]?.rating ?? TALENT_CIRCLE);
      const open = r.rating >= at;
      // what using it does depends on the ability
      const use = role.talentUse === "dodge" ? "card" : role.talentUse === "heal" ? "heal" : combat ? "attack" : "announce";
      const hint = open ? t(`Talent.${use}`) : t("Talent.At", { ability: r.name, n: String(at) });
      const talent = name ? { id: r.id, name, ability: r.name, tip: `${refNote(linked?.system?.ref) ?? noteUnder(item, name) ?? notes ?? ""}<p class="sots-talent-hint">${foundry.utils.escapeHTML(hint)}</p>`, open, use, usable: open && use !== "card", hint, label: `${name}: ${hint}` } : null;
      return {
        ...r,
        color: grantedColor({ ...r, item }),
        talent,
        combat,
        weapon: weaponLine(weaponOf(this.document, r.key)),
        notes,
        box: Boolean(sheet.boxes?.[r.key]),
        circles: circles(CIRCLES.general, r.rating, r.pool).map((c) => ({ ...c, talent: c.n === at ? talent : null })),
      };
    });
    const stats = actor.system.stats ?? {};
    const bands = heroBands(actor);
    // a stat that what is worn changes says what it comes to, beside the hero's own
    const worn = (/** @type {string} */ stat) => (withWorn(actor, stat) === Math.trunc(Number(stats[stat]) || 0) ? "" : t("WithGear", { n: withWorn(actor, stat) }));
    const lasting = /** @type {Record<string, number>} */ (actor.getFlag(MODULE_ID, "lasting") ?? {});
    const tracks = TRACKS.map(({ name, key, threshold, soak, soakLabel }) => {
      const item = byKey.get(key);
      const { rating, pool } = numbers(item);
      // the band the track sits in, once the band values are imported; nothing while unharmed
      const band = bands.find((b) => b.track === key);
      const status = band && band.band > 0 ? { name: band.name, penalty: band.penalty, out: band.band >= 3 } : null;
      const rest = Math.trunc(Number(lasting[key]) || 0);
      // a broken Morale is counted, once the rules say what it costs
      const breaks = key === "morale" && typeof rulesValues().brokenBonus === "number";
      // each circle shaded by the band it falls in, as the quick reference darkens its bands
      const edges = edgesOf(getTable(`${key}Bands`));
      const marked = trackCircles(pool, rating).map((c) => ({ ...c, band: edges ? bandOf(c.n, edges) : 0 }));
      return { name, key, id: item?.id ?? "", missing: !item, rating, pool, circles: marked, threshold, thresholdValue: stats[threshold] ?? 0, soak, soakLabel, soakValue: stats[soak] ?? 0, thresholdWorn: worn(threshold), soakWorn: worn(soak), status, lasting: rest > 0 ? rest : 0, noted: Boolean(status) || rest > 0 || breaks, breaks, broken: Math.trunc(Number(sheet.broken) || 0) };
    });
    // a hero with no abilities at all can take the sheet's; one who removed some chose to
    const missing = investigative.length || generalItems.length ? 0 : abilityGroups().flatMap((g) => g.abilities).length + tracks.filter((r) => r.missing).length;
    const colors = Object.fromEntries(["health", "morale", "wealth", "ally", "enemy", "ancestry", "talent"].map((k) => [k, paletteColor(k)]));
    return Object.assign(context, {
      actor,
      // the palette's colours as custom properties the sheet's styles read; a blank one keeps the ink
      colorStyle: Object.entries(colors)
        .filter(([, c]) => c)
        .map(([k, c]) => `--sots-extras-c-${k}: ${c};`)
        .join(" "),
      editable: this.isEditable,
      // nothing imported this user can read: the sheet says where its reminders and names come from
      unimported: !actor.items.some((/** @type {any} */ i) => pageNote(i)),
      sheet: {
        trueName: Boolean(sheet.trueName),
        genders: GENDERS.map((value) => ({ value, label: t(`Gender.${value}`), name: t(`Gender.${value}Name`), on: value === (sheet.gender === "m" ? "m" : "f") })),
        profession: professionOf(actor),
        // an Ancestry stands where the Profession is printed (the playtest Ancestry rules); an origin item decides it once there is one
        origin: ancestry ? "ancestry" : "profession",
        originItem: originItem ? { id: originItem.id, name: String(originItem.name) } : null,
        adjectives: sheet.adjectives ?? "",
        best: read("best", sheet.best),
        wealth: wealthOf(sheet.wealth),
        lifestyle: sheet.lifestyle ?? "",
        // the levels the GM named in the rules table; until then the line is typed
        levels: lifestyleLevels(getTable("lifestyle"), sheet.lifestyleLevel),
        lifestyleMarks: padded(sheet.lifestyleMarks, CIRCLES.lifestyle, () => false).map((on, i) => ({ on: Boolean(on), i })),
      },
      groups: { social: groups[0], sentinel: groups[1], thief: groups[2], sorcerer: groups[3], warrior: groups[4] },
      extraGroups: groups.slice(INVESTIGATIVE.length),
      general,
      tracks,
      // a line under the tracks naming their bands
      anyBand: tracks.some((r) => r.noted),
      // the colours the sheet marks things with, from the rules' palette and the ability groups
      colors: { general: groupColor("General") },
      gear: actor.items.filter(isGear).sort((/** @type {any} */ a, /** @type {any} */ b) => a.sort - b.sort).map((/** @type {any} */ i) => ({ id: i.id, name: i.name, uuid: i.uuid, unloaded: i.getFlag(MODULE_ID, "unloaded") === true, wearable: wearable(i) || isWorn(i), worn: isWorn(i), told: Boolean(isAbilityItem(i, "attack") || i.system.notes || Object.values(i.system.fields ?? {}).some(Boolean)), poison: i.system.categoryId === "poison", uses: usesView(i), iconic: Boolean(i.getFlag(MODULE_ID, "iconic")) })),
      afflictions: actor.items.filter(ails).map(affliction).map((/** @type {any} */ a) => ({
        ...a,
        resistLabel: a.resist ? t("Ails.Resist", { track: tracks.find((r) => r.key === a.resist.track)?.name ?? "", n: String(a.resist.difficulty) }) : "",
        lines: a.lines.map((/** @type {any} */ l) => ({ ...l, label: t(`Ails.Field.${l.field}`) })),
      })),
      glyphs: glyphsOf(actor),
      names: namesView(actor),
      iconicCount: actor.items.filter((/** @type {any} */ i) => isGear(i) && i.getFlag(MODULE_ID, "iconic")).length,
      spheres: read("spheres", sheet.spheres),
      // the ones gear opens while it is on; the gear line takes them off again
      lentSpheres: spheresLent(actor).map((s) => ({ ...s, hurts: tracks.find((r) => r.key === s.track)?.name ?? "" })),
      changes: read("changes", sheet.changes),
      build: this.isEditable ? this.#build(sheet) : null,
      advance: { ...advancement(sheet), spends: this.isEditable && spendsOffered() },
      missing,
      allegiances: read("allegiances", sheet.allegiances).map((a) => {
        const owed = a.side === "against" ? "Grudge" : "Favor";
        return { ...a, circles: circles(CIRCLES.allegiance, a.rating, a.pool), owedMany: a.unranked > 1, owedLabel: `${game.i18n?.localize(`SOTS-EXTRAS.Homes.${owed}`)}: ${a.unranked}`, owedHint: game.i18n?.localize(`SOTS-EXTRAS.Homes.${owed}Hint`) };
      }),
      isGM: Boolean(game.user?.isGM),
      partyPools: partyPools(),
      buckets: read("buckets", sheet.buckets),
      // the mini view: Health and Morale as the fight shows them, each trained ability's circles, the unlocked Talents
      mini: Boolean(minis()[actor.id]),
      fightTracks: tracks.filter((r) => !r.missing).map((r) => ({ key: r.key, name: r.name, pool: r.pool, bubbles: quickTrack(r.key, r.pool) })),
      miniAbilities: [...investigative, ...generalItems].filter((r) => r.rating > 0).map((r) => ({ id: r.id, name: r.name, color: grantedColor(r) || groupColor(r.category), circles: circles(r.rating, r.rating, r.pool) })),
      miniTalents: general.map((r) => r.talent).filter((x) => x?.open),
      clues: byScene(foundClues(actor).map((/** @type {any} */ i) => ({ id: i.id, name: String(i.name), text: String(i.system.text ?? ""), scene: i.system.scene ?? null, book: String(i.system.book ?? "") }))).map((g) => ({
        title: sceneTitle(g.clues[0].book, g.scene),
        clues: g.clues,
      })),
      ...(await this.#journalContext()),
    });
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
   * The right-click menu of an ability's name.
   * @returns {object[]}
   */
  #abilityMenu() {
    return [
      { label: "SOTS-EXTRAS.Sheet.Role.Menu", icon: '<i class="fa-solid fa-key"></i>', visible: () => this.isEditable, onClick: (/** @type {Event} */ _event, /** @type {HTMLElement} */ target) => this.#pickRole(target) },
      { label: "SOTS-EXTRAS.Sheet.Does.Menu", icon: '<i class="fa-solid fa-gears"></i>', visible: () => this.isEditable, onClick: (/** @type {Event} */ _event, /** @type {HTMLElement} */ target) => this.#editRole(target) },
    ];
  }

  /**
   * Asks which printed ability this one stands for, and keeps the answer as
   * the item's key: the key, never the name, is what the rules read.
   * @param {HTMLElement} target
   */
  async #pickRole(target) {
    const item = this.#item(target);
    if (!item) return;
    const esc = foundry.utils.escapeHTML;
    const now = abilityKey(item, MODULE_ID);
    // a key another of this hero's abilities holds is not offered: one ability per part
    const held = new Set(/** @type {any[]} */ (this.document.items.contents).filter((i) => i.id !== item.id).map((i) => abilityKey(i, MODULE_ID)));
    const options = [{ key: "", name: t("Role.None") }, ...keysFor(item.type).filter((a) => !held.has(a.key))].map((a) => `<option value="${esc(a.key)}" ${a.key === now ? "selected" : ""}>${esc(a.name)}</option>`).join("");
    const answer = await /** @type {any} */ (foundry.applications.api.DialogV2).input({
      window: { title: t("Role.Title", { name: item.name }) },
      content: `<div class="form-group"><label for="sots-role">${esc(t("Role.Label"))}</label><div class="form-fields"><select id="sots-role" name="key">${options}</select></div><p class="hint">${esc(t("Role.Hint"))}</p></div>`,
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
   * @param {HTMLElement} target
   */
  async #editRole(target) {
    const item = this.#item(target);
    if (!item) return;
    const esc = foundry.utils.escapeHTML;
    const role = roleOf(item, MODULE_ID);
    const general = item.type === "generalAbility";
    const check = (/** @type {string} */ name, /** @type {boolean} */ on, /** @type {string} */ label) => `<label class="checkbox"><input type="checkbox" name="${name}" ${on ? "checked" : ""}> ${esc(label)}</label>`;
    const select = (/** @type {string} */ name, /** @type {string} */ now, /** @type {string[]} */ values) => `<select name="${name}">${values.map((v) => `<option value="${v}" ${v === now ? "selected" : ""}>${esc(t(`Does.${name}.${v || "none"}`))}</option>`).join("")}</select>`;
    const row = (/** @type {string} */ label, /** @type {string} */ fields) => `<div class="form-group"><label>${esc(label)}</label><div class="form-fields">${fields}</div></div>`;
    // any ability may attack (a dragon's lore beside its breath); healing and Talents are General, Corruption Investigative
    const content = [
      row(t("Does.Attacks"), check("attacks", role.hurts.length > 0, t("Does.Yes"))),
      row(t("Does.Hurts"), select("hurts", role.hurts.length > 1 ? "either" : (role.hurts[0] ?? "health"), ["health", "morale", "either"])),
      row(t("Does.Dodgeable"), check("dodgeable", role.dodgeable, t("Does.Yes"))),
      ...(general ? [row(t("Does.HealsLabel"), select("heals", role.heals, ["", "health", "morale"])), row(t("Does.TalentLabel"), select("talentUse", role.talentUse, ["", "dodge", "heal"]))] : [row(t("Does.Corruption"), check("corruption", role.corruption, t("Does.Yes")))]),
      ...(role.choose ? [row(t("Does.TrackLabel"), select("track", role.track, ["", "health", "morale"]))] : []),
      row(t("Does.Drain"), `<input type="text" name="drain" value="${esc(role.drain.join(", "))}" placeholder="highest-general">`),
      row(t("Does.Tags"), `<input type="text" name="tags" value="${esc(role.tags.join(", "))}">`),
    ].join("");
    const answer = await /** @type {any} */ (foundry.applications.api.DialogV2).input({ window: { title: t("Does.Title", { name: item.name }) }, position: { width: 560 }, content: `${content}<p class="hint">${esc(t("Does.Hint"))}</p>` });
    if (!answer) return;
    const attack = { hurts: /** @type {("health"|"morale")[]} */ (answer.attacks ? ["health", "morale"].filter((k) => answer.hurts === k || answer.hurts === "either") : []), dodgeable: Boolean(answer.dodgeable), track: answer.track ?? role.track, ...routeFrom(answer) };
    const next = general ? { ...role, ...attack, heals: answer.heals, talentUse: answer.talentUse } : { ...role, ...attack, corruption: Boolean(answer.corruption) };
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
    await foundry.documents.ChatMessage.create(/** @type {any} */ ({
      speaker: foundry.documents.ChatMessage.getSpeaker({ actor: /** @type {any} */ (this.document) }),
      content: `<div class="sots-extras sots-pip-card"><p>${foundry.utils.escapeHTML(line)}</p></div>`,
    }));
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
    await actor.setFlag(MODULE_ID, "lasting", { ...(actor.getFlag(MODULE_ID, "lasting") ?? {}), [String(target.dataset.track)]: 0 });
  }

  /**
   * Refills General pools from a party pool, one token a point.
   * @this {HeroSheet}
   */
  static async #onClaimPool(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    await claimRefresh(this.document, target.closest("[data-pool]")?.getAttribute("data-pool") ?? "");
  }

  /** @this {HeroSheet} */
  /**
   * Uses an unlocked Talent: a combat Talent's attack (the card reaches more
   * foes), Bind Wounds' healing, or a card telling the table it was used.
   * @this {HeroSheet}
   * @param {PointerEvent} _event
   * @param {HTMLElement} target
   */
  static async #onTalent(_event, target) {
    const item = /** @type {any} */ (this.document).items.get(String(target.dataset.itemId));
    const use = String(target.dataset.use);
    if (!item) return;
    if (use === "attack") return void (await rollTest(item));
    if (use === "heal") return healWith(item);
    if (use !== "announce") return;
    const esc = (/** @type {string} */ v) => foundry.utils.escapeHTML(v);
    await foundry.documents.ChatMessage.create(/** @type {any} */ ({
      speaker: foundry.documents.ChatMessage.getSpeaker({ actor: /** @type {any} */ (this.document) }),
      content: `<div class="sots-extras sots-special-card"><p>${esc(t("Talent.Used", { name: String(this.document.name), talent: String(target.dataset.talent), ability: String(item.name) }))}</p></div>`,
    }));
  }

  /** @this {HeroSheet} */
  static async #onTest(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const item = this.#item(target);
    if (!item) return;
    if (item.type === "investigativeAbility") await spendInvestigative(item);
    else await rollTest(item);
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

  /** The sheet's size before it shrank to the mini view. */
  /** @type {{width: number, height: number}|null} */
  #big = null;

  /** Flips this user's hero sheets between page tabs and the full page. */
  static async #onToggleLayout() {
    await game.settings?.set(MODULE_ID, LAYOUT, fullSheet() ? "tabbed" : "full");
  }

  /** The header's layout switch, beside Foundry's own controls. */
  /** @override */
  _getHeaderControls() {
    const full = fullSheet();
    return [...super._getHeaderControls(), { icon: full ? "fa-solid fa-folder-open" : "fa-solid fa-scroll", label: full ? "SOTS-EXTRAS.Sheet.Layout.ToTabs" : "SOTS-EXTRAS.Sheet.Layout.ToFull", action: "toggleLayout" }];
  }

  /** Opens the importer, for the GM. */
  static async #onOpenImporter() {
    const { ImporterApp } = await import("../importer/importer.mjs");
    await (/** @type {any} */ (foundry).applications.instances.get("sots-extras-importer") ?? new ImporterApp()).render({ force: true });
  }

  /** Opens the rules values, where the GM types names and values by hand. */
  static async #onOpenRules() {
    const { RulesApp } = await import("../rules/rules.mjs");
    await new RulesApp().render({ force: true });
  }

  /** @this {HeroSheet} */
  static async #onDamage(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const item = this.#item(target);
    if (!item) return;
    // a click on an Investigative ability's name spends it, so its swords make the attack itself; a hit rolls the damage
    if (item.type === "investigativeAbility") return void (await rollTest(item));
    const role = roleOf(item, MODULE_ID);
    // the hero's weapon for this ability offers its damage modifier
    const weapon = weaponOf(this.document, abilityKey(item, MODULE_ID));
    await rollDamage({ actor: this.document, name: item.name, ability: abilityKey(item, MODULE_ID), modifier: Number(weapon?.system.damage.modifier ?? 0), tracks: hitTracks(role), dodgeable: role.dodgeable, ...routed(role) });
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
      content: `<p>${t("RemoveAbility", { name: foundry.utils.escapeHTML(item.name) })}</p>`,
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
    if (!item) return super._onDragStart(event);
    event.dataTransfer?.setData("text/plain", JSON.stringify(item.toDragData()));
  }

  /**
   * An ability dropped on a group joins it: one of the hero's own moves there
   * (and takes its place among the rows), one from a compendium or the
   * sidebar is added there. Anything else drops as Foundry drops it.
   * @override
   */
  async _onDropItem(event, item) {
    if (isOrigin(item)) {
      // an origin dropped anywhere on the sheet becomes the hero's, in place of any other
      if (this.isEditable && /** @type {any} */ (item).parent?.uuid !== this.document.uuid) await giveOrigin(this.document, item);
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
      unlocks[0] = { ...(unlocks[0] ?? {}), description: doc.name };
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
      if (doc.system.categoryId !== category) await doc.update({ "system.categoryId": category, sort: sortAfter(rows) });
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
    await this.#changeList("allegiances", (now) => update("allegiances", now, id, change));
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
  static async #onOpenOrigin() {
    await /** @type {any} */ (this.document).items.find(isOrigin)?.sheet?.render(true);
  }

  /** Takes the origin item off; the typed Profession or Ancestry line stays. */
  /**
   * The points a new hero is built from beside its ranks; null once it has
   * advanced, or while the rules say nothing of them.
   * @param {any} sheet the hero's flags
   */
  #build(sheet) {
    const { earned, advances } = advancement(sheet);
    if (earned || advances.length) return null;
    const items = /** @type {any[]} */ (/** @type {any} */ (this.document).items.contents);
    const of = (/** @type {(i: any) => boolean} */ keep) => items.filter(keep).map((i) => Number(i.system.rating) || 0);
    const sides = read("allegiances", sheet.allegiances);
    const ranks = {
      general: of((i) => i.type === "generalAbility" && !i.system.linkToResource),
      tracks: of((i) => i.type === "generalAbility" && i.system.linkToResource && TRACKS.some((x) => x.key === i.system.resourceId)),
      investigative: items.filter((i) => i.type === "investigativeAbility").map((i) => ({ group: ability(String(i.getFlag(MODULE_ID, "key") ?? ""))?.group ?? String(i.system.categoryId), rating: Number(i.system.rating) || 0 })),
      allies: sides.filter((a) => a.side === "for").map((a) => a.rating),
      enemies: sides.filter((a) => a.side === "against").map((a) => a.rating),
    };
    const seats = Math.max(1, game.users?.filter((u) => !u.isGM).length ?? 1);
    const players = Math.max(0, Math.trunc(Number(sheet.buildPlayers) || 0));
    const tiers = getTable("heroTiers").filter((r) => r.name).map((r) => ({ ...r, picked: r.name === sheet.tier }));
    const lines = tally(ranks, rulesValues(), pointsFor(getTable("buildPoints"), players || seats), tiers.find((r) => r.picked));
    const starts = templates().map((r) => r.name);
    if (!lines.length && !starts.length) return null;
    return { starts, lines: lines.map((l) => ({ ...l, over: l.have > l.of, label: game.i18n?.localize(`SOTS-EXTRAS.Homes.Build.${l.key}`) })), players: players || "", seats, tiers };
  }

  /** The hero's true name is called on, once an adventure. */
  /** @this {HeroSheet} */
  static async #onCallName() {
    await callName(this.document);
  }

  /** The tokens that gave go into a General pool. */
  /** @this {HeroSheet} */
  static async #onClaimOwn() {
    await claimOwn(this.document);
  }

  /** @this {HeroSheet} */
  static async #onRemoveOrigin() {
    await /** @type {any} */ (this.document).items.find(isOrigin)?.delete();
  }

  /** @this {HeroSheet} */
  static async #onRemoveGear(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const id = target.closest("[data-gear]")?.getAttribute("data-gear");
    if (id) await /** @type {any} */ (this.document).items.get(id)?.delete();
  }

  /** A disease a stage worse or better: a flag on the hero's copy. */
  /** @this {HeroSheet} */
  static async #onStage(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const item = /** @type {any} */ (this.document).items.get(target.closest("[data-gear]")?.getAttribute("data-gear") ?? "");
    if (!item) return;
    const { stage, stages } = affliction(item);
    await item.setFlag(MODULE_ID, "stage", Math.max(0, Math.min(stages, stage + Number(target.dataset.step))));
  }

  /** A carried poison is taken: it leaves the Gear list for what ails the hero. */
  /** @this {HeroSheet} */
  static async #onTakePoison(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    await /** @type {any} */ (this.document).items.get(target.closest("[data-gear]")?.getAttribute("data-gear") ?? "")?.setFlag(MODULE_ID, "taken", true);
  }

  /** A new hero starts from the template picked beside the button. */
  /** @this {HeroSheet} */
  static async #onStartFrom(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const pick = /** @type {HTMLSelectElement|null} */ (target.parentElement?.querySelector("select") ?? null);
    if (pick?.value) await startFrom(this.document, pick.value);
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
    if (!u) return;
    if (refill(event)) return void (await giveBack(item));
    if (!u.ready) return void ui.notifications?.info(game.i18n?.format(`SOTS-EXTRAS.Uses.${u.left ? "Rests" : "Spent"}`, { item: item.name }) ?? "");
    await useUp(item);
    await sayUse(item);
  }

  /** Refresh tokens recharge it. */
  /** @this {HeroSheet} */
  static async #onRecharge(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    await recharge(/** @type {any} */ (this.document).items.get(target.closest("[data-gear]")?.getAttribute("data-gear") ?? ""));
  }

  /** A weapon that was shot is loaded again. */
  /** @this {HeroSheet} */
  static async #onReload(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    await /** @type {any} */ (this.document).items.get(target.closest("[data-gear]")?.getAttribute("data-gear") ?? "")?.unsetFlag(MODULE_ID, "unloaded");
  }

  /** The Health or Morale test that resists a disease or a poison, its Difficulty filled in. */
  /** @this {HeroSheet} */
  static async #onResist(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const track = /** @type {any} */ (this.document).items.find((/** @type {any} */ i) => i.system?.linkToResource && i.system?.resourceId === target.dataset.track);
    const ail = /** @type {any} */ (this.document).items.get(target.closest("[data-gear]")?.getAttribute("data-gear") ?? "");
    if (track && ail) await resistAffliction(ail, track, Number(target.dataset.difficulty));
  }

  /** A poison's effect is taken back: it is as it was before its test. */
  /** @this {HeroSheet} */
  static async #onUnsettle(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    await /** @type {any} */ (this.document).items.get(target.closest("[data-gear]")?.getAttribute("data-gear") ?? "")?.unsetFlag(MODULE_ID, "effect");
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
      return this.#changeList(list, (now) => move(list, now, data.id, target));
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
    if (sphere && list !== "spheres") return this.#changeList("spheres", (now) => add("spheres", now, foundry.utils.randomID(), { name: dropped.name, uuid: dropped.uuid, ...sphere }));
    if (list !== "allegiances" && list !== "spheres") return super._onDrop(event);
    if (!this.isEditable) return;
    const doc = dropped ?? (data?.uuid ? /** @type {any} */ (await foundry.utils.fromUuid(data.uuid)) : null);
    if (!doc?.name) return;
    // dropped on a line already there: that line links to it, keeping its side and rating
    const onto = /** @type {HTMLElement} */ (event.target)?.closest?.("[data-entry]")?.getAttribute("data-entry");
    if (onto) return this.#changeList(list, (now) => update(list, now, onto, { name: doc.name, uuid: doc.uuid, ...sphere }));
    await this.#changeList(list, (now) => add(list, now, foundry.utils.randomID(), { name: doc.name, uuid: doc.uuid, ...sphere }));
  }

  /** A flag-only mark: a best-thing circle, a Sphere's Health or Morale, a Lifestyle circle, a General ability's box. */
  /** @this {HeroSheet} */
  static async #onMark(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const actor = /** @type {any} */ (this.document);
    const sheet = foundry.utils.deepClone(actor.getFlag(MODULE_ID, SHEET) ?? {});
    const { kind, i, key } = target.dataset;
    const index = Number(i);
    if (kind === "best" || kind === "health" || kind === "morale") {
      const list = kind === "best" ? "best" : "spheres";
      const field = kind === "best" ? "mark" : kind;
      const id = target.closest("[data-entry]")?.getAttribute("data-entry") ?? "";
      const entry = /** @type {any} */ (read(list, sheet[list]).find((e) => e.id === id));
      if (!entry) return;
      return this.#changeList(list, (now) => update(list, now, id, { [field]: !read(list, now).find((e) => e.id === id)?.[field] }));
    } else if (kind === "lifestyle") {
      sheet.lifestyleMarks = padded(sheet.lifestyleMarks, CIRCLES.lifestyle, () => false);
      sheet.lifestyleMarks[index] = !sheet.lifestyleMarks[index];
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

  /** @this {HeroSheet} */
  static async #onPortrait() {
    if (this.isEditable) await pickPortrait(this.document);
  }

  /** @override */
  _processFormData(event, form, formData) {
    return saidOnly(this.document, form, super._processFormData(event, form, formData));
  }

  /**
   * Text fields of the flag arrays need their whole array written back.
   * @override
   */
  async _onChangeForm(formConfig, event) {
    if (!this.isEditable) return;
    const el = /** @type {HTMLInputElement} */ (event.target);
    const list = el?.dataset?.list;
    if (!list) return super._onChangeForm(formConfig, event);
    const actor = /** @type {any} */ (this.document);
    if (list === "profession") {
      const item = occupation(actor);
      const name = el.value.trim() || PRESET.occupationLabel;
      if (item) return item.update({ name });
      return actor.createEmbeddedDocuments("Item", [{ type: "personalDetail", name, system: { slotIndex: -1 } }]);
    }
    if (list === "groupName") {
      // a group of the hero's own, renamed: every ability in it follows
      const from = String(el.dataset.group ?? "");
      const to = el.value.trim();
      if (!to || to === from) return this.render();
      const moved = actor.items.filter((/** @type {any} */ i) => i.type === "investigativeAbility" && i.system.categoryId === from);
      // a group this user keeps folded stays folded under its new name
      const folded = foldedGroups();
      if (folded.includes(from)) await game.settings?.set(MODULE_ID, FOLDED, folded.map((g) => (g === from ? to : g)));
      return actor.updateEmbeddedDocuments("Item", moved.map((/** @type {any} */ i) => ({ _id: i.id, "system.categoryId": to })));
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
      if (!item) return;
      const n = Math.trunc(Number(el.value) || 0);
      return item.update({ system: field === "rating" ? { rating: n, pool: Math.min(Number(item.system.pool), n) } : { pool: n } });
    }
    if (list === "gear") {
      const item = actor.items.get(el.closest("[data-gear]")?.getAttribute("data-gear") ?? "");
      return item?.update({ name: el.value.trim() || t("NewGear") });
    }
    if (list === "partyPoolMax") {
      if (!game.user?.isGM) return;
      const id = el.closest("[data-pool]")?.getAttribute("data-pool") ?? "";
      const max = Math.max(0, Math.trunc(Number(el.value) || 0));
      return changePartyPools((pools) => update("pools", pools, id, { max }));
    }
    if (list === "partyPool") {
      if (!game.user?.isGM) return;
      const id = el.closest("[data-pool]")?.getAttribute("data-pool") ?? "";
      const name = el.value;
      return changePartyPools((pools) => update("pools", pools, id, { name }));
    }
    if (isList(list)) {
      const id = el.closest("[data-entry]")?.getAttribute("data-entry") ?? "";
      const value = el.type === "number" ? Math.trunc(Number(el.value) || 0) : el.value;
      return this.#changeList(/** @type {any} */ (list), (now) => update(/** @type {any} */ (list), now, id, { [field]: value }));
    }
  }

  /**
   * A journal changed, in Foundry's own window or on another seat: the open sheets of its hero show it.
   * @param {any} entry
   */
  static showJournal(entry) {
    for (const app of foundry.applications.instances.values()) if (app instanceof HeroSheet && app.rendered && /** @type {any} */ (app.document).getFlag(MODULE_ID, "journal") === entry?.uuid) void app.render();
  }

  /** The party pools move often and from other seats: every open sheet shows them as they are. */
  static showPartyPools() {
    for (const app of foundry.applications.instances.values()) if (app instanceof HeroSheet && app.rendered) void app.render();
  }

  /**
   * Right-click refills a row of circles: Foundry's actions answer left clicks
   * only, so right-clicks on circles are sent to the same handlers.
   * @override
   */
  async _onRender(context, options) {
    await super._onRender(context, options);
    this.element.classList.toggle("is-full", fullSheet());
    // the open page: kept out of the frame's template, so turning to another redraws nothing
    for (const el of this.element.querySelectorAll('[data-group="primary"][data-tab]')) el.classList.toggle("active", el.getAttribute("data-tab") === this.tabGroups.primary);
    const mini = Boolean(/** @type {any} */ (context).mini);
    this.element.classList.toggle("is-mini", mini);
    // the mini view shrinks the window to fit; leaving it gives the old size back
    if (mini && !this.#big) {
      this.#big = { width: Number(this.position.width), height: Number(this.position.height) };
      this.setPosition({ width: scaled(380), height: "auto" });
    } else if (!mini && this.#big) {
      this.setPosition(this.#big);
      this.#big = null;
    }
    // the window element outlives each render: bind once
    if (!options.isFirstRender) return;
    // an ability name's right-click menu: the part it plays in the rules
    this._createContextMenu(() => this.#abilityMenu(), "[data-item-id] > .sots-name", { hookName: "getSotsAbilityContextOptions", parentClassHooks: false, fixed: true, jQuery: false });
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
Hooks.on("updateSetting", (/** @type {any} */ setting) => {
  if (setting.key !== `${MODULE_ID}.${RULES_SETTING}`) return;
  for (const app of foundry.applications.instances.values()) if (app instanceof HeroSheet && app.rendered) void app.render();
});
