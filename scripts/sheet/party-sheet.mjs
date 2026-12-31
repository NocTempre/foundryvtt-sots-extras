/**
 * The Party sheet: GUMSHOE's own Party actor laid out as the book's group
 * tracker (core p. 366), every ability down the side in the table's groups and
 * a hero to a column, their points as pips. A row nobody covers is shaded.
 * The heroes' sheets hold the numbers: a click opens them.
 * Under it stand the abilities the GM adds for one adventure (temporary.mjs).
 * A second tab has the same grid for the factions (party-factions.mjs), a third
 * the party's pools on the Party that plays (party-pools.mjs), and a fourth the
 * sanctum, while its optional rule is on (party-sanctum.mjs).
 */
import { groupColor, groupOf, abilityGroups } from "./ability-groups.mjs";
import { abilityKey } from "./abilities.mjs";
import { boardHead } from "./board-parts.mjs";
import { TRACKS } from "./layout.mjs";
import { dropHint, holdHeight, WithPen } from "../frame.mjs";
import { MODULE_ID } from "./pack.mjs";
import { pickPortrait, pickScene, SCENE } from "./art-picker.mjs";
import { rollTest, spendInvestigative } from "./rolls.mjs";
import { pipsHtml } from "./pips.mjs";
import { addFaction, dropFaction, factionsContext, FACTION_DRAG, moveFaction, onStepPoint } from "./party-factions.mjs";
import { addPool, movePool, onPools, POOL_DRAG, poolsContext, typePool } from "./party-pools.mjs";
import { claimSanctum, dropPlace, floorPlan, giveUpSanctum, moveSanctum, putPoints, sanctumContext, SANCTUM_DRAG, setGuest, setHere, stepPoints } from "./party-sanctum.mjs";
import { optionOn } from "../rules/option-on.mjs";
import { askSanctum } from "../rules/sanctum.mjs";
import { add, read, remove, update } from "./lists.mjs";
import { grantedColors } from "./hero-view.mjs";
import { followTemporary, groupPick, leftOf, TEMPORARY, temporaryOf } from "./temporary.mjs";
import { makeParty, partyActor } from "../party.mjs";
import { CLUE } from "../adventure/clue.mjs";
import { STAGE } from "../dashboard/table-record.mjs";
import { CUSTOM } from "../pick-math.mjs";
import { onRules, paletteColor } from "../rules/table-store.mjs";
import { inTurn, KeepsTyping } from "./writes.mjs";
import { whole } from "../numbers.mjs";
import { esc, words } from "../text.mjs";
import { LOCK_EVENT, lockHtml } from "../locks.mjs";
import { closestTo } from "../find.mjs";
import { SOON } from "../soon.mjs";
import { opensAt, sizeForFont } from "../window-size.mjs";
import { RedrawsParts } from "./parts.mjs";

const locks = words("Lock.Why");

const { HandlebarsApplicationMixin } = foundry.applications.api;
const { ActorSheetV2 } = foundry.applications.sheets;

const LOCK = "partyLocked";

/** The sheet of the Party actor. */
export class PartySheet extends WithPen(KeepsTyping(RedrawsParts(HandlebarsApplicationMixin(ActorSheetV2))), "toggleLock") {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    classes: ["sots-extras", "sots-frame", "sots-party"],
    position: opensAt("page", "full"),
    window: { resizable: true },
    form: { submitOnChange: true },
    actions: {
      openHero: PartySheet.#onOpenHero,
      useAbility: PartySheet.#onUseAbility,
      dropHero: PartySheet.#onDropHero,
      portrait: PartySheet.#onPortrait,
      scene: PartySheet.#onScene,
      dropScene: PartySheet.#onDropScene,
      toggleLock: PartySheet.#onToggleLock,
      addTemporary: PartySheet.#onAddTemporary,
      removeTemporary: PartySheet.#onRemoveTemporary,
      stepPoint: { handler: onStepPoint, buttons: [0, 2] },
      openFaction: PartySheet.#onOpenFaction,
      dropFaction: PartySheet.#onDropFaction,
      pools: { handler: PartySheet.#onPools, buttons: [0, 2] },
      addPool: PartySheet.#onAddPool,
      idleHero: PartySheet.#onIdleHero,
      claimSanctum: PartySheet.#onSanctum,
      putPoints: PartySheet.#onSanctum,
      moveSanctum: PartySheet.#onSanctum,
      dropPlace: PartySheet.#onSanctum,
      giveUpSanctum: PartySheet.#onSanctum,
      openSanctum: PartySheet.#onSanctum,
      dropGuest: PartySheet.#onSanctum,
      stepSanctum: { handler: PartySheet.#onSanctum, buttons: [0, 2] },
      floorPlan: { handler: PartySheet.#onSanctum, buttons: [0, 2] },
    },
  });

  static FRAMED = false;

  static PARTS = {
    top: { template: `modules/${MODULE_ID}/templates/party-top.hbs` },
    sheet: { template: `modules/${MODULE_ID}/templates/party-sheet.hbs`, scrollable: [""] },
    factions: { template: `modules/${MODULE_ID}/templates/party-factions.hbs`, scrollable: [""] },
    pools: { template: `modules/${MODULE_ID}/templates/party-pools.hbs`, scrollable: [""] },
    sanctum: { template: `modules/${MODULE_ID}/templates/party-sanctum.hbs`, scrollable: [""] },
  };

  static TABS = {
    primary: {
      initial: "abilities",
      tabs: [
        { id: "abilities", label: "SOTS-EXTRAS.Party.Tab.abilities" },
        { id: "factions", label: "SOTS-EXTRAS.Party.Tab.factions" },
        { id: "pools", label: "SOTS-EXTRAS.Party.Tab.pools" },
        { id: "sanctum", label: "SOTS-EXTRAS.Party.Tab.sanctum" },
      ],
    },
  };

  /** @type {any[]} the heroes whose changes redraw this sheet */
  #followed = [];

  /** The Abilities tab's height while another, as tall as its rows, is open; 0 otherwise. */
  #height = 0;

  /** The temporary ability whose Custom group waits for its name. */
  #custom = "";

  /** @type {Map<string, string>} the locked fields of temporary abilities the GM changes by hand, by id and field, and what each held before */
  #forced = new Map();

  /** The temporary ability or pool just added, until it is drawn. */
  #added = "";
  /** The sanctum this seat has open, by id; none for the first. */
  #sanctum = "";

  /** @type {Set<string>} heroes left out of the scene without a fight, by id */
  #idle = new Set();

  /** The tabs this Party goes without: the pools are the one's that plays, and the sanctum is an optional rule. */
  get #without() {
    return [...(partyActor() === this.document ? [] : ["pools"]), ...(optionOn("sanctum") ? [] : ["sanctum"])];
  }

  get locked() {
    return Boolean(/** @type {any} */ (this.document).getFlag(MODULE_ID, LOCK));
  }

  /** @override */
  get title() {
    return this.document.name;
  }

  /** What its title bar shows (scripts/bar.mjs): a party has no body of its own, so its bar has room for a scene. */
  get bar() {
    const { name, img } = /** @type {any} */ (this.document);
    return { name, img, typed: this.editing, pick: this.editing ? "portrait" : "", scene: this.#scene };
  }

  /** The picture across its title bar, "" while there is none. */
  get #scene() {
    return String(/** @type {any} */ (this.document).getFlag(MODULE_ID, SCENE) ?? "");
  }

  /** Foundry's menu, with the scene's own rows for whoever may edit the party. */
  _getHeaderControls() {
    const row = (/** @type {string} */ action, /** @type {string} */ icon, /** @type {string} */ key) => ({ action, icon, label: `SOTS-EXTRAS.Party.${key}` });
    const own = [row("scene", "fa-solid fa-panorama", "Scene"), ...(this.#scene ? [row("dropScene", "fa-solid fa-xmark", "DropScene")] : [])];
    return [...super._getHeaderControls(), ...(this.isEditable ? own : [])];
  }

  /** @this {PartySheet} */
  static async #onScene() {
    if (!this.isEditable) return;
    await pickScene(this.document, async (path) => {
      await /** @type {any} */ (this.document).setFlag(MODULE_ID, SCENE, path);
      void this.render({ window: { controls: true } });
    });
  }

  /** @this {PartySheet} */
  static async #onDropScene() {
    if (!this.isEditable) return;
    await /** @type {any} */ (this.document).unsetFlag(MODULE_ID, SCENE);
    void this.render({ window: { controls: true } });
  }

  /** Whether what shapes the party shows: unlocked, for whoever may change it. */
  get editing() {
    return this.isEditable && !this.locked;
  }

  /** @returns {any[]} */
  get #heroes() {
    return /** @type {any} */ (this.document).system.getActors();
  }

  /** @override */
  async _preFirstRender(context, options) {
    await super._preFirstRender(context, options);
    const { height } = sizeForFont(this, options, opensAt("page", "full")) ?? { height: this.#height || this.position.height };
    // opened on another tab it takes their height at once: Foundry sizes a new window after its first _onRender
    const short = this.tabGroups.primary !== "abilities";
    this.#height = short ? Number(height) : 0;
    if (short) options.position = { ...options.position, height: "auto" };
  }

  /** @override */
  async _prepareContext(options) {
    const context = await super._prepareContext(options);
    const heroes = this.#heroes;
    const tracks = new Set(TRACKS.map((x) => x.key));
    const seen = new Set();
    const items = heroes.map((h) => /** @type {any[]} */ (h.items.contents).filter((i) => i.type.endsWith("Ability") && !i.system.linkToResource && !temporaryOf(i)));
    const colors = heroes.map((h) => grantedColors(h));
    /** One ability's row: the table's by its key, a hero's own by its name; the dots as on the hero's sheet. */
    const line = (/** @type {string} */ name, /** @type {boolean} */ investigative, /** @type {(item: any) => boolean} */ is) => {
      const cells = items.map((list, n) => {
        const item = list.find(is);
        if (item) seen.add(item);
        const [rating, pool] = [whole(item?.system.rating), whole(item?.system.pool)];
        return { hero: heroes[n].id, item: item?.id, name: item?.name, by: heroes[n].name, own: Boolean(item?.isOwner), rating, pool, pips: pipsHtml({ rating, pool, color: item && colors[n]?.(item, abilityKey(item, MODULE_ID)), label: name }) };
      });
      return { name, cells, none: investigative && cells.every((c) => !c.rating) };
    };
    const groups = [...abilityGroups("investigative"), ...abilityGroups("general")].map((g) => {
      const investigative = g.kind === "investigative";
      return { name: g.name, color: g.color, own: false, investigative, rows: g.abilities.filter((a) => !tracks.has(a.key)).map((a) => line(a.name, investigative, (i) => abilityKey(i, MODULE_ID) === a.key)) };
    });
    // what a hero has beside the table's stands last in its own group, an Ancestry's or one made up after the table's
    for (const item of items.flat()) {
      if (seen.has(item)) continue;
      const investigative = item.type === "investigativeAbility";
      const name = groupOf(item);
      let group = groups.find((g) => g.name === name && g.investigative === investigative);
      if (!group && investigative && name) {
        group = { name, color: paletteColor("ancestry"), own: true, investigative, rows: [] };
        groups.splice(groups.findLastIndex((g) => g.investigative) + 1, 0, group);
      }
      group ??= groups.findLast((g) => g.investigative === investigative);
      group?.rows.push(line(item.name, investigative, (i) => i.type === item.type && i.name === item.name && !abilityGroups().some((g) => g.abilities.some((a) => a.key && a.key === abilityKey(i, MODULE_ID)))));
    }
    // what the GM adds for one adventure, on the party that plays
    const plays = partyActor() === this.document;
    const temporary = (plays ? this.#temporary : []).map((e) => {
      const cells = heroes.map((h) => {
        const item = h.items.find((/** @type {any} */ i) => temporaryOf(i) === e.id);
        const [rating, pool] = [whole(item?.system.rating), whole(item?.system.pool)];
        return { hero: h.id, item: item?.id, by: h.name, own: Boolean(item?.isOwner), rating, pool, pips: pipsHtml({ rating, pool, label: e.name }) };
      });
      const taken = cells.some((c) => c.rating);
      return { ...e, cells, taken, left: leftOf(e), color: groupColor(e.group), pick: lockHtml(groupPick({ group: e.group, field: 'data-field="group"', own: 'data-field="own"', custom: this.#custom === e.id, label: game.i18n?.localize("SOTS-EXTRAS.Temporary.Group") ?? "" }), taken ? locks("ranksTaken") : "", { open: this.#forced.has(`${e.id} group`) }), own: e.each ? locks("each") : "", ranksOpen: this.#forced.has(`${e.id} ranks`) };
    });
    return Object.assign(context, {
      temporary,
      temporaries: heroes.length > 0 && plays && (temporary.length > 0 || (this.isEditable && !this.locked)),
      span: heroes.length + 1,
      actor: this.document,
      heroes: heroes.map((h) => ({ id: h.id, name: h.name, img: h.img })),
      groups: heroes.length ? groups.filter((g) => g.rows.length) : [],
      shapes: this.editing,
      factions: await factionsContext(heroes, this.editing),
      pools: plays ? poolsContext(heroes, this.#idle, this.editing) : null,
      sanctum: optionOn("sanctum") ? { ...sanctumContext(this.document, heroes, this.editing, this.#sanctum), editable: this.isEditable } : null,
    });
  }

  /** @override */
  _configureRenderParts(options) {
    const parts = super._configureRenderParts(options);
    for (const id of this.#without) Reflect.deleteProperty(parts, id);
    return parts;
  }

  /** @override */
  _prepareTabs(group) {
    const without = this.#without;
    if (without.includes(String(this.tabGroups[group]))) this.tabGroups[group] = "abilities";
    const tabs = super._prepareTabs(group);
    for (const id of without) Reflect.deleteProperty(tabs, id);
    return tabs;
  }

  /** @override */
  changeTab(tab, group, options) {
    super.changeTab(tab, group, options);
    this.#fit();
  }

  /** Makes the window as tall as what is on any other tab than the abilities while that is open, and as it was when it is not. */
  #fit() {
    const short = this.tabGroups.primary !== "abilities";
    if (short === Boolean(this.#height)) return;
    const height = this.#height || "auto";
    this.#height = short ? Number(this.position.height) || this.element.offsetHeight : 0;
    this.setPosition({ height });
    // a tab opens without a draw, and the next one would cut the window under what it scrolls to
    holdHeight(this, this.element);
  }

  /** @returns {import("./lists.mjs").Temporary[]} */
  get #temporary() {
    return read(TEMPORARY, /** @type {any} */ (this.document).getFlag(MODULE_ID, TEMPORARY));
  }

  /** @override */
  async _onFirstRender(context, options) {
    await super._onFirstRender(context, options);
    this.element.addEventListener("change", (event) => {
      const input = /** @type {HTMLInputElement} */ (event.target);
      if (input.dataset.addFaction) {
        void addFaction(input);
        return;
      }
      if (input.dataset.poolField) {
        void typePool(input);
        return;
      }
      if (input.dataset.hall === "here") {
        if (this.isEditable) void setHere(this.document, this.#sanctum, input.value, input.checked);
        return;
      }
      if (input.dataset.hall === "name") {
        if (this.editing && input.value.trim()) void askSanctum(this.document, "set", { id: input.dataset.sanctum, set: { name: input.value } });
        return;
      }
      const id = input.closest("[data-temporary]")?.getAttribute("data-temporary");
      const field = input.dataset.field;
      if (!id || !field) return;
      // Custom waits for its name
      this.#custom = field === "group" && input.value === CUSTOM ? id : "";
      if (this.#custom) {
        /** @type {HTMLElement|null} */ (input.parentElement?.querySelector(".sots-pick-own"))?.focus();
        return;
      }
      if (field !== "own") void this.#changeTemporary(id, { [field]: input.value });
      else if (input.value.trim()) void this.#changeTemporary(id, { group: input.value.trim() });
    });
    this.element.addEventListener(LOCK_EVENT, (/** @type {any} */ event) => {
      const id = event.target.closest("[data-temporary]")?.dataset.temporary;
      const entry = /** @type {any} */ (this.#temporary.find((e) => e.id === id));
      const field = event.target.querySelector("[data-field]")?.dataset.field;
      if (!entry || !field) return;
      const key = `${id} ${field}`;
      const was = this.#forced.get(key);
      if (event.detail.open) this.#forced.set(key, String(entry[field]));
      else this.#forced.delete(key);
      if (!event.detail.open && was !== undefined && was !== String(entry[field])) void this.#changeTemporary(id, { [field]: was });
    });
    this.element.addEventListener("dragstart", (event) => {
      const handle = closestTo(event.target, ".sots-handle");
      for (const [what, type] of [["faction", FACTION_DRAG], ["pool", POOL_DRAG], ["sanctum", SANCTUM_DRAG]]) {
        const id = handle?.closest(`[data-${what}]`)?.getAttribute(`data-${what}`);
        if (id) event.dataTransfer?.setData("text/plain", JSON.stringify({ type, id }));
      }
    });
  }

  /**
   * A faction dragged onto another takes its place in the adventure's list, and a pool among the party's.
   * @override
   */
  async _onDrop(event) {
    const data = /** @type {any} */ (foundry.applications.ux.TextEditor.implementation.getDragEventData(event));
    const at = (/** @type {string} */ what) => closestTo(event.target, `[data-${what}]`)?.getAttribute(`data-${what}`);
    if (data?.type === SANCTUM_DRAG) {
      const beside = at("sanctum");
      if (beside && this.editing) await askSanctum(this.document, "sort", { id: data.id, onto: beside });
      return;
    }
    if (data?.type === POOL_DRAG) {
      const pool = at("pool");
      if (pool && this.editing && game.user?.isGM) await movePool(String(data.id), pool);
      return;
    }
    if (data?.type !== FACTION_DRAG) {
      await super._onDrop(event);
      return;
    }
    const onto = at("faction");
    if (onto && this.editing) await moveFaction(String(data.id), onto);
  }

  /** What heroes have of one, those who left the party too. */
  #heldOf(/** @type {string} */ id) {
    return [...new Set([...this.#heroes, .../** @type {any[]} */ (game.actors?.filter((/** @type {any} */ a) => a.type === "pc" && a.isOwner) ?? [])])].flatMap((h) => h.items.filter((/** @type {any} */ i) => temporaryOf(i) === id));
  }

  /**
   * Changes one of them, and what heroes have of it.
   * @param {string} id
   * @param {Record<string, string>} change
   */
  #changeTemporary(id, change) {
    return inTurn(this.document, () => this.#saveTemporary(id, change));
  }

  /**
   * @param {string} id
   * @param {Record<string, string>} change
   */
  async #saveTemporary(id, change) {
    if (!this.isEditable) return;
    await /** @type {any} */ (this.document).setFlag(MODULE_ID, TEMPORARY, update(TEMPORARY, this.#temporary, id, change));
    const now = this.#temporary.find((e) => e.id === id);
    if (now) for (const i of this.#heldOf(id)) await followTemporary(i, now, change);
  }

  /** @override */
  async _onRender(context, options) {
    await super._onRender(context, options);
    for (const id of this.#without) this.element.querySelector(`.sots-party-${id}`)?.remove();
    // Foundry redraws the windows a document lists as its own: the heroes list this one while they are in it
    const heroes = this.#heroes;
    for (const h of this.#followed) if (!heroes.includes(h)) Reflect.deleteProperty(h.apps, this.id);
    for (const h of heroes) h.apps[this.id] = this;
    this.#followed = heroes;
    // whoever may only look at the party may still open what it shows, and spend their own hero's points
    for (const el of /** @type {NodeListOf<HTMLButtonElement>} */ (this.element.querySelectorAll(".sots-party-page button:not([data-action=moveSanctum], [data-action=giveUpSanctum], [data-action=pools], [data-action=addPool])"))) el.disabled = false;
    this.#fit();
    dropHint();
    // one just added comes whole into view, its name ready to be typed over
    const added = this.#added && this.element.querySelector(`[data-temporary="${this.#added}"], [data-pool="${this.#added}"]`);
    if (!added) return;
    this.#added = "";
    added.scrollIntoView({ block: "nearest" });
    /** @type {HTMLInputElement|null} */ (added.querySelector("[data-field=name], [data-pool-field=name]"))?.select();
  }

  /** @override */
  _onClose(options) {
    super._onClose(options);
    for (const h of this.#followed) Reflect.deleteProperty(h.apps, this.id);
    this.#followed = [];
  }

  /**
   * A hero dropped here joins the party; on the Sanctum tab a Supporting Character is let into the sanctum.
   * @override
   */
  async _onDropActor(event, actor) {
    const hero = /** @type {any} */ (actor);
    if (this.isEditable && hero.type === "npc" && this.tabGroups.primary === "sanctum" && !hero.pack && !hero.isToken) {
      await setGuest(this.document, this.#sanctum, hero.id, true);
      return actor;
    }
    if (!this.isEditable || hero.type !== "pc" || hero.pack || hero.isToken) return null;
    await /** @type {any} */ (this.document).system.addActorIds([hero.id]);
    return actor;
  }

  /** @this {PartySheet} */
  static async #onOpenFaction(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const doc = /** @type {any} */ (await foundry.utils.fromUuid(String(target.dataset.uuid)));
    await doc?.sheet?.render({ force: true });
  }

  /** @this {PartySheet} */
  static async #onDropFaction(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const id = target.closest("[data-faction]")?.getAttribute("data-faction");
    if (id && this.editing) await dropFaction(id);
  }

  /**
   * What the Sanctum tab's buttons do, for whoever may.
   * @this {PartySheet}
   */
  static async #onSanctum(/** @type {PointerEvent} */ event, /** @type {HTMLElement} */ target) {
    event.preventDefault();
    const [party, back] = [this.document, event.button === 2];
    const { action, entry, place = "", guest = "" } = target.dataset;
    if (action === "floorPlan") {
      await floorPlan(party, this.#sanctum, { pick: back, shapes: this.editing });
      return;
    }
    if (action === "openSanctum") {
      this.#showSanctum(target.dataset.sanctum ?? "");
      return;
    }
    if (!this.isEditable) return;
    if (action === "stepSanctum") {
      await (entry ? askSanctum(party, "step", { entry, by: back ? 1 : -1 }) : stepPoints(party, back ? 1 : -1));
      return;
    }
    if (!this.editing) return;
    if (action === "claimSanctum") await claimSanctum(party, target);
    else if (action === "putPoints") await putPoints(party, this.#sanctum, this.#heroes);
    else if (action === "moveSanctum") this.#showSanctum((await moveSanctum(party, this.#sanctum)) || this.#sanctum);
    else if (action === "giveUpSanctum") await giveUpSanctum(party, this.#sanctum);
    else if (action === "dropPlace") await dropPlace(party, place);
    else await setGuest(party, this.#sanctum, guest, false);
  }

  /** Opens one of the party's sanctums on this seat. */
  #showSanctum(/** @type {string} */ id) {
    this.#sanctum = id;
    void this.render();
  }

  /** @this {PartySheet} */
  static async #onPools(/** @type {PointerEvent} */ event, /** @type {HTMLElement} */ target) {
    await onPools(event, target, this.#heroes.filter((a) => !this.#idle.has(a.id)).length);
  }

  /** @this {PartySheet} */
  static async #onAddPool() {
    if (!this.editing || !game.user?.isGM) return;
    this.#added = foundry.utils.randomID();
    await addPool(this.#added);
  }

  /** @this {PartySheet} */
  static async #onIdleHero(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const id = String(target.dataset.id);
    if (!this.#idle.delete(id)) this.#idle.add(id);
    await this.render();
  }

  /** @this {PartySheet} */
  static async #onToggleLock() {
    if (!this.isEditable) return;
    await /** @type {any} */ (this.document).setFlag(MODULE_ID, LOCK, !this.locked);
    void this.render({ window: { controls: true } });
  }

  /** @this {PartySheet} */
  static async #onAddTemporary() {
    if (!this.isEditable) return;
    this.#added = foundry.utils.randomID();
    await /** @type {any} */ (this.document).setFlag(MODULE_ID, TEMPORARY, add(TEMPORARY, this.#temporary, this.#added, { name: game.i18n?.localize("SOTS-EXTRAS.Temporary.New"), ranks: 1 }));
  }

  /** Takes one off the list, after asking where heroes have ranks of it: those go too. */
  /** @this {PartySheet} */
  static async #onRemoveTemporary(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const id = target.closest("[data-temporary]")?.getAttribute("data-temporary") ?? "";
    const entry = this.#temporary.find((e) => e.id === id);
    if (!this.isEditable || !entry) return;
    const held = this.#heldOf(id);
    const say = (/** @type {string} */ key) => esc(game.i18n?.format(`SOTS-EXTRAS.Temporary.${key}`, { name: entry.name }) ?? "");
    if (held.length && !(await foundry.applications.api.DialogV2.confirm(/** @type {any} */ ({ classes: ["sots-extras", "sots-roll-dialog", "sots-board"], window: { title: say("Remove") }, content: `${boardHead({ name: say("Remove"), color: groupColor(entry.group) })}<p>${say("Sure")}</p>`, rejectClose: false })))) return;
    for (const i of held) await i.delete();
    await /** @type {any} */ (this.document).setFlag(MODULE_ID, TEMPORARY, remove(TEMPORARY, this.#temporary, id));
  }

  /** @this {PartySheet} */
  static async #onPortrait() {
    if (this.isEditable && !this.locked) await pickPortrait(this.document);
  }

  /** @this {PartySheet} */
  static #onOpenHero(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    void /** @type {any} */ (game.actors?.get(String(target.dataset.hero)))?.sheet.render({ force: true });
  }

  /** @this {PartySheet} */
  static #onUseAbility(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    const item = /** @type {any} */ (game.actors?.get(String(target.dataset.hero)))?.items.get(String(target.dataset.item));
    if (!item) return;
    // a tracker is for looking first: the window opens on either click, and nothing is spent by one
    void (item.type === "investigativeAbility" ? spendInvestigative(item, { board: true }) : rollTest(item, { board: true }));
  }

  /** @this {PartySheet} */
  static async #onDropHero(/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) {
    if (this.isEditable && !this.locked) await /** @type {any} */ (this.document).system.removeActorId(String(target.dataset.hero));
  }
}

/**
 * Opens the party that plays on one of its tabs; a world without a Party gets one, of the heroes who have a player.
 * @param {"factions"|"pools"} tab
 */
export async function openParty(tab) {
  const sheet = (partyActor() ?? (await makeParty()))?.sheet;
  if (!sheet) return;
  if (sheet.rendered) sheet.changeTab(tab, "primary");
  else sheet.tabGroups.primary = tab;
  await sheet.render({ force: true });
  if (sheet.minimized) await sheet.maximize();
}

/** Follows what the sheet shows beside the party and its heroes: the rules' tables, and the running adventure with its clues and its own list, and the pages the factions' pictures are on. */
export function registerPartySheet() {
  const redraw = foundry.utils.debounce(() => {
    for (const app of foundry.applications.instances.values()) if (app instanceof PartySheet) void app.render();
  }, SOON);
  onRules(redraw);
  // another Party plays now
  Hooks.on(/** @type {any} */ ("sotsExtrasParty"), redraw);
  for (const hook of ["createSetting", "updateSetting"]) {
    Hooks.on(/** @type {any} */ (hook), (/** @type {any} */ setting) => {
      if (setting.key === `${MODULE_ID}.${STAGE}`) redraw();
    });
  }
  for (const hook of ["createItem", "updateItem", "deleteItem"]) {
    Hooks.on(/** @type {any} */ (hook), (/** @type {any} */ item) => {
      if (item.type === CLUE) redraw();
    });
  }
  for (const hook of ["createJournalEntry", "updateJournalEntry", "deleteJournalEntry", "createJournalEntryPage", "updateJournalEntryPage", "deleteJournalEntryPage", "createScene", "updateScene", "deleteScene"]) Hooks.on(/** @type {any} */ (hook), redraw);
}
