/**
 * The parts of a scene on the scene screen: what the one in the drawer holds,
 * the paths from it, their pins on the scene's picture, and what the players
 * may know of them. The parts are the Scene's beats and its paths, which the
 * pen changes; where the party is, what it has visited, what was shown and
 * which paths the GM opened are play, kept with the table's progress.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { CLUE, abilityName, clueName, clueOf, keyOf } from "../adventure/clue.mjs";
import { isPlace } from "../adventure/scene-flag.mjs";
import { isOpen, known, spot, wayKey, wayOf } from "../adventure/ways.mjs";
import { sync } from "../rules/undo.mjs";
import { listOf, words } from "../text.mjs";

/** @typedef {import("./table-record.mjs").Progress} Progress */
/** @typedef {import("../adventure/ways.mjs").Way} Way */
/** @typedef {import("../adventure/ways.mjs").Told} Told */

/** How far a press on an arrow key moves a pin, in percent of the picture. */
const STEP = 1;
/** How far a pin goes before it is a drag and not a click, in pixels. */
const SLACK = 4;
const t = words("Foci");

/** The Clues of an adventure, by key. */
function cluesOf(/** @type {string} */ book) {
  const mine = /** @type {any[]} */ (game.items?.contents ?? []).filter((i) => i.type === CLUE && i.system.book === book);
  return new Map(mine.map((i) => [keyOf(i), i]));
}

/** Whether the table has a clue; one that is gone from the world keeps nothing closed. */
const foundIn = (/** @type {Map<string, any>} */ clues, /** @type {Progress} */ progress) => (/** @type {string} */ key) => !clues.has(key) || key in progress.found;

const nameOf = (/** @type {any} */ doc) => (doc?.type === CLUE ? clueName(clueOf(doc), abilityName) : String(doc?.name ?? t("Gone")));

/** What a part of a scene is called with its key on the map. */
export const withKey = (/** @type {string|undefined} */ n, /** @type {string} */ title) => (n ? `${n}. ${title}` : title);

/** The book a Scene's clues are of. */
const bookOf = (/** @type {any} */ scene) => String(/** @type {any} */ (game.scenes?.get(scene.scene))?.getFlag(MODULE_ID, "adventure")?.book ?? "");

/**
 * What the card in the drawer lists of a part of a scene: what is in it, the
 * paths from it and, for the pen, where one more could lead.
 * @param {any} scene the typed scene
 * @param {any} part
 * @param {Progress} progress
 * @param {(x: any) => string} titleOf
 * @param {boolean} pen
 */
export function cardOf(scene, part, progress, titleOf, pen) {
  const clues = cluesOf(bookOf(scene));
  const found = foundIn(clues, progress);
  const opened = progress.opened?.[scene.n] ?? [];
  const others = scene.sections.filter((/** @type {any} */ x) => x.id !== part.id).map((/** @type {any} */ x) => ({ id: x.id, title: withKey(x.n, titleOf(x)), way: wayOf(scene.ways, part.id, x.id) }));
  // the open scene's clues first, then the rest of its adventure's
  const all = [...clues.values()].sort((a, b) => Number(Number(b.system.scene) === scene.n) - Number(Number(a.system.scene) === scene.n));
  const path = (/** @type {{id: string, title: string, way: Way}} */ { id, title, way }) => {
    const closed = !isOpen(way, found, opened);
    return {
      id, title, closed, note: way.note,
      // opened by the GM's word alone, which can be taken back
      byHand: !closed && !way.needs.every(found),
      says: closed ? t("Needs", { clues: listOf(way.needs.filter((k) => !found(k)).map((k) => nameOf(clues.get(k)))) }) : "",
      needs: way.needs.map((key) => ({ key, name: nameOf(clues.get(key)) })),
      clues: pen ? all.filter((i) => !way.needs.includes(keyOf(i))).map((i) => ({ key: keyOf(i), name: nameOf(i) })) : [],
    };
  };
  return {
    holds: part.holds.map((/** @type {string} */ uuid) => ({ uuid, name: nameOf(sync(uuid)) })),
    paths: others.filter((/** @type {any} */ x) => x.way).map(path),
    more: pen ? others.filter((/** @type {any} */ x) => !x.way) : [],
  };
}

/**
 * The pins on the GM's picture, and the lines of the paths between them.
 * @param {any} scene the typed scene
 * @param {{id: string, title: string, state: string, unseen: boolean, read: boolean}[]} parts as the row over the stage has them
 * @param {Progress} progress
 */
export function pinsOf(scene, parts, progress) {
  const on = scene.sections.filter((/** @type {any} */ x) => x.spot && !x.out);
  const at = new Map(on.map((/** @type {any} */ x) => [x.id, x.spot]));
  const row = new Map(parts.map((p) => [p.id, p]));
  const found = foundIn(cluesOf(bookOf(scene)), progress);
  return {
    pins: on.map((/** @type {any} */ x) => ({ ...row.get(x.id), n: x.n, x: x.spot.x, y: x.spot.y })),
    paths: linesOf(scene.ways, at, (/** @type {Way} */ w) => isOpen(w, found, progress.opened?.[scene.n] ?? []) && [w.a, w.b].every((id) => !row.get(id)?.unseen)),
  };
}

/**
 * The lines of the paths whose two ends stand on the picture.
 * @param {{a: string, b: string}[]} ways
 * @param {Map<any, {x: number, y: number}>} at
 * @param {(way: any) => boolean} plain
 */
const linesOf = (ways, at, plain) => ways.flatMap((w) => {
  const [a, b] = [at.get(w.a), at.get(w.b)];
  return a && b ? [{ x1: a.x, y1: a.y, x2: b.x, y2: b.y, plain: plain(w) }] : [];
});

/**
 * What the players may know of a scene's places, for the stage.
 * @param {any} scene the typed scene
 * @param {string} here the id of the part the party is in
 * @param {Progress} progress
 * @param {(x: any) => string} titleOf what the players may read one as
 * @returns {Told|null} null while none was shown
 */
export function placesTold(scene, here, progress, titleOf) {
  const places = scene.sections.filter((/** @type {any} */ x) => isPlace(x) && !x.out).map((/** @type {any} */ x) => ({ id: x.id, n: x.n, title: titleOf(x), ...(x.spot ? { spot: x.spot } : {}) }));
  const told = known(places, scene.ways, { here, been: progress.places?.[scene.n] ?? [], shown: progress.shown?.[scene.n] ?? [], opened: progress.opened?.[scene.n] ?? [] }, foundIn(cluesOf(bookOf(scene)), progress));
  return told.list.length ? told : null;
}

/** The row and the pins of a player's seat, from the stage alone. */
export function placesSeen(/** @type {Told|null|undefined} */ told) {
  const stateOf = (/** @type {Told["list"][number]} */ p) => {
    if (p.id === told?.here) return "current";
    return p.been ? "done" : "ahead";
  };
  const beats = (told?.list ?? []).map((p) => ({ ...p, state: stateOf(p), label: withKey(p.n, p.title), title: withKey(p.n, p.title) }));
  const pins = beats.filter((p) => p.x !== null);
  return { beats, pins, paths: linesOf(told?.ways ?? [], new Map(pins.map((p) => [p.id, { x: Number(p.x), y: Number(p.y) }])), () => true) };
}

/** What a path is known by to the button it stands beside. */
export const pathAt = (/** @type {Element} */ el) => el.closest("[data-path]")?.getAttribute("data-path") ?? "";

/** The paths the GM opened in a scene, with one more or one less: one that needs another clue is closed again. */
export const openedWith = (/** @type {string[]} */ opened, /** @type {string} */ a, /** @type {string} */ b, /** @type {boolean} */ open) => {
  const key = wayKey({ a, b });
  return [...opened.filter((k) => k !== key), ...(open ? [key] : [])];
};

/**
 * With the pen on a pin is dragged to its place, or moved with the arrow keys.
 * @param {HTMLElement} pin
 * @param {(id: string, x: number, y: number) => void} put
 */
export function movable(pin, put) {
  const frame = /** @type {HTMLElement} */ (pin.closest(".sots-screen-picture-frame"));
  const id = String(pin.dataset.part);
  pin.addEventListener("pointerdown", (event) => {
    const box = frame.getBoundingClientRect();
    const at = (/** @type {PointerEvent} */ e) => ({ x: spot(((e.clientX - box.left) / box.width) * 100), y: spot(((e.clientY - box.top) / box.height) * 100) });
    let moved = false;
    pin.setPointerCapture(event.pointerId);
    const move = (/** @type {PointerEvent} */ e) => {
      moved ||= Math.hypot(e.clientX - event.clientX, e.clientY - event.clientY) > SLACK;
      if (moved) Object.assign(pin.style, { left: `${at(e).x}%`, top: `${at(e).y}%` });
    };
    pin.addEventListener("pointermove", move);
    pin.addEventListener("pointerup", (e) => {
      pin.removeEventListener("pointermove", move);
      if (moved) put(id, at(e).x, at(e).y);
    }, { once: true });
  });
  pin.addEventListener("keydown", (event) => {
    const [x, y] = /** @type {Record<string, number[]|undefined>} */ ({ ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] })[event.key] ?? [0, 0];
    if (!x && !y) return;
    event.preventDefault();
    event.stopPropagation();
    put(id, spot(Number.parseFloat(pin.style.left) + x), spot(Number.parseFloat(pin.style.top) + y));
  });
}

/**
 * What is dropped here is put in the part on the card: a page, a clue, a foe, anything with a sheet.
 * @param {HTMLElement} zone
 * @param {(uuid: string) => void} put
 */
export function takes(zone, put) {
  zone.addEventListener("dragover", (event) => {
    event.preventDefault();
  });
  zone.addEventListener("drop", (event) => {
    const { uuid } = /** @type {any} */ (foundry.applications.ux.TextEditor.implementation.getDragEventData(event));
    if (!uuid) return;
    event.preventDefault();
    event.stopPropagation();
    put(String(uuid));
  });
}
