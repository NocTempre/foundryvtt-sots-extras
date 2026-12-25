/**
 * The rooms of a scene's picture, on the scene screen's Map: numbered pins and
 * the ways between them, with a menu of the rooms beside it. The GM moves the
 * party from room to room there, reads what a room holds, and in Edit makes
 * the rooms and the ways by hand. Players see the rooms shown to them by name.
 * All of it is kept on the Scene, in its flag `rooms` (room-math.mjs).
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { CLUE, abilityName, clueName, clueOf, keyOf } from "./clue.mjs";
import { around, goTo, isOpen, known, roomsFrom, shifted, wayOf, withRoom, withWay, without } from "./room-math.mjs";
import { sync } from "../rules/undo.mjs";
import { listOf, words } from "../text.mjs";

/** @typedef {import("./room-math.mjs").Rooms} Rooms */
/** @typedef {import("./room-math.mjs").Room} Room */

const FLAG = "rooms";
const MIDDLE = 50;
const STEP = 1;
/** How far a pin goes before it is a drag and not a click, in pixels. */
const SLACK = 4;
const t = words("Rooms");

/** What this seat looks at: a room the party need not be in, and whether the pen is on. */
const seat = { scene: "", room: "", edit: false };

/** The rooms a Scene has, or null. */
export const roomsOf = (/** @type {any} */ scene) => roomsFrom(scene?.getFlag?.(MODULE_ID, FLAG));

/** Whether the table has a clue; one that is gone from the world keeps nothing closed. */
const foundIn = (/** @type {Record<string, unknown>} */ found) => (/** @type {string} */ uuid) => {
  const item = sync(uuid);
  return !item || Boolean(found[keyOf(item)]);
};

const nameOf = (/** @type {any} */ doc) => (doc?.type === CLUE ? clueName(clueOf(doc), abilityName) : String(doc?.name ?? t("Gone")));
const titleOf = (/** @type {Room} */ r) => (r.n ? `${r.n}. ${r.name}` : r.name);

/** What a room holds, each to open: its text by one name, the rest by their own. */
const holding = (/** @type {Room} */ r) => r.holds.map((uuid) => {
  const doc = sync(uuid);
  return { uuid, name: doc?.documentName === "JournalEntryPage" ? t("Read") : nameOf(doc) };
});

/** The clues a way may need: the open scene's first, then the rest of its adventure's. */
function cluesFor(/** @type {any} */ scene, /** @type {string[]} */ had) {
  const a = scene.getFlag(MODULE_ID, "adventure") ?? {};
  const mine = /** @type {any[]} */ (/** @type {any} */ (game).items.contents).filter((i) => i.type === CLUE && i.system.book === a.book && !had.includes(i.uuid));
  const here = (/** @type {any} */ i) => Number(i.system.scene) === Number(a.n);
  return [...mine.filter(here), ...mine.filter((i) => !here(i))].map((i) => ({ uuid: i.uuid, name: nameOf(i) }));
}

/** The pins and the lines between them, for the picture. */
const drawn = (/** @type {Rooms} */ rooms, /** @type {import("./room-math.mjs").Found} */ found) => {
  const at = (/** @type {string} */ id) => /** @type {Room} */ (rooms.list.find((r) => r.id === id));
  return {
    pins: rooms.list.map((r) => ({ ...r, here: r.id === rooms.here, title: titleOf(r) })),
    lines: rooms.ways.map((w) => ({ x1: at(w.a).x, y1: at(w.a).y, x2: at(w.b).x, y2: at(w.b).y, plain: at(w.a).shown && at(w.b).shown && isOpen(w, found) })),
  };
};

/** The menu's lists: from here, then the others; or every room while no way leads from here. */
function listsOf(/** @type {Rooms} */ rooms, /** @type {import("./room-math.mjs").Found} */ found) {
  const { near, rest } = around(rooms);
  const row = (/** @type {Room} */ r) => {
    const way = wayOf(rooms, rooms.here, r.id);
    const closed = way !== undefined && !isOpen(way, found);
    const needs = way?.needs.filter((u) => !found(u)).map((u) => nameOf(sync(u))) ?? [];
    return { ...r, title: titleOf(r), note: way?.note ?? "", closed, says: closed ? t("Needs", { clues: listOf(needs) }) : "" };
  };
  const all = [{ title: t("FromHere"), rooms: near.map(row) }, { title: t(near.length ? "Others" : "All"), rooms: rest.map(row) }];
  return all.filter((x) => x.rooms.length);
}

/** The room in Edit, with every other as somewhere it may lead. */
const editing = (/** @type {any} */ scene, /** @type {Rooms} */ rooms, /** @type {Room} */ room) => ({
  room, holds: holding(room),
  leads: rooms.list.filter((r) => r.id !== room.id).map((r) => {
    const way = wayOf(rooms, room.id, r.id);
    return { id: r.id, title: titleOf(r), on: way !== undefined, note: way?.note ?? "", needs: (way?.needs ?? []).map((uuid) => ({ uuid, name: nameOf(sync(uuid)) })), clues: way ? cluesFor(scene, way.needs) : [] };
  }),
});

/**
 * What the Map shows of a scene's rooms on the GM's seat.
 * @param {any} scene
 * @param {Record<string, unknown>} found the table's found clues, by key
 * @param {boolean} pen whether the stage's pen is on for this scene, which alone lets the rooms be changed
 */
export function roomsView(scene, found, pen) {
  const rooms = roomsOf(scene);
  if (!rooms) return null;
  if (seat.scene !== scene.id) Object.assign(seat, { scene: scene.id, room: "" });
  seat.edit = pen;
  if (pen && rooms.list.every((r) => r.id !== seat.room)) seat.room = rooms.here || (rooms.list[0]?.id ?? "");
  const has = foundIn(found);
  const here = rooms.list.find((r) => r.id === rooms.here);
  const looked = rooms.list.find((r) => r.id === seat.room) ?? here;
  const away = here ? t("PartyIn", { room: titleOf(here) }) : t("Outside");
  return {
    scene: scene.id, gm: true, ...drawn(rooms, has), title: looked ? titleOf(looked) : t("Title"), says: looked && looked === here ? t("Here") : away,
    holds: looked ? holding(looked) : [], lists: listsOf(rooms, has), edit: seat.edit && looked ? editing(scene, rooms, looked) : null,
  };
}

/** What the players may know of a scene's rooms, for the stage. */
export function roomsTold(/** @type {any} */ scene, /** @type {Record<string, unknown>} */ found) {
  const rooms = roomsOf(scene);
  if (!rooms) return null;
  const told = known(rooms, foundIn(found));
  return told.list.length ? told : null;
}

/** The same on a player's seat, from the stage alone. */
export function roomsSeen(/** @type {Rooms|null|undefined} */ told) {
  if (!told) return null;
  const here = told.list.find((r) => r.id === told.here);
  return { gm: false, ...drawn(told, () => true), title: here ? titleOf(here) : t("Title"), says: here ? t("YouHere") : "", holds: [], lists: listsOf(told, () => true), edit: null };
}

const save = (/** @type {any} */ scene, /** @type {Rooms} */ rooms) => scene.update({ [`flags.${MODULE_ID}.${FLAG}`]: rooms });

/** A new room, in the middle of the picture until it is dragged to its place. */
async function add(/** @type {any} */ scene) {
  const rooms = roomsOf(scene) ?? { here: "", list: [], ways: [] };
  const id = foundry.utils.randomID();
  const n = String(rooms.list.length + 1);
  Object.assign(seat, { scene: scene.id, room: id });
  await save(scene, { ...rooms, list: [...rooms.list, { id, n, name: t("New"), x: MIDDLE, y: MIDDLE, shown: false, holds: [] }] });
}

/** @type {Record<string, (at: {scene: any, rooms: Rooms, id: string, el: HTMLElement}) => unknown>} what each button does; true: this seat alone draws anew */
const DO = {
  look: ({ id }) => {
    seat.room = id;
    return true;
  },
  go: ({ scene, rooms, id }) => {
    seat.room = "";
    return save(scene, goTo(rooms, id));
  },
  show: ({ scene, rooms, id }) => save(scene, withRoom(rooms, id, { shown: !rooms.list.find((r) => r.id === id)?.shown })),
  open: ({ scene, rooms, id }) => save(scene, withWay(rooms, rooms.here, id, { open: true })),
  read: ({ el }) => { sync(String(el.dataset.uuid))?.sheet?.render({ force: true }); },
  drop: ({ scene, rooms, el }) => save(scene, withRoom(rooms, seat.room, { holds: (rooms.list.find((r) => r.id === seat.room)?.holds ?? []).filter((u) => u !== el.dataset.uuid) })),
  unneed: ({ scene, rooms, id, el }) => save(scene, withWay(rooms, seat.room, id, { needs: (wayOf(rooms, seat.room, id)?.needs ?? []).filter((u) => u !== el.dataset.uuid) })),
  up: ({ scene, rooms }) => save(scene, shifted(rooms, seat.room, -1)),
  down: ({ scene, rooms }) => save(scene, shifted(rooms, seat.room, 1)),
  remove: ({ scene, rooms }) => {
    const gone = seat.room;
    seat.room = rooms.list.find((r) => r.id !== gone)?.id ?? "";
    return save(scene, without(rooms, gone));
  },
  add: ({ scene }) => add(scene),
};

/** A field of Edit, written as it changes. */
function changed(/** @type {any} */ scene, /** @type {Rooms} */ rooms, /** @type {HTMLInputElement|HTMLSelectElement} */ field) {
  const to = field.closest("[data-room]")?.getAttribute("data-room") ?? "";
  const way = (/** @type {Partial<import("./room-math.mjs").Way>|null} */ change) => save(scene, withWay(rooms, seat.room, to, change));
  const what = field.dataset.roomSet;
  if (what === "n" || what === "name") return save(scene, withRoom(rooms, seat.room, { [what]: field.value.trim() }));
  if (what === "way") return way(/** @type {HTMLInputElement} */ (field).checked ? {} : null);
  if (what === "note") return way({ note: field.value.trim() });
  // a way that needs another clue is closed again, though the GM had opened it
  if (what === "needs" && field.value) return way({ needs: [...(wayOf(rooms, seat.room, to)?.needs ?? []), field.value], open: false });
  return undefined;
}

/** In Edit a pin is dragged to its place, or moved with the arrow keys. */
function movable(/** @type {HTMLElement} */ pin, /** @type {any} */ scene) {
  const frame = /** @type {HTMLElement} */ (pin.closest(".sots-screen-picture-frame"));
  const id = String(pin.dataset.room);
  const put = (/** @type {number} */ x, /** @type {number} */ y) => {
    const rooms = roomsOf(scene);
    if (rooms) void save(scene, withRoom(rooms, id, roomsFrom({ list: [{ id, x, y }] })?.list.map((r) => ({ x: r.x, y: r.y }))[0] ?? {}));
  };
  pin.addEventListener("pointerdown", (event) => {
    const box = frame.getBoundingClientRect();
    const at = (/** @type {PointerEvent} */ e) => ({ x: ((e.clientX - box.left) / box.width) * 100, y: ((e.clientY - box.top) / box.height) * 100 });
    let moved = false;
    pin.setPointerCapture(event.pointerId);
    const move = (/** @type {PointerEvent} */ e) => {
      moved ||= Math.hypot(e.clientX - event.clientX, e.clientY - event.clientY) > SLACK;
      if (moved) Object.assign(pin.style, { left: `${at(e).x}%`, top: `${at(e).y}%` });
    };
    pin.addEventListener("pointermove", move);
    pin.addEventListener("pointerup", (e) => {
      pin.removeEventListener("pointermove", move);
      if (!moved) return;
      seat.room = id;
      put(at(e).x, at(e).y);
    }, { once: true });
  });
  pin.addEventListener("keydown", (event) => {
    const [x, y] = /** @type {Record<string, number[]|undefined>} */ ({ ArrowLeft: [-STEP, 0], ArrowRight: [STEP, 0], ArrowUp: [0, -STEP], ArrowDown: [0, STEP] })[event.key] ?? [0, 0];
    const room = roomsOf(scene)?.list.find((r) => r.id === id);
    if (!room || (!x && !y)) return;
    event.preventDefault();
    event.stopPropagation();
    put(room.x + x, room.y + y);
  });
}

/** What is dropped on the room in Edit is in it: a page, a clue, a foe, anything with a sheet. */
function takes(/** @type {HTMLElement} */ zone, /** @type {any} */ scene) {
  zone.addEventListener("dragover", (event) => {
    event.preventDefault();
  });
  zone.addEventListener("drop", (event) => {
    event.preventDefault();
    event.stopPropagation();
    const { uuid } = /** @type {any} */ (foundry.applications.ux.TextEditor.implementation.getDragEventData(event));
    const rooms = roomsOf(scene);
    const room = rooms?.list.find((r) => r.id === seat.room);
    if (rooms && room && uuid && !room.holds.includes(uuid)) void save(scene, withRoom(rooms, room.id, { holds: [...room.holds, String(uuid)] }));
  });
}

/**
 * The rooms' buttons and fields on the scene screen, wired when its Map is drawn.
 * @param {HTMLElement} part
 * @param {() => unknown} redraw draws this seat's screen again
 */
export function wireRooms(part, redraw) {
  const root = /** @type {HTMLElement|null} */ (part.querySelector("[data-rooms-of]"));
  const scene = /** @type {any} */ (game.scenes?.get(String(root?.dataset.roomsOf)));
  if (!root || !scene || !game.user?.isGM) return;
  root.addEventListener("click", (event) => {
    const el = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (event.target).closest("[data-room-do]"));
    if (!el) return;
    const what = String(el.dataset.roomDo);
    const rooms = roomsOf(scene);
    if (what === "add") void add(scene);
    else if (rooms && DO[what]({ scene, rooms, id: el.closest("[data-room]")?.getAttribute("data-room") ?? "", el }) === true) redraw();
  });
  root.addEventListener("change", (event) => {
    const field = /** @type {HTMLInputElement} */ (event.target);
    const rooms = roomsOf(scene);
    if (rooms && field.dataset.roomSet) void changed(scene, rooms, field);
  });
  if (!seat.edit || seat.scene !== scene.id) return;
  for (const pin of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll(".sots-room-pin"))) movable(pin, scene);
  const zone = /** @type {HTMLElement|null} */ (root.querySelector(".sots-room-holds"));
  if (zone) takes(zone, scene);
}
