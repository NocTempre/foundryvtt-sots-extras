/**
 * The window that reads an official sheet onto a hero, or the text a tool on
 * the web gives one as: the hero generator's code, the character keeper's
 * cells. It lists what that says and the hero has not, each to tick and
 * change, and nothing is written until the button is pressed.
 */
import { ability } from "../sheet/abilities.mjs";
import { abilityOf, groupColor, itemColor } from "../sheet/ability-groups.mjs";
import { applySheet, heroOnSheet, levelOf } from "./official-hero.mjs";
import { pipsHtml } from "../sheet/pips.mjs";
import { CIRCLES } from "../sheet/layout.mjs";
import { heroes, makeHero, mayMake, newHeroData } from "../sheet/own-heroes.mjs";
import { readCode } from "./hero-code.mjs";
import { cellsOf, readKeeper } from "./hero-keeper.mjs";
import { openSheets } from "./sheet-read.mjs";
import { review } from "./sheet-review.mjs";
import { paletteColor } from "../rules/table-store.mjs";
import { esc, listOf, words } from "../text.mjs";
import { int } from "../numbers.mjs";
import { opensAt } from "../window-size.mjs";
import { isPaste } from "./paste-app.mjs";
import { partsOf, RedrawsParts } from "../sheet/parts.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

/** @typedef {import("./sheet-review.mjs").Row} Row */

const t = words("Official");
/** How far round a place its frame stands, in points. */
const ROOM = 3;
/** The lists whose lines have a number. */
const RATED = ["allegiances", "owed", "others"];
const TRACKS = ["health", "morale"];

/** An ability's name: the hero's own for it, else the printed one. */
const nameOf = (/** @type {any} */ actor, /** @type {string} */ id) => String((TRACKS.includes(id) ? null : abilityOf(actor, id)?.name) ?? ability(id)?.name ?? id);

/**
 * What a row is about.
 * @param {any} actor
 * @param {{key: string, was?: any, now?: any}} row
 */
function labelOf(actor, { key, was, now }) {
  const [what, id = ""] = key.split(".");
  if (what === "said") return t(`Field.${id}`);
  if (what === "ranks") return nameOf(actor, id);
  if (what === "pools") return t("Left", { name: nameOf(actor, id) });
  const { name: who = "", side = "" } = now ?? was ?? {};
  if (what === "allegiances") return t(side === "against" ? "Enemy" : "Ally", { name: who });
  if (what === "owed") return t(side === "against" ? "Grudge" : "Favor", { name: who });
  return what === "others" ? who : t(`Field.${what}`);
}

/** The colour of a row's points. */
function colorOf(/** @type {any} */ actor, /** @type {Row} */ { key, was, now }) {
  const [what, id = ""] = key.split(".");
  if (what === "allegiances" || what === "owed") return paletteColor((now ?? was).side === "against" ? "enemy" : "ally");
  if (TRACKS.includes(id)) return paletteColor(id);
  const item = abilityOf(actor, id);
  return item ? itemColor(item) : groupColor(ability(id)?.group ?? "General");
}

/** The number a row's value stands for, or null. */
function numberIn(/** @type {string} */ key, /** @type {any} */ v) {
  if (RATED.includes(key)) return int(v?.rating);
  return typeof v === "number" ? v : null;
}

/** A row's points as pips, with the rings an ability of five has room for. */
function points(/** @type {any} */ actor, /** @type {Row} */ row, /** @type {number} */ n) {
  const [what, id = ""] = row.key.split(".");
  if (what === "said") return "";
  const of = what === "allegiances" || ability(id)?.kind === "investigative" ? CIRCLES.investigative : 0;
  const color = colorOf(actor, row);
  return Math.max(n, of) > 0 ? pipsHtml({ rating: n, pool: n, room: of - n, color, label: String(n) }) : "";
}

/** What the hero has now, as the row shows it. */
function wasHtml(/** @type {any} */ actor, /** @type {Row} */ row) {
  const { key, was } = row;
  if (was === undefined) return esc(t("NotOnHero"));
  const n = numberIn(key, was);
  if (n !== null) return `${points(actor, row, n)} <b>${n}</b>`;
  return esc(shown(was));
}

const shown = (/** @type {any} */ v) => (typeof v === "boolean" ? t(v ? "Yes" : "No") : String(v === "" ? t("Blank") : v ?? ""));

/** @typedef {{how: string, values: Record<string, any>, unsure: Record<string, number[]>, layout: import("./sheet-places.mjs").Layout}} TextRead */
/** @typedef {import("./sheet-read.mjs").Read|TextRead} AnyRead */
/** @typedef {{width: number, height: number|"auto"}} Size */
/** @type {Size} the window's while it asks for a file */
const ASKS = opensAt("note");
/** The same with a sheet to check in it. */
const SHOWS = opensAt("broad", "tall");
/** The same with no page to show beside the list. */
const SHOWS_TEXT = opensAt("page", "tall");
/** The hero not made yet, among those to pick. */
const NEW = "new";
/** Whether a file is a spreadsheet's cells. */
const isCells = (/** @type {File} */ file) => file.name.toLowerCase().endsWith(".csv");

/**
 * A hero given as text, as if read off a sheet with no page.
 * @param {string} text
 * @returns {TextRead|null}
 */
function readText(text) {
  const code = readCode(text);
  const values = code ?? readKeeper(cellsOf(text));
  return values && { how: code ? "code" : "keeper", values, unsure: {}, layout: /** @type {any} */ ({ fields: {} }) };
}

/**
 *
 */
export class OfficialRead extends RedrawsParts(HandlebarsApplicationMixin(ApplicationV2)) {
  static DEFAULT_OPTIONS = /** @type {any} */ ({
    classes: ["sots-extras", "sots-frame", "sots-loose", "sots-official"],
    window: { title: "SOTS-EXTRAS.Official.ReadTitle" },
    position: { ...ASKS },
    actions: { another: OfficialRead.#onAnother, change: OfficialRead.#onChange },
  });

  static PARTS = partsOf("official-read", ["ask", "page", "how", "rows", "rest", "foot"], { frame: [".sots-official-side"], page: [""] });

  /** @type {any} the hero read onto; one not made yet is not in the world */
  #actor;
  /** Whether the hero is picked here. */
  #picks;
  #code = "";
  /** @type {import("./sheet-read.mjs").Opened|null} */
  #file = null;
  /** @type {AnyRead|null} */
  #read = null;
  #n = 0;
  /** @type {import("./sheet-review.mjs").Review} */
  #review = { rows: [], same: [], absent: [] };
  #status = "";
  /** The hero as the list was made beside them. */
  #beside = "";
  #busy = false;

  /** @param {any} actor null to pick one in the window */
  constructor(actor) {
    super({ id: `sots-extras-official-read-${actor?.id ?? NEW}` });
    this.#picks = !actor;
    this.#actor = actor;
    if (this.#picks) this.#pick(String(game.user?.character?.id ?? (mayMake() ? NEW : heroes()[0]?.id)));
  }

  /** Takes the hero to read onto. */
  #pick(/** @type {string} */ id) {
    const { implementation: Hero } = foundry.documents.Actor;
    this.#actor = heroes().find((a) => a.id === id) ?? new Hero(newHeroData());
  }

  /** The heroes to pick from. */
  #heroes() {
    if (!this.#picks) return [];
    const list = heroes().map((a) => ({ id: String(a.id), name: String(a.name), on: a === this.#actor }));
    return mayMake() ? [{ id: NEW, name: t("NewHero"), on: !this.#actor.id }, ...list] : list;
  }

  /** The page shown, where what was read has one. */
  get #page() {
    return this.#read && "page" in this.#read ? this.#read.page : undefined;
  }

  /** The rows that change something: ticked, and not what the hero has already. */
  #ticked() {
    return this.#review.rows.filter((r) => r.on && !foundry.utils.equals(r.now, r.was));
  }

  /** What the main button says. */
  #says() {
    const n = this.#ticked().length;
    const key = n > 1 ? "Change" : ["ChangeNone", "ChangeOne"][n];
    return t(key, { n, name: this.#actor.name });
  }

  /** The line beside the list. */
  #counts() {
    const rows = this.#review.rows.filter((r) => !r.doubt);
    return t("Ticked", { n: rows.filter((r) => r.on).length, of: rows.length });
  }

  /** What its title bar shows (scripts/bar.mjs). */
  get bar() {
    return { who: this.#picks && !this.#read ? "" : String(this.#actor.name) };
  }

  /** @override */
  async _prepareContext(/** @type {any} */ options) {
    const context = await super._prepareContext(options);
    const { rows, same, absent } = this.#review;
    const code = this.#read?.how === "code";
    const view = (/** @type {Row} */ row) => {
      const n = numberIn(row.key, row.now);
      return { id: rows.indexOf(row), key: row.key, on: row.on, doubt: row.doubt, label: labelOf(this.#actor, row), was: wasHtml(this.#actor, row), gone: row.now === undefined, tick: typeof row.now === "boolean", number: n !== null, now: n ?? shown(row.now), pips: n === null ? "" : points(this.#actor, row, n), choices: row.choices.map((c) => ({ n: c, on: c === n })) };
    };
    const [doubt, sure] = [rows.filter((r) => r.doubt), rows.filter((r) => !r.doubt)];
    return {
      ...context,
      heroes: this.#heroes(),
      code: this.#code,
      read: Boolean(this.#read),
      says: t(code ? "CodeSays" : "SheetSays"),
      busy: this.#busy,
      status: this.#status,
      page: this.#page,
      how: this.#read ? t(`How.${this.#read.how}`) : "",
      pages: this.#file && this.#file.pages.length > 1 ? this.#file.pages.map((n) => ({ n, on: n === this.#n })) : [],
      groups: [
        ...doubt.length ? [{ title: t(doubt.length > 1 ? "Doubt" : "DoubtOne"), hint: t("DoubtHint"), rows: doubt.map(view) }] : [],
        ...sure.length ? [{ title: t("Differs"), hint: this.#counts(), counts: true, rows: sure.map(view) }] : [],
      ],
      same: same.map(({ key, value }) => ({ label: labelOf(this.#actor, { key }), value: shown(value === 0 ? "0" : value) })),
      sameCount: t("More", { n: same.length }),
      absent: listOf(absent.map((key) => t(`Field.${key}`))),
      count: this.#ticked().length,
      change: this.#says(),
    };
  }

  /** Draws the window at the size of what it shows now. It grows and shrinks about its middle, whole on the screen. */
  #redraw(/** @type {Size} */ size) {
    const { left, top, width } = this.position;
    const beside = Math.max(0, left + (Number(width) - size.width) / 2);
    const above = typeof size.height === "number" ? Math.max(0, Math.min(top, window.innerHeight - size.height)) : top;
    return this.render({ position: { ...size, left: Math.min(beside, Math.max(0, window.innerWidth - size.width)), top: above } });
  }

  /** @override */
  async _onFirstRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onFirstRender(context, options);
    const root = this.element;
    root.addEventListener("change", (/** @type {Event} */ event) => {
      this.#changed(/** @type {HTMLInputElement} */ (event.target));
    });
    root.addEventListener("input", (/** @type {Event} */ event) => {
      const field = /** @type {HTMLTextAreaElement} */ (event.target);
      if (field.name === "code") void this.#take(field.value, isPaste(event));
    });
    for (const kind of ["click", "focusin"]) {
      root.addEventListener(kind, (/** @type {Event} */ event) => {
        this.#spot(/** @type {Element} */ (event.target).closest("[data-row]"));
      });
    }
    root.addEventListener("dragover", (/** @type {DragEvent} */ event) => {
      if (!this.#read) event.preventDefault();
    });
    root.addEventListener("drop", (/** @type {DragEvent} */ event) => {
      const file = event.dataTransfer?.files[0];
      if (this.#read || this.#busy || !file) return;
      event.preventDefault();
      void this.#open(file);
    });
  }

  /** @override */
  async _onRender(/** @type {any} */ context, /** @type {any} */ options) {
    await super._onRender(context, options);
    this.#tell();
  }

  /** @override */
  _onClose(/** @type {any} */ options) {
    void super._onClose(options);
    const file = this.#file;
    if (file) void file.release();
  }

  /** Takes a tick or a typed value, and says what the button does now. The window is not drawn anew: the click that ends the typing may be on that button. */
  #changed(/** @type {HTMLInputElement} */ field) {
    if (field.name === "sheet" && field.files?.[0]) void this.#open(field.files[0]);
    if (field.name === "hero") this.#pick(field.value);
    if (field.name === "page") void this.#show(Number(field.value));
    const [what, id = ""] = field.name.split(".");
    if (!["on", "now"].includes(what)) return;
    const row = this.#review.rows[Number(id)];
    const line = field.closest("[data-row]");
    if (what === "on") {
      row.on = field.checked;
      if (!row.on) this.#follow(row, (left) => ({ ...left, on: false }));
    } else {
      const n = numberIn(row.key, row.now);
      const typed = n === null ? field.value.trim() : int(field.value);
      row.now = RATED.includes(row.key) ? { ...row.now, rating: typed } : typed;
      row.on = true;
      const tick = /** @type {HTMLInputElement|null|undefined} */ (line?.querySelector("[type=checkbox]"));
      if (tick) tick.checked = true;
      const pips = line?.querySelector("[data-pips]");
      if (pips && n !== null) pips.innerHTML = points(this.#actor, row, int(typed));
      this.#follow(row, (left) => (int(left.now) > int(typed) ? { ...left, now: int(typed) } : left));
    }
    this.#tell();
  }

  /** Says in place how much is ticked. */
  #tell() {
    const main = /** @type {HTMLButtonElement|null} */ (this.element.querySelector("[data-action=change]"));
    if (main) [main.textContent, main.disabled] = [this.#says(), !this.#ticked().length];
    const counts = this.element.querySelector("[data-ticked]");
    if (counts) counts.textContent = this.#counts();
  }

  /**
   * An ability's points left go with its rank: no more than it has, and not taken where it is not.
   * @param {Row} row the rank's
   * @param {(left: Row) => Row} change
   */
  #follow(row, change) {
    const at = this.#review.rows.findIndex((r) => row.key.startsWith("ranks.") && r.key === row.key.replace("ranks", "pools"));
    if (at < 0) return;
    const left = Object.assign(this.#review.rows[at], change(this.#review.rows[at]));
    const line = this.element.querySelector(`[data-row="${at}"]`);
    const [tick, number] = ["checkbox", "number"].map((type) => /** @type {HTMLInputElement|null|undefined} */ (line?.querySelector(`[type=${type}]`)));
    if (tick) tick.checked = left.on;
    if (number) number.value = String(left.now);
    const pips = line?.querySelector("[data-pips]");
    if (pips) pips.innerHTML = points(this.#actor, left, int(left.now));
  }

  /** Frames a row's place on the page. */
  #spot(/** @type {HTMLElement|null} */ line) {
    const frame = /** @type {HTMLElement|null} */ (this.element.querySelector(".sots-official-spot"));
    const page = this.#page;
    if (!line || !frame || !this.#read || !page || !("shift" in this.#read)) return;
    for (const other of this.element.querySelectorAll(".is-shown")) other.classList.remove("is-shown");
    line.classList.add("is-shown");
    const { layout, shift } = this.#read;
    const row = this.#review.rows[Number(line.dataset.row)];
    const rects = Object.entries(layout.fields).filter(([key]) => key === row.place || (["best", "allegiances"].includes(row.place) && key.startsWith(row.place.replace(/s$/u, "")))).flatMap(([, { box, loop, dots, track }]) => {
      const circles = dots ?? track;
      if (circles) return circles.at.map(([x, y]) => [x - circles.r, y - circles.r, x + circles.r, y + circles.r]);
      return [box ?? loop ?? []].filter((r) => r.length);
    });
    frame.hidden = !rects.length;
    if (!rects.length) return;
    const [x0, y0] = [0, 1].map((i) => Math.min(...rects.map((r) => r[i])) - ROOM);
    const [x1, y1] = [0, 1].map((i) => Math.max(...rects.map((r) => r[i + 2])) + ROOM);
    const part = (/** @type {number} */ n, /** @type {number} */ of) => `${(n / of) * 100}%`;
    Object.assign(frame.style, { left: part(x0 + shift.x, page.width), top: part(y0 + shift.y, page.height), width: part(x1 - x0, page.width), height: part(y1 - y0, page.height) });
  }

  /**
   * Reads a hero given as text.
   * @param {string} text
   * @param {boolean} [whole] not a key typed of one: that is refused only when it is all there
   */
  async #take(text, whole = true) {
    this.#code = text;
    const read = text.trim() ? readText(text) : null;
    if (!read && !whole) return;
    this.#status = text.trim() && !read ? t("NotWhole") : "";
    if (read) await this.#list(read, SHOWS_TEXT);
    else {
      await this.render();
      // the next paste goes in its place
      /** @type {HTMLTextAreaElement|null} */ (this.element.querySelector("[name=code]"))?.select();
    }
  }

  /** Reads a file. */
  async #open(/** @type {File} */ file) {
    if (isCells(file)) {
      await this.#take(await file.text());
      return;
    }
    [this.#busy, this.#status] = [true, t("Reading")];
    await this.render();
    // lets the line be drawn: a photo keeps the browser busy
    await new Promise((done) => {
      setTimeout(done, 100);
    });
    const opened = await openSheets(file).catch(() => null);
    this.#busy = false;
    if (!this.rendered) {
      await opened?.release();
      return;
    }
    this.#status = opened ? "" : t("Unknown");
    this.#file = opened;
    if (opened) await this.#show(opened.pages[0]);
    else await this.render();
  }

  /** Shows what a page of the file says beside the hero. */
  async #show(/** @type {number} */ n) {
    const read = await this.#file?.read(n);
    if (!read) return;
    this.#n = n;
    await this.#list(read, SHOWS);
  }

  /** Lists what was read beside the hero. */
  async #list(/** @type {AnyRead} */ read, /** @type {Size} */ size) {
    const asked = !this.#read;
    this.#read = read;
    this.#compare(read);
    await (asked ? this.#redraw(size) : this.render());
  }

  /** Sets what was read beside the hero as they are now. */
  #compare(/** @type {AnyRead} */ read) {
    const has = heroOnSheet(this.#actor);
    this.#beside = JSON.stringify(has);
    this.#review = review(has, read, { layout: read.layout, drawn: read.how === "scan", isLevel: (said) => levelOf(said) > 0 });
  }

  /**
   * Whether the hero can still be changed as the window shows: there, this
   * user's, and as they were. One changed since is set beside the sheet anew.
   */
  async #stands() {
    const { id } = this.#actor;
    if (id && !heroes().some((a) => a.id === id)) {
      ui.notifications?.warn(t("HeroGone", { name: this.#actor.name }), { console: false });
      return false;
    }
    if (!this.#read || JSON.stringify(heroOnSheet(this.#actor)) === this.#beside) return true;
    const mine = new Map(this.#review.rows.map((r) => [r.key, r]));
    const said = this.#review.rows.filter((r, i, all) => all.findIndex((x) => x.key === r.key) !== i).map((r) => r.key);
    this.#compare(this.#read);
    // what was ticked and typed stays, but for lists, whose lines share a name
    for (const row of this.#review.rows) {
      const was = mine.get(row.key);
      if (was && !said.includes(row.key) && typeof was.now === typeof row.now && typeof row.now !== "object") [row.on, row.now] = [was.on, was.now];
    }
    ui.notifications?.warn(t("HeroChanged", { name: this.#actor.name }), { console: false });
    await this.render();
    return false;
  }

  /** @this {OfficialRead} */
  static async #onAnother() {
    await this.#file?.release();
    [this.#code, this.#status] = ["", ""];
    [this.#file, this.#read, this.#review] = [null, null, { rows: [], same: [], absent: [] }];
    await this.#redraw(ASKS);
  }

  /** @this {OfficialRead} */
  static async #onChange() {
    const changes = this.#ticked();
    if (this.#busy || !changes.length) return;
    this.#busy = true;
    if (!await this.#stands()) {
      this.#busy = false;
      return;
    }
    if (!this.#actor.id) this.#actor = await makeHero();
    await applySheet(this.#actor, changes, t("Did", { name: this.#actor.name, n: changes.length }));
    await this.close();
  }
}
