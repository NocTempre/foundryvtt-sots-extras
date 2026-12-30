/**
 * Keeps the choices on an open roll window in step: a weapon, Sphere, track or point
 * picked changes what the attack meets, what may be paid, and the final Difficulty.
 */
import { pickedSum, refreshOdds } from "./board-parts.mjs";
import { finalOf } from "./how-math.mjs";
import { levelOf } from "../rules/levels.mjs";
import { words } from "../text.mjs";
import { int } from "../numbers.mjs";
import { hold, settle } from "../locks.mjs";
import { closestTo } from "../find.mjs";

const t = words("Roll");
const board = words("Board");
const locks = words("Lock.Why");

/** Points of one's own Corruption are locked while the Sphere is an item's. */
function holdCorruption(/** @type {HTMLSelectElement} */ point, /** @type {boolean} */ lent) {
  for (const o of point.options) hold(o, "corruption" in o.dataset && lent ? locks("ownSphere") : "");
  settle(point);
}

/**
 * Points an item lends go with its own Spheres, and no one's own Corruption with those: picking one picks the other.
 * @param {HTMLSelectElement} changed
 */
function pairPoints(changed) {
  const sphere = /** @type {HTMLSelectElement|null} */ (changed.form?.querySelector("select[name=sphere]") ?? null);
  const point = /** @type {HTMLSelectElement|null} */ (changed.form?.querySelector("select[name=point]") ?? null);
  if (!sphere || !point || changed.name === "weapon") return;
  const item = (/** @type {HTMLSelectElement} */ s) => s.selectedOptions.item(0)?.dataset.item ?? "";
  if (changed === point && item(point) && item(point) !== item(sphere)) {
    const fit = [...sphere.options].find((o) => o.dataset.item === item(point));
    if (fit) {
      sphere.value = fit.value;
      sphere.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }
  holdCorruption(point, "own" in (sphere.selectedOptions.item(0)?.dataset ?? {}));
  const stray = item(point) !== item(sphere) && [...sphere.options].some((o) => o.dataset.item && o.dataset.item === item(point));
  if (point.selectedOptions.item(0)?.disabled || stray) point.value = "";
}

/**
 * One ability's points go into an attack: picking another for the roll or for the damage picks it in the other place too.
 * The books say so of any one attack while speaking of its damage (SotS pp. 51 and 359); that the points on the roll count too is our reading.
 * The one that followed can be picked again by hand, and the window then says what the book holds.
 * @param {HTMLFormElement} form
 * @param {HTMLElement} [changed]
 */
function oneAbility(form, changed) {
  const note = /** @type {HTMLElement|null} */ (form.querySelector(".sots-roll-one-ability"));
  const point = /** @type {HTMLSelectElement|null} */ (form.querySelector("select[name=point]"));
  const boost = /** @type {HTMLSelectElement|null} */ (form.querySelector("select[name=boost]"));
  if (!note) return;
  const idOf = (/** @type {HTMLSelectElement|null} */ s) => s?.value.split(":", 1)[0] ?? "";
  const otherPick = () => {
    if (changed === point) return boost;
    return changed === boost ? point : null;
  };
  const other = otherPick();
  const picked = changed && other ? idOf(/** @type {HTMLSelectElement} */ (changed)) : "";
  if (other?.value && picked && idOf(other) !== picked && !("followed" in /** @type {HTMLElement} */ (changed).dataset)) {
    const same = [...other.options].find((o) => o.value.split(":", 1)[0] === picked);
    if (same) {
      other.dataset.followed = "";
      other.value = same.value;
      other.dispatchEvent(new Event("change", { bubbles: true }));
    }
  }
  const corrupt = Number(/** @type {HTMLInputElement|null} */ (form.querySelector("[name=corruption]"))?.value) > 0;
  const from = [point?.selectedOptions.item(0)?.hasAttribute("data-corruption") ? "corruption" : idOf(point), idOf(boost), corrupt ? "corruption" : ""];
  note.hidden = new Set(from.filter(Boolean)).size < 2;
}

/** What an option of a pick list holds besides its value. */
const pickedData = (/** @type {HTMLSelectElement|null} */ select) => select?.selectedOptions.item(0)?.dataset ?? {};

/**
 * What the attack may hurt follows its Sphere: the hero's pick where the Sphere
 * can affect it, and the other with its price. A staff's costs nothing.
 * @param {HTMLSelectElement} changed
 */
export function pairTrack(changed) {
  const { form } = changed;
  const track = /** @type {HTMLSelectElement|null} */ (form?.querySelector("select[name=track]") ?? null);
  if (!form || !track) return;
  const sphere = pickedData(form.querySelector("select[name=sphere]"));
  const can = [...track.options].filter((o) => !sphere.tracks || sphere.tracks.split(",").includes(o.value));
  // a track the rules keep shut is left out while the Sphere can do another
  const left = can.filter((o) => "free" in sphere || !("shut" in o.dataset));
  const why = (/** @type {HTMLOptionElement} */ o) => {
    if ((left.length ? left : can).includes(o)) return "";
    return locks(can.includes(o) ? "shut" : "sphere");
  };
  for (const o of track.options) hold(o, why(o));
  settle(track);
  if (changed.name === "sphere" || track.selectedOptions.item(0)?.disabled) track.value = (left[0] ?? can[0]).value;
  priceTrack(form, "free" in sphere || !("price" in pickedData(track)), "own" in sphere);
}

/**
 * The price of the track picked, and the Corruption it leaves for the roll.
 * @param {HTMLFormElement} form
 * @param {boolean} free whether the track costs nothing
 * @param {boolean} lent whether an item's own points go with the Sphere
 */
function priceTrack(form, free, lent) {
  const row = /** @type {HTMLElement|null} */ (form.querySelector(".sots-roll-price"));
  if (!row) return;
  row.hidden = free;
  // a point paid for the choice is not there for the roll
  const paid = !free && /** @type {HTMLInputElement} */ (row.querySelector("input")).checked ? Number(row.dataset.price) : 0;
  const point = /** @type {HTMLSelectElement|null} */ (form.querySelector("select[name=point]"));
  if (!point) return;
  const rest = Number(row.dataset.left) - paid;
  const why = (/** @type {HTMLOptionElement} */ o) => {
    if (lent) return locks("ownSphere");
    return Number(o.value.split(":", 2)[1]) > rest ? locks("left", { n: Math.max(0, rest) }) : "";
  };
  for (const o of point.options) if ("corruption" in o.dataset) hold(o, why(o));
  settle(point);
  if (point.selectedOptions.item(0)?.disabled) point.value = "";
}

/**
 * What the track and weapon picked on a board meet: the Threshold, what the sheet says of it, and its picks.
 * @param {HTMLFormElement} form
 * @returns {{met: number|null, says: string, html: string}|undefined}
 */
export function standsFor(form) {
  const mets = JSON.parse(/** @type {HTMLElement|null} */ (form.querySelector(".sots-roll-mets"))?.dataset.mets ?? "{}");
  const of = (/** @type {string} */ name) => /** @type {HTMLSelectElement|null} */ (form.querySelector(`select[name=${name}]`))?.value;
  return mets[of("track") ?? Object.keys(mets)[0]]?.[of("weapon") ?? ""];
}

/**
 * Shows what the attack now meets: its picks, what the sheet says of it, and the Threshold.
 * @param {HTMLFormElement} form
 * @param {{met: number|null, says: string, html: string}} now
 */
function showMet(form, now) {
  const picks = form.querySelector(".sots-sum:has([name=difficulty]) .sots-sum-pieces");
  // what was picked by hand stays while the values it was picked from do
  if (picks && picks.getAttribute("data-from") !== now.html) {
    picks.innerHTML = now.html;
    picks.setAttribute("data-from", now.html);
  }
  const line = form.querySelector(".sots-roll-met");
  if (line) line.textContent = now.says;
  const input = /** @type {HTMLInputElement|null} */ (form.querySelector("[name=difficulty]"));
  if (!input || now.met === null) return;
  const caption = input.closest(".form-group")?.querySelector("label");
  const track = /** @type {HTMLSelectElement|null} */ (form.querySelector("select[name=track]"))?.value;
  if (caption && track) caption.textContent = board("Threshold", { track: t(`Track.${track}`) });
  input.value = String(now.met);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

// another weapon, Sphere or track picked: the Threshold it meets goes into the Difficulty
document.addEventListener("change", (event) => {
  const select = /** @type {HTMLSelectElement} */ (event.target);
  const { form } = select;
  if (!form || !["weapon", "sphere", "point", "track", "freeTrack"].includes(select.name) || !select.closest(".sots-roll-dialog")) return;
  pairPoints(select);
  pairTrack(select);
  if (select.name === "point" || select.name === "freeTrack") return;
  const now = standsFor(form);
  if (now) showMet(form, now);
});

document.addEventListener("click", (event) => {
  const button = closestTo(event.target, ".sots-roll-dialog [data-level]");
  const input = /** @type {HTMLInputElement|null} */ (button?.closest("form")?.querySelector("[name=difficulty]") ?? null);
  if (!button || !input) return;
  input.value = String(button.dataset.level);
  input.dispatchEvent(new Event("input", { bubbles: true }));
});

document.addEventListener("input", (event) => {
  const input = /** @type {HTMLInputElement} */ (event.target);
  if (input.name !== "difficulty" || !input.closest(".sots-roll-dialog")) return;
  const levels = /** @type {HTMLElement|null} */ (input.closest("form")?.querySelector(".sots-roll-levels") ?? null);
  if (!levels) return;
  const list = JSON.parse(levels.dataset.levels ?? "[]");
  const now = input.value === "" ? "" : levelOf(Number(input.value), list);
  for (const [i, el] of [...levels.children].entries()) el.setAttribute("aria-pressed", String(list[i].name === now));
});

/**
 * Works the final Difficulty out from what the board holds, and what the die needs for it.
 * @param {HTMLFormElement} form
 */
export function refresh(form) {
  const final = /** @type {HTMLInputElement|null} */ (form.querySelector("[name=final]"));
  const base = /** @type {HTMLInputElement|null} */ (form.querySelector("[name=difficulty]"));
  if (!final || !base) {
    refreshOdds(form);
    return;
  }
  if (base.value === "") {
    final.value = "";
    refreshOdds(form);
    return;
  }
  let bonus = Number(final.dataset.base);
  // the points of the ability itself go on the die, not off the Difficulty
  for (const el of /** @type {NodeListOf<HTMLInputElement>} */ (form.querySelectorAll("[data-each]:not([name=spend], [name=sanctum])"))) bonus += int(el.value);
  bonus -= pickedSum(form);
  for (const el of form.querySelectorAll("option:checked[data-adds], input:checked[data-adds]")) if (!el.closest("[data-die]")) bonus += Number(/** @type {HTMLElement} */ (el).dataset.adds);
  final.value = String(finalOf(Math.trunc(Number(base.value)), bonus));
  refreshOdds(form);
}

/** The fields that change the die or what a hit does, not the Difficulty. */
const NOT_DIFFICULTY = new Set(["spend", "sanctum", "maneuver", "puts", "putsBy", "putsLasts", "help", "aid", "boost", "boostPoints", "damageModifier", "effect"]);

/**
 * The damage a hit adds follows the weapon, and what is ticked besides; what was typed over it stays added.
 * @param {HTMLFormElement} form
 */
function refreshDamage(form) {
  const damage = /** @type {HTMLInputElement|null} */ (form.querySelector("[name=damageModifier]"));
  // a best thing in life that sets the drawbacks of no ranks aside gives their damage back; a blow from hiding adds its own
  let lifts = 0;
  for (const el of form.querySelectorAll("option:checked[data-lifts], input:checked[data-lifts]")) lifts += Number(/** @type {HTMLElement} */ (el).dataset.lifts);
  const plain = pickedData(form.querySelector("select[name=weapon]")).damage ?? damage?.dataset.plain;
  if (!damage || plain === undefined) return;
  const own = String(Number(plain) + lifts);
  if (own === damage.dataset.own) return;
  damage.value = String(Number(damage.value || 0) + Number(own) - Number(damage.dataset.own));
  damage.dataset.own = own;
}

/**
 * The final Difficulty follows every choice above it until it is typed over;
 * a choice made after that works it out again.
 */
for (const kind of ["input", "change"]) {
  document.addEventListener(kind, (event) => {
    const from = /** @type {HTMLInputElement|HTMLSelectElement} */ (event.target);
    const form = from.closest(".sots-roll-dialog") ? from.form : null;
    const final = /** @type {HTMLInputElement|null} */ (form?.querySelector("[name=final]") ?? null);
    if (!form || !final) return;
    const flag = /** @type {HTMLInputElement|null} */ (form.querySelector("[name=finalTyped]"));
    if (from === final) {
      if (!flag) final.insertAdjacentHTML("afterend", '<input type="hidden" name="finalTyped" value="1">');
      refreshOdds(form);
      return;
    }
    oneAbility(form, event.type === "change" ? from : undefined);
    if (NOT_DIFFICULTY.has(from.name)) {
      refreshOdds(form);
      return;
    }
    flag?.remove();
    refreshDamage(form);
    refresh(form);
  });
}

// a maneuver does no damage of its own and gives no ally any (core p. 72): what adds to damage goes while one is typed
document.addEventListener("input", (event) => {
  const input = /** @type {HTMLInputElement} */ (event.target);
  if (input.name !== "maneuver" || !input.closest(".sots-roll-dialog")) return;
  for (const el of /** @type {NodeListOf<HTMLElement>} */ (input.form?.querySelectorAll(".sots-roll-hurts") ?? [])) el.hidden = input.value.trim() !== "";
});

// another pool picked: the pile goes no higher than what is in it
document.addEventListener("change", (event) => {
  const select = /** @type {HTMLSelectElement} */ (event.target);
  // the only pool there is stands in a hidden field, with nothing to pick
  if (!select.matches(".sots-roll-dialog select[name=pool]")) return;
  const input = /** @type {HTMLInputElement|null} */ (select.form?.querySelector("[name=spend]") ?? null);
  const { max, each, dot, ring } = select.selectedOptions.item(0)?.dataset ?? {};
  if (!input || !max) return;
  input.max = max;
  input.dataset.each = each ?? "1";
  const row = /** @type {HTMLElement|null} */ (input.closest(".sots-points"));
  if (dot) row?.style.setProperty("--sots-extras-dot", dot);
  row?.classList.toggle("is-ringed", Boolean(ring));
  if (ring) row?.style.setProperty("--sots-extras-ring", ring);
  input.value = String(Math.min(Number(input.value) || 0, Number(max)));
  input.dispatchEvent(new Event("input", { bubbles: true }));
});
