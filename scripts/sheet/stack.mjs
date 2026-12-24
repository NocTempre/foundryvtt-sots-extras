/**
 * The stack: the points a roll will spend, as tokens put on a pile one at a
 * time and taken back the same way. One control for the sheet, the small view,
 * the turn card and the boards: + and − change it, a click on the pile rolls.
 * Its number is an input under the pile, so the keyboard and a form still have it.
 */
import { esc, words } from "../text.mjs";

const TALLEST = 6;

const t = words("Stack");

/**
 * The pile's tokens, the count on the top one.
 * @param {number} n
 * @param {number} [other] how many of them something else pays, at the bottom in its own colour
 * @param {string} [color] that colour
 */
const tokens = (n, other = 0, color = "") => {
  const high = Math.min(TALLEST, n);
  return Array.from({ length: high }, (_, i) => `<i class="sots-coin" style="--sots-extras-at: ${i}${i < other - (n - high) ? `; --sots-extras-token: ${esc(color)}` : ""}">${i === high - 1 ? n : ""}</i>`).join("");
};

/**
 * @param {{name: string, label?: string, value: number, min?: number, max: number, input: string, pile: string}} stack name: whose points; label: what the number is called, where that is not its points; input and pile: the attributes of the number and of the button that rolls, or "disabled" for a pile that only shows its count
 */
export const stackHtml = ({ name, label = "", value, min = 0, max, input, pile }) =>
  `<span class="sots-stack"><button type="button" class="sots-stack-step" data-stack="-1" aria-label="${esc(t("Less", { name }))}" ${value <= min ? "disabled" : ""}>−</button><button type="button" class="sots-pile" ${pile} aria-label="${esc(t(pile === "disabled" ? "Count" : "Roll", { name, n: value }))}" data-name="${esc(name)}">${tokens(value)}</button><input class="sots-stack-n" type="number" min="${min}" max="${max}" step="1" value="${value}" aria-label="${esc(label || t(pile === "disabled" ? "Amount" : "Points", { name }))}" ${input}><button type="button" class="sots-stack-step" data-stack="1" aria-label="${esc(t("More", { name }))}" ${value >= max ? "disabled" : ""}>+</button></span>`;

/**
 * What stays in the pool: the count, and a token for each point with an empty place for each one on the stack.
 * @param {number} max
 * @param {number} n on the stack
 */
export const leftHtml = (max, n) => `${esc(t("Left", { n: max - n }))}<span aria-hidden="true">${Array.from({ length: Math.max(0, max) }, (_, i) => `<i class="sots-coin ${i < max - n ? "" : "is-gone"}"></i>`).join("")}</span>`;

/**
 * Draws a stack again from its number, for a script that wrote it. Points that
 * something else pays (`data-other`, in `data-other-color`) keep their own
 * colour on the pile and are none of the pool's.
 * @param {HTMLInputElement} input
 */
export function drawStack(input) {
  const stack = input.closest(".sots-stack");
  const pile = /** @type {HTMLButtonElement|null} */ (stack?.querySelector(".sots-pile"));
  if (!stack || !pile) return;
  const [min, max] = [Number(input.min), Number(input.max)];
  const n = Math.max(min, Math.min(max, Math.trunc(Number(input.value)) || 0));
  const other = Number(input.dataset.other) || 0;
  pile.innerHTML = tokens(n, other, input.dataset.otherColor);
  pile.setAttribute("aria-label", t(pile.disabled ? "Count" : "Roll", { name: pile.dataset.name ?? "", n }));
  for (const button of /** @type {NodeListOf<HTMLButtonElement>} */ (stack.querySelectorAll("[data-stack]"))) button.disabled = Number(button.dataset.stack) > 0 ? n >= max : n <= min;
  const left = stack.parentElement?.querySelector(".sots-stack-left");
  if (left) left.innerHTML = leftHtml(max - other, Math.max(0, n - other));
}

/** @param {Document} page the game's own, or a detached window's */
export function listenStacks(page) {
  page.addEventListener("click", (event) => {
    const button = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (event.target)?.closest?.(".sots-extras [data-stack]") ?? null);
    const input = /** @type {HTMLInputElement|null} */ (button?.closest(".sots-stack")?.querySelector(".sots-stack-n") ?? null);
    if (!button || !input) return;
    event.preventDefault();
    event.stopPropagation();
    if (Number(button.dataset.stack) > 0) input.stepUp();
    else input.stepDown();
    for (const kind of ["input", "change"]) input.dispatchEvent(new Event(kind, { bubbles: true }));
  }, { capture: true });
  page.addEventListener("input", (event) => {
    const input = /** @type {HTMLInputElement} */ (event.target);
    if (input?.classList?.contains("sots-stack-n")) drawStack(input);
  }, { capture: true });
}
