/**
 * The GM's hand on the parts of the scene on the screen: reading one, taking
 * the party there, showing a place, opening a path, and with the pen on
 * changing them. The parts and their paths are written on the Scene, what
 * play does to them with the table's progress.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { beatsOf, waysIn } from "../adventure/beats.mjs";
import { dropBeat, isPlace, movedBeat, stepBeat, withEndings } from "../adventure/scene-flag.mjs";
import { idOf } from "../adventure/scenes.mjs";
import { wayOf, withWay } from "../adventure/ways.mjs";
import { wireRows } from "../rules/table-grid.mjs";
import { sync } from "../rules/undo.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { movable, openedWith, pathAt, takes } from "./foci.mjs";
import { esc, words } from "../text.mjs";
import { progressOf, saveProgress } from "./table-record.mjs";

/** @typedef {import("../adventure/beats.mjs").Beat} Beat */
/** @typedef {import("../adventure/ways.mjs").Way} Way */
/** @typedef {Record<string, string[]>|undefined} ByScene */

const t = words("Foci");

/** Where a pin first stands on a picture, in percent. */
const MIDDLE = 50;

/** One dashboard's hand on the parts of its scene. */
export class FociHand {
  /** The part this GM opened to read, by id, and its Scene; none while the card follows the party. */
  #card = { scene: "", id: "" };

  /** @type {{journal: () => any, scene: () => any, draw: () => Promise<any>, onPicture: () => boolean}} */
  #seat;

  /** @type {{id: string, here: string}} the part on the card and the one the party is at, by id, as last drawn */
  at = { id: "", here: "" };

  /** @param {{journal: () => any, scene: () => any, draw: () => Promise<any>, onPicture: () => boolean}} seat the adventure and the typed scene on the screen, how it is drawn again, and whether the stage is on its picture */
  constructor(seat) {
    this.#seat = seat;
  }

  /** The card was drawn: of this part, or of none. */
  drawn(/** @type {{id: string, here: string}|undefined} */ beat) {
    this.at = { id: beat?.id ?? "", here: beat?.here ?? "" };
  }

  /** The part opened to read in a Scene, or "": what was read in another is put away. */
  readIn(/** @type {string} */ scene) {
    if (this.#card.scene !== scene) this.#card = { scene, id: "" };
    return this.#card.id;
  }

  /** The Scene on the GM's screen. */
  get #doc() {
    return /** @type {any} */ (game.scenes?.get(String(this.#seat.scene()?.scene ?? "")));
  }

  /**
   * Changes the scene's parts, and stays on the one on the card. A change made
   * while the one before is still being saved waits for it.
   * @param {(list: Beat[], at: number) => Beat[]} change
   */
  async edit(change) {
    const scene = this.#doc;
    const { id } = this.at;
    if (!scene) return;
    await inTurn(this, () => {
      const list = beatsOf(scene.getFlag(MODULE_ID, "adventure"));
      return scene.update({ [`flags.${MODULE_ID}.adventure.sections`]: change(list, list.findIndex((b) => b.id === id)) });
    });
    await this.#seat.draw();
  }

  /** Changes the part on the card, or another by its id. */
  async editOne(/** @type {(b: Beat) => Beat} */ change, id = this.at.id) {
    await this.edit((list) => withEndings(list.map((b) => (b.id === id ? change(b) : b))));
  }

  /**
   * Changes the path between the part on the card and another, or takes it away with null.
   * @param {string} to the other's id
   * @param {(way: Way|undefined) => Partial<Way>|null} change
   */
  async #editPath(to, change) {
    const scene = this.#doc;
    const { id } = this.at;
    if (!scene || !to) return;
    await inTurn(this, () => {
      const ways = waysIn(scene.getFlag(MODULE_ID, "adventure"));
      return scene.update({ [`flags.${MODULE_ID}.adventure.ways`]: withWay(ways, id, to, change(wayOf(ways, id, to))) });
    });
    await this.#seat.draw();
  }

  /**
   * Keeps what play does to the scene's parts.
   * @param {(progress: import("./table-record.mjs").Progress, n: any) => Partial<import("./table-record.mjs").Progress>} change
   */
  async #keep(change) {
    const id = idOf(this.#seat.journal());
    const { n } = this.#seat.scene();
    await inTurn(this, () => {
      const progress = progressOf(id);
      return saveProgress(id, { ...progress, ...change(progress, n) });
    });
    await this.#seat.draw();
  }

  /** The path between the part on the card and another, opened by the GM's word or no longer. */
  #openPath(/** @type {string} */ to, /** @type {boolean} */ open) {
    const { id } = this.at;
    return this.#keep(({ opened }, n) => ({ opened: { ...opened, [n]: openedWith(opened?.[n] ?? [], id, to, open) } }));
  }

  /**
   * Moves the party to a part of the scene, and the card with it. A place is
   * shown to the players from then on, and an ending that was out is the one that happens.
   * @param {(at: number, sections: any[]) => number} to the part to go to, from the one the party is at
   */
  async #goTo(to) {
    const sections = /** @type {any[]} */ (this.#seat.scene()?.sections ?? []);
    const { here } = this.at;
    const part = sections.at(to(sections.findIndex((x) => x.id === here), sections));
    if (!part) return;
    if (part.out) await this.edit((list) => withEndings(list, list.findIndex((b) => b.id === part.id)));
    this.#card.id = "";
    await this.#keep(({ focus, places, shown }, n) => {
      const more = (/** @type {ByScene} */ of, /** @type {string[]} */ ids) => ({ ...of, [n]: [...new Set([...(of?.[n] ?? []), ...ids])] });
      return { focus: { ...focus, [n]: part.id }, places: more(places, [here, part.id].filter(Boolean)), ...(isPlace(part) ? { shown: more(shown, [part.id]) } : {}) };
    });
  }

  /** Adds a part after the one on the card, and puts it there; over a picture it is a place on it. */
  async #add(/** @type {boolean} */ pinned) {
    const id = foundry.utils.randomID();
    this.#card.id = id;
    const more = pinned ? { place: true, spot: { x: MIDDLE, y: MIDDLE } } : {};
    await this.edit((list, at) => list.toSpliced(at + 1, 0, { id, title: "", clues: [], note: "", ...more }));
  }

  /** Removes the part on the card; its clues join the one before it, which takes its place on the card, and the party's where it was there. */
  async #remove() {
    const { id, here } = this.at;
    const list = beatsOf(this.#doc?.getFlag(MODULE_ID, "adventure"));
    const at = list.findIndex((b) => b.id === id);
    const heir = list.at(at ? at - 1 : 1)?.id ?? "";
    const part = list.at(at);
    const leads = waysIn(this.#doc?.getFlag(MODULE_ID, "adventure")).some((w) => [w.a, w.b].includes(id));
    if (part && (leads || part.note || part.montageParts || part.asks || part.holds) && !(await this.#sure(part))) return;
    this.#card.id = heir;
    if (id === here && heir) await this.#keep(({ focus }, n) => ({ focus: { ...focus, [n]: heir } }));
    await this.edit((beats) => /** @type {Beat[]} */ (dropBeat(beats, beats.findIndex((b) => b.id === id))));
  }

  /** Asks before a part goes that holds more than its clues. */
  #sure(/** @type {Beat} */ part) {
    return foundry.applications.api.DialogV2.confirm(/** @type {any} */ ({ classes: ["sots-extras", "sots-roll-dialog", "sots-board"], window: { title: t("Remove") }, content: `<p>${esc(t("RemoveSure", { name: part.title || t("New") }))}</p>`, rejectClose: false }));
  }

  /** Puts the part on the card on the picture, or takes its pin off. */
  #pin({ spot, ...rest } = /** @type {Beat} */ ({})) {
    return spot ? rest : { ...rest, spot: { x: MIDDLE, y: MIDDLE } };
  }

  /**
   * What each button on a part does; every one of them is an action of the dashboard.
   * @param {HTMLElement} target
   */
  async act(target) {
    const { action, part = "", uuid = "", key = "", by } = target.dataset;
    const { id } = this.at;
    /** @type {Record<string, () => unknown>} */
    const does = {
      beatRead: () => {
        this.#card.id = part;
        return this.#seat.draw();
      },
      beatGo: () => this.#goTo((_at, sections) => sections.findIndex((x) => x.id === id)),
      beatBack: () => this.#goTo((at, sections) => stepBeat(sections, at, -1)),
      beatNext: () => this.#goTo((at, sections) => stepBeat(sections, at, 1)),
      beatShow: () => this.#keep(({ shown }, n) => {
        const now = shown?.[n] ?? [];
        return { shown: { ...shown, [n]: now.includes(id) ? now.filter((x) => x !== id) : [...now, id] } };
      }),
      beatAdd: () => this.#add(this.#seat.onPicture() && Boolean(this.#doc?.getFlag(MODULE_ID, "picture")?.src)),
      beatRemove: () => this.#remove(),
      beatMove: () => this.edit((list, at) => withEndings(movedBeat(list, at, at + Number(by)))),
      beatPin: () => this.editOne((b) => this.#pin(b)),
      holdRead: () => sync(uuid)?.sheet?.render({ force: true }),
      holdDrop: () => this.editOne((b) => ({ ...b, holds: (b.holds ?? []).filter((u) => u !== uuid) })),
      pathOpen: () => this.#openPath(pathAt(target), true),
      pathClose: () => this.#openPath(pathAt(target), false),
      pathRemove: () => this.#editPath(pathAt(target), () => null),
      needRemove: () => this.#editPath(pathAt(target), (way) => ({ needs: (way?.needs ?? []).filter((k) => k !== key) })),
    };
    await does[String(action)]();
  }

  /**
   * The card's own fields, and what the pen drags: a pin or a part of the row
   * to its place, something dropped in one.
   * @param {string} id the dashboard's part that was drawn
   * @param {HTMLElement} el
   */
  wire(id, el) {
    // what is being typed stays that part's, though the party moves on meanwhile
    el.addEventListener("input", (event) => {
      if (/** @type {HTMLElement} */ (event.target).matches("[data-beat-field], [data-path-set]")) this.#card.id = this.at.id;
    });
    for (const f of /** @type {NodeListOf<HTMLInputElement>} */ (el.querySelectorAll("[data-beat-field]"))) {
      f.addEventListener("change", () => {
        // another ending in place of the one before is the one that happens, as it is the one worked on
        if (f.dataset.beatField === "comes") void this.edit((list, at) => withEndings(list.map((b, i) => (i === at ? { ...b, place: f.value === "place", either: f.value === "either", out: false } : b)), at));
        else void this.editOne((b) => ({ ...b, [String(f.dataset.beatField)]: f.value }));
      });
    }
    for (const f of /** @type {NodeListOf<HTMLInputElement>} */ (el.querySelectorAll("[data-path-set]"))) {
      f.addEventListener("change", () => {
        void this.#setPath(String(f.dataset.pathSet), pathAt(f), f.value.trim());
      });
    }
    const zone = /** @type {HTMLElement|null} */ (el.querySelector(".sots-beat-holds"));
    if (zone) {
      takes(zone, (uuid) => {
        void this.editOne((b) => ({ ...b, holds: [...new Set([...(b.holds ?? []), uuid])] }));
      });
    }
    if (id !== "view") return;
    for (const pin of /** @type {NodeListOf<HTMLElement>} */ (el.querySelectorAll(".sots-room-pin"))) {
      movable(pin, (part, x, y) => {
        void this.editOne((b) => ({ ...b, spot: { x, y } }), part);
      });
    }
    const row = /** @type {HTMLElement|null} */ (el.querySelector(".sots-screen-beats"));
    if (row) {
      wireRows(row, "beats", (_of, from, to) => {
        void this.edit((list) => withEndings(movedBeat(list, from, to)));
      });
    }
  }

  /** A field of a path, written as it changes. */
  async #setPath(/** @type {string} */ what, /** @type {string} */ to, /** @type {string} */ value) {
    if (what === "add") await this.#editPath(value, () => ({}));
    else if (what === "note") await this.#editPath(to, () => ({ note: value }));
    else if (value) {
      // a path that needs another clue is closed again, though the GM had opened it
      await Promise.all([this.#openPath(to, false), this.#editPath(to, (way) => ({ needs: [...(way?.needs ?? []), value] }))]);
    }
  }
}
