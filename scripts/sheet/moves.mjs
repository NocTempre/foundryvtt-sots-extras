/**
 * Every list that is reordered by dragging a grip is reordered without a drag
 * too: by the two buttons beside a row's cross, and by the arrow keys on its
 * grip. Both do what a drag onto the next row does, so each list keeps its one
 * way of moving a row.
 */
import { closestTo } from "../find.mjs";
import { esc, words } from "../text.mjs";

const t = words("Move");

/** What a row is dragged by, and the rows themselves: by what each says of itself, those told by their place last. */
const GRIPS = ".sots-handle, .sots-table-grip, .sots-design-handle, .sots-does-handle, .sots-ranks-handle, .sots-screen-tile[draggable=true] .sots-screen-face";
const PLACES = ["data-table-row", "data-piece", "data-does", "data-ranks-row"];
const KEYS = ["data-faction", "data-pool", "data-sanctum", "data-item-id", "data-entry"];
const ROWS = [".sots-screen-tile", ...[...PLACES, ...KEYS].map((a) => `[${a}]`)].join(", ");
/** The cross a row's buttons stand beside. */
const CROSS = "[data-action=removeRow], [data-action=removeEntry], .sots-remove, .sots-party-off, .sots-does-remove, [data-action=removePiece], [data-ranks-remove]";

/** How long a redraw may take to bring the moved row, in milliseconds, for the keys to go on from it. */
const SOON = 2000;

/** Where the keys go once a row has moved: its row there, and the grip or the button they were on. */
let next = /** @type {{at: string, way: string, until: number, root: HTMLElement}|null} */ (null);

const isTile = (/** @type {HTMLElement} */ row) => row.matches(".sots-screen-tile");
const gripOf = (/** @type {HTMLElement} */ row) => /** @type {HTMLElement|undefined} */ ([...row.querySelectorAll(GRIPS)].find((g) => g.closest(ROWS) === row));

/** What finds a row again in its window once it is drawn anew. */
function markOf(/** @type {HTMLElement} */ row, /** @type {HTMLElement} */ onto) {
  if (isTile(row)) return `.sots-screen-tile[data-id="${CSS.escape(String(row.dataset.id))}"]`;
  const attribute = [...PLACES, ...KEYS].find((a) => row.hasAttribute(a)) ?? "";
  // one told by its place has the other's place now
  const value = String((PLACES.includes(attribute) ? onto : row).getAttribute(attribute));
  const table = row.getAttribute("data-of");
  return `[${attribute}="${CSS.escape(value)}"]${table ? `[data-of="${CSS.escape(table)}"]` : ""}`;
}

/** The rows of one list, in order: those beside a row that are of its kind and have a grip. */
const matesOf = (/** @type {HTMLElement} */ row) => /** @type {HTMLElement[]} */ ([...row.parentElement?.children ?? []]).filter((x) => x.matches(ROWS) && Boolean(gripOf(x)) && x.dataset.is === row.dataset.is && x.classList.contains("is-hero") === row.classList.contains("is-hero"));

/**
 * Moves a row one place, as a drag onto the one beside it does.
 * @param {HTMLElement} row
 * @param {number} by -1 or 1
 * @param {string} way "grip", or the button pressed
 */
function step(row, by, way) {
  const mates = matesOf(row);
  const onto = mates.at(mates.indexOf(row) + by);
  const grip = gripOf(row);
  if (!grip || !onto || (by < 0 && mates[0] === row)) return;
  next = { at: markOf(row, onto), way, until: Date.now() + SOON, root: /** @type {HTMLElement} */ (row.closest(".application, .sots-dashboard") ?? row.parentElement) };
  const { left, top, width, height } = onto.getBoundingClientRect();
  // past the middle of the one it goes over, for a list that asks where it was let go
  const at = { bubbles: true, cancelable: true, dataTransfer: new DataTransfer(), clientX: left + width / 2 + by, clientY: top + height / 2 };
  grip.dispatchEvent(new DragEvent("dragstart", at));
  onto.dispatchEvent(new DragEvent("drop", at));
  grip.dispatchEvent(new DragEvent("dragend", at));
}

/** A row's two buttons, made once and brought up to date. */
function buttonsOf(/** @type {HTMLElement} */ row) {
  const had = /** @type {HTMLElement|undefined} */ ([...row.querySelectorAll(".sots-moves")].find((x) => x.closest(ROWS) === row));
  if (had) return had;
  const box = row.ownerDocument.createElement("span");
  box.className = "sots-moves";
  const [back, on] = isTile(row) ? ["left", "right"] : ["up", "down"];
  box.innerHTML = [["-1", back], ["1", on]].map(([by, side]) => `<button type="button" data-move="${by}" aria-label="${esc(t(side))}" data-tooltip><i class="fa-solid fa-chevron-${side}" inert></i></button>`).join("");
  const cross = isTile(row) ? null : [...row.querySelectorAll(CROSS)].find((x) => x.parentElement?.closest(ROWS) === row); // a cross can carry a row's own mark
  if (cross) cross.before(box);
  else if (isTile(row)) row.querySelector(".sots-screen-name")?.prepend(box);
  else row.append(box);
  return box;
}

/** Whether a row may be moved now: its grip is out. */
const isOut = (/** @type {HTMLElement} */ row, /** @type {HTMLElement} */ grip) => (isTile(row) ? row : grip).draggable && getComputedStyle(grip).display !== "none";

/** Puts the buttons on every row that has a grip, and the keys back on a row just moved. */
function dress(/** @type {HTMLElement} */ root) {
  for (const grip of /** @type {NodeListOf<HTMLElement>} */ (root.querySelectorAll(GRIPS))) {
    const row = /** @type {HTMLElement|null} */ (grip.closest(ROWS));
    if (!row) continue;
    const mates = matesOf(row);
    if (!isOut(row, grip) || mates.length < 2) {
      for (const x of row.querySelectorAll(".sots-moves")) if (x.closest(ROWS) === row) x.remove();
      continue;
    }
    if (!isTile(row)) {
      grip.tabIndex = 0;
      grip.setAttribute("role", "button");
    }
    const [back, on] = /** @type {HTMLButtonElement[]} */ ([...buttonsOf(row).children]);
    back.disabled = mates[0] === row;
    on.disabled = mates.at(-1) === row;
  }
  goOn(root);
}

/** Puts the keys on the moved row's grip or button; on the other button where the row has come to an end of its list. */
function goOn(/** @type {HTMLElement} */ root) {
  if (next?.root !== root) return;
  // nor for someone who is in a field by now
  if (Date.now() > next.until || root.ownerDocument.activeElement?.matches("input, select, textarea")) {
    next = null;
    return;
  }
  const { at, way } = next;
  const rows = /** @type {HTMLElement[]} */ ([...root.querySelectorAll(at)]);
  const row = rows.find((x) => gripOf(x));
  const buttons = /** @type {HTMLButtonElement[]} */ ([...row?.querySelectorAll(".sots-moves > button") ?? []]);
  const to = way === "grip" ? row && gripOf(row) : buttons.find((b) => b.dataset.move === way && !b.disabled) ?? buttons.find((b) => !b.disabled);
  to?.focus();
}

/** Which way each key takes a row. */
const ARROWS = /** @type {Record<string, number|undefined>} */ ({ ArrowUp: -1, ArrowDown: 1 });
const ACROSS = /** @type {Record<string, number|undefined>} */ ({ ArrowLeft: -1, ArrowRight: 1 });

export function registerMoves() {
  Hooks.on("renderApplicationV2", (/** @type {any} */ _app, /** @type {HTMLElement} */ element) => {
    dress(element);
  });
  Hooks.once("ready", () => {
    // before the window's own keys and buttons, which would take the press for theirs
    document.addEventListener("keydown", (event) => {
      const grip = /** @type {HTMLElement|null} */ (closestTo(event.target, GRIPS));
      const row = /** @type {HTMLElement|null|undefined} */ (grip?.closest(ROWS));
      const by = row && (isTile(row) ? ACROSS : ARROWS)[event.key];
      if (!row || !by || !isOut(row, /** @type {HTMLElement} */ (grip))) return;
      event.preventDefault();
      event.stopPropagation();
      step(row, by, "grip");
    }, true);
    document.addEventListener("click", (event) => {
      const button = /** @type {HTMLElement|null} */ (closestTo(event.target, ".sots-moves > button"));
      const row = /** @type {HTMLElement|null|undefined} */ (button?.closest(ROWS));
      if (!button || !row) return;
      event.preventDefault();
      event.stopPropagation();
      step(row, Number(button.dataset.move), String(button.dataset.move));
    }, true);
  });
}
