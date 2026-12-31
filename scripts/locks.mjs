/**
 * Locked controls, one design for every window: what can't be changed now stays
 * the same control in the same place, greyed, its answer still marked, with a
 * short reason beside it. The GM changes it anyway with a right click, or the
 * lock's own button; it then says "by hand", and the button puts it back.
 *
 * A control is locked whole (`lockHtml`, `{{#sotsLock}}`, `holdControl`), or
 * some lines of a pick list are (`hold` and `settle`): those carry the reason in
 * their own words, since a list has no place beside a line of it. Where another
 * answer would do nothing it is `fixed`: the reason alone, with no way in. An answer
 * given by hand reaches the form as `forced.<the control's name>`.
 */
import { closestTo } from "./find.mjs";
import { esc, words } from "./text.mjs";

const t = words("Lock");
/** What a control is told as it is unlocked or put back; `detail.open` says which. */
export const LOCK_EVENT = "sots-lock";

const icon = (/** @type {boolean} */ open) => `fa-solid ${open ? "fa-rotate-left" : "fa-lock"}`;

/** The GM's way in, and back; a player sees the reason alone. */
function keyHtml(/** @type {boolean} */ open) {
  if (!game.user?.isGM) return "";
  const says = esc(t(open ? "Back" : "Open"));
  return `<button type="button" class="sots-lock-key" data-lock-key aria-label="${says}" data-tooltip><i class="${icon(open)}" inert></i></button>`;
}

const forcedHtml = (/** @type {string} */ name) => (name ? `<input type="hidden" name="forced.${esc(name)}" value="1">` : "");

/**
 * A control that is locked, or as it is where there is no reason to lock it.
 * @param {string} control its markup; what each field falls back to is its `data-back`, else what it holds as it is unlocked
 * @param {string} why the reason, in a few words; "" for a control that isn't locked
 * @param {{open?: boolean, fixed?: boolean}} [how] open: whether the GM has changed it by hand already; fixed: nobody can, as another answer would do nothing
 */
export const lockHtml = (control, why, { open = false, fixed = false } = {}) => (why
  ? `<span class="sots-lock ${open ? "is-open" : ""}" data-lock="${esc(why)}" ${fixed ? "data-fixed" : ""}><fieldset ${open ? "" : "disabled"}>${control}</fieldset><small>${esc(open ? t("ByHand") : why)}</small>${fixed ? "" : keyHtml(open)}</span>`
  : control);

/**
 * What a window's answers hold that was locked and changed by hand, in words.
 * @param {Partial<Record<string, unknown>>} got
 */
export const forcedIn = (got) => Object.keys(got).filter((k) => k.startsWith("forced.")).map((k) => t("How", { what: t(`What.${k.slice("forced.".length)}`) }));

/** The fields inside a lock. */
const fieldsOf = (/** @type {Element} */ lock) => /** @type {HTMLInputElement[]} */ ([...lock.querySelectorAll(":scope > fieldset :is(input, select, textarea, button[name])")]);

const isTick = (/** @type {HTMLInputElement} */ el) => ["checkbox", "radio"].includes(el.type);

/** Puts a field back to its answer under the lock, and tells whoever follows it. */
function putBack(/** @type {HTMLInputElement} */ el) {
  const was = el.dataset.back;
  if (was === undefined || was === (isTick(el) ? String(el.checked) : el.value)) return;
  if (isTick(el)) el.checked = was === "true";
  else el.value = was;
  for (const kind of ["input", "change"]) el.dispatchEvent(new Event(kind, { bubbles: true }));
}

/** Unlocks a control by hand, or locks it again. */
function turnLock(/** @type {HTMLElement} */ lock, /** @type {boolean} */ open) {
  const fields = fieldsOf(lock);
  if (open) for (const el of fields) el.dataset.back ??= isTick(el) ? String(el.checked) : el.value;
  else for (const el of fields) putBack(el);
  // what followed the fields may have drawn the window anew
  lock.classList.toggle("is-open", open);
  const holds = lock.querySelector("fieldset");
  if (holds) holds.disabled = !open;
  const says = lock.querySelector(":scope > small");
  if (says) says.textContent = open ? t("ByHand") : String(lock.dataset.lock);
  lock.querySelector(":scope > input")?.remove();
  if (open) lock.insertAdjacentHTML("beforeend", forcedHtml(fields.find((el) => el.name)?.name ?? ""));
  lock.querySelector(":scope > [data-lock-key]")?.replaceWith(...made(keyHtml(open)));
  lock.dispatchEvent(new CustomEvent(LOCK_EVENT, { bubbles: true, detail: { open } }));
}

/** Markup as nodes. */
function made(/** @type {string} */ html) {
  const box = document.createElement("template");
  box.innerHTML = html;
  return [...box.content.childNodes];
}

/**
 * Locks what is already on the page, or frees it. One the GM unlocked stays so while the reason lasts.
 * @param {HTMLElement} el the control, with its label where they are one
 * @param {string} why "" frees it
 * @param {{fixed?: boolean}} [how] fixed: the GM can't change it either
 */
export function holdControl(el, why, { fixed = false } = {}) {
  const had = /** @type {HTMLElement|null} */ (el.parentElement?.closest("[data-lock]") ?? null);
  const kept = why && had?.hasAttribute("data-fixed") === fixed;
  if (!kept) had?.replaceWith(el);
  if (!why) return;
  if (had && kept) {
    had.dataset.lock = why;
    const says = had.querySelector(":scope > small");
    if (says && !isOpen(had)) says.textContent = why;
    return;
  }
  const [lock] = made(lockHtml("", why, { fixed }));
  el.replaceWith(/** @type {Node} */ (lock));
  /** @type {HTMLElement} */ (lock).querySelector("fieldset")?.append(el);
}

/** Whether the GM has unlocked it: a control's lock, or a pick list. */
export const isOpen = (/** @type {Element|null|undefined} */ at) => Boolean(at?.classList.contains("is-open"));

/**
 * Locks a line of a pick list, or a group of them, or frees it; `settle` then shows it.
 * @param {HTMLElement} line
 * @param {string} why "" frees it
 */
export function hold(line, why) {
  if (why) line.dataset.held = why;
  else delete line.dataset.held;
}

/** The line picked, where it is a locked one. */
const heldPick = (/** @type {HTMLSelectElement} */ list) => list.selectedOptions.item(0)?.closest("[data-held]") ?? null;

/** Shows a pick list's locked lines as they stand: greyed with their reason, and what the GM may do beside it. */
export function settle(/** @type {HTMLSelectElement} */ list) {
  const open = isOpen(list);
  for (const line of /** @type {NodeListOf<HTMLOptionElement|HTMLOptGroupElement>} */ (list.querySelectorAll("option, optgroup"))) {
    const { held } = line.dataset;
    if (held === undefined && line.dataset.words === undefined) continue;
    line.dataset.words ??= line.label;
    const says = held === undefined ? line.dataset.words : t("Line", { name: line.dataset.words, why: held });
    if (line instanceof HTMLOptionElement) line.text = says;
    else line.label = says;
    line.disabled = held !== undefined && !open;
  }
  list.parentElement?.querySelector(":scope > .sots-lock-after")?.remove();
  if (!list.querySelector("[data-held]")) return;
  const forced = open && heldPick(list);
  list.insertAdjacentHTML("afterend", `<span class="sots-lock-after">${forced ? `<small>${esc(t("ByHand"))}</small>${forcedHtml(list.name)}` : ""}${keyHtml(open)}</span>`);
}

/** Shows every pick list in a window that has locked lines. */
export function settleAll(/** @type {ParentNode} */ root) {
  for (const list of new Set([...root.querySelectorAll("select [data-held]")].map((line) => line.closest("select")))) if (list) settle(list);
}

/** Unlocks a pick list's lines by hand, or locks them again: a locked one picked then gives way to the first that isn't. */
function turnList(/** @type {HTMLSelectElement} */ list, /** @type {boolean} */ open) {
  list.classList.toggle("is-open", open);
  const stray = !open && heldPick(list);
  settle(list);
  if (stray) list.value = [...list.options].find((o) => !o.closest("[data-held]"))?.value ?? "";
  list.dispatchEvent(new Event("change", { bubbles: true }));
}

/** What is locked at a place in a window: a control's lock, or the pick list with locked lines. */
function lockAt(/** @type {EventTarget|null} */ target) {
  const lock = closestTo(target, "[data-lock]");
  if (lock) return lock.hasAttribute("data-fixed") ? null : lock;
  const list = closestTo(target, "select") ?? closestTo(target, ".sots-lock-after")?.previousElementSibling;
  return list instanceof HTMLSelectElement && list.querySelector("[data-held]") ? list : null;
}

const turn = (/** @type {HTMLElement} */ at, /** @type {boolean} */ open) => {
  const held = document.activeElement?.matches("[data-lock-key]");
  if (at instanceof HTMLSelectElement) turnList(at, open);
  else turnLock(at, open);
  // the key is drawn anew, and the keyboard stays on it
  const place = at instanceof HTMLSelectElement ? at.nextElementSibling : at;
  if (held) /** @type {HTMLElement|null} */ (place?.querySelector("[data-lock-key]") ?? null)?.focus();
};

// before any window's own right click
document.addEventListener("contextmenu", (event) => {
  const at = game.user?.isGM ? lockAt(event.target) : null;
  if (!at || isOpen(at)) return;
  event.preventDefault();
  event.stopPropagation();
  turn(at, true);
}, { capture: true });

document.addEventListener("click", (event) => {
  const at = game.user?.isGM && closestTo(event.target, "[data-lock-key]") ? lockAt(event.target) : null;
  if (!at) return;
  event.preventDefault();
  turn(at, !isOpen(at));
});

// another line picked: whether it is one of the locked ones
document.addEventListener("change", (event) => {
  if (event.target instanceof HTMLSelectElement && event.target.querySelector("[data-held]")) settle(event.target);
});

/** The templates' own: {{#sotsLock why open=…}}the control{{/sotsLock}}. */
export function registerLocks() {
  const hbs = /** @type {any} */ (globalThis).Handlebars;
  hbs.registerHelper("sotsLock", /** @this {any} */ function sotsLock(/** @type {string} */ why, /** @type {any} */ options) {
    return new hbs.SafeString(lockHtml(options.fn(this), why, { open: Boolean(options.hash.open), fixed: Boolean(options.hash.fixed) }));
  });
}
