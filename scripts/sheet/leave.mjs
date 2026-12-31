/**
 * A test of an ability the hero has no ranks in, on its board: Roll is locked
 * until a best thing in life is picked, or the GM allows it by hand
 * (rules/unrated.mjs, core pp. 17 and 35).
 */
import { LOCK_EVENT, holdControl, isOpen } from "../locks.mjs";
import { esc, words } from "../text.mjs";

const t = words("Roll.Leave");
const locks = words("Lock.Why");
const HOW = /** @type {const} */ (["waits", "best", "hand"]);

/**
 * Why the test waits, or what lets it be made: one of them shows at a time.
 * @param {string} name the ability's
 */
export const leaveNotes = (name) => HOW.map((how) => `<p class="sots-roll-unrated" data-leave="${how}" ${how === "waits" ? "" : "hidden"}>${esc(t(how, { name }))}</p>`).join("");

/** Locks a board's Roll, and follows what frees it. */
export function followLeave(/** @type {HTMLFormElement} */ form) {
  const roll = /** @type {HTMLButtonElement|null} */ (form.querySelector("button[data-action=ok]"));
  if (!roll) return;
  // what the GM allowed is told on the card under this name
  roll.name = "leave";
  const best = /** @type {HTMLSelectElement|null} */ (form.querySelector("select[name=best]"));
  const show = () => {
    const byHand = isOpen(roll.closest("[data-lock]"));
    const free = byHand ? "hand" : "waits";
    const now = best?.value ? "best" : free;
    for (const note of /** @type {NodeListOf<HTMLElement>} */ (form.querySelectorAll("[data-leave]"))) note.hidden = note.dataset.leave !== now;
  };
  const follow = () => {
    holdControl(roll, best?.value ? "" : locks("leave"));
    show();
  };
  best?.addEventListener("change", follow);
  form.addEventListener(LOCK_EVENT, show);
  follow();
}
