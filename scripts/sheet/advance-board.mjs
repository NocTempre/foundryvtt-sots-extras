/**
 * The Advancement window: a line for every ability a hero can raise, with its
 * own tokens, paid from the hero's Advancement points or from the temporary
 * ranks the party shares. What a line costs can be typed over.
 */
import { boardHead, stackField } from "./board-parts.mjs";
import { pipsHtml } from "./pips.mjs";
import { ask } from "./rolls.mjs";
import { stackHtml } from "./stack.mjs";
import { temporaryIcon } from "./temporary.mjs";
import { paletteColor, paletteIcon } from "../rules/table-store.mjs";
import { esc, words } from "../text.mjs";
import { hold, settle } from "../locks.mjs";
import { whole } from "../numbers.mjs";
import { WIDTHS } from "../window-size.mjs";

/** @typedef {{key: string, name: string, have: number, step: 1|-1, price: number, most: number, color: string, heading: string, temporary?: boolean}} Line most: the ranks it can move at all; price: for a rank, none for a temporary ability */
/** @typedef {import("../rules/fate-math.mjs").Ranked & {color: string}} Movable */

const t = words("Homes.Advance");

/**
 * What the points on a line make of it.
 * @param {Line} x
 * @param {number} n
 */
const shown = (x, n) => {
  const to = x.have + n * x.step;
  const [kept, all] = [Math.min(x.have, to), Math.max(x.have, to)];
  return `${pipsHtml({ rating: all, pool: all, picked: all - kept, color: x.color, label: `${x.name} ${x.have}${n ? ` → ${to}` : ""}` })}<span class="sots-rise-now">${x.have}${n ? ` → <b>${to}</b>` : ""}</span>`;
};

/** What is left of the ranks a temporary ability has. */
const leftOver = (/** @type {Line} */ x, /** @type {number} */ n) => `${pipsHtml({ rating: x.most, pool: x.most, picked: n, color: paletteColor("temporary"), label: t("RanksLeft", { n: x.most - n }) })}<small>${esc(t("RanksLeft", { n: x.most - n }))}</small>`;

const points = (/** @type {number} */ left, /** @type {number} */ cost) => `<b>${esc(t("Points"))}</b>${pipsHtml({ rating: left, pool: left, picked: cost, color: paletteColor("advance"), label: t("LeftSays", { n: left - cost }) })}<span>${cost ? `${left} − ${cost} = ` : ""}${esc(t("RanksLeft", { n: left - cost }))}</span>`;

/** @param {Movable[]} abilities */
function moveLine(abilities) {
  const list = (/** @type {(a: Movable) => boolean} */ keep) => `<option value=""></option>${["general", "track", "investigative"].map((kind) => `<optgroup label="${esc(t(`Kinds.${kind}`))}" data-kind="${kind}">${abilities.filter((a) => a.kind === kind && keep(a)).map((a) => `<option value="${esc(a.id)}">${esc(`${a.name} ${a.rating}`)}</option>`).join("")}</optgroup>`).join("")}`;
  return `<div class="sots-move-line"><select name="moveFrom" aria-label="${esc(t("From"))}">${list((a) => a.rating > 0)}</select><i class="fa-solid fa-arrow-right" inert></i><select name="moveTo" aria-label="${esc(t("To"))}">${list(() => true)}</select><div class="sots-move-tax"><span>${esc(t("Tax"))}</span>${stackHtml({ name: t("Tax"), label: t("Tax"), value: 0, max: 99, input: 'name="moveTax"', pile: "" })}</div><div class="sots-move-ranks" hidden><output data-from></output><span class="sots-split-row"><span data-pips></span><input type="range" name="moveStays" min="0" step="1" value="0"></span><output data-to></output></div></div>`;
}

/**
 * Draws a move as one row of pips: the ranks that stay left of the bar in
 * their ability's colour, those of the other ability right of it. A rank that
 * crosses the bar takes the other's colour, and is dashed as points on the move are.
 * @param {HTMLElement} line
 * @param {Movable[]} abilities
 * @param {boolean} fresh another ability was picked: one rank starts out moved
 */
function drawMove(line, abilities, fresh) {
  const [from, to] = ["moveFrom", "moveTo"].map((name) => abilities.find((a) => a.id === /** @type {HTMLSelectElement} */ (line.querySelector(`[name=${name}]`)).value));
  const row = /** @type {HTMLElement} */ (line.querySelector(".sots-move-ranks"));
  row.hidden = !from || !to || from === to;
  if (!from || !to || from === to) return;
  const bar = /** @type {HTMLInputElement} */ (row.querySelector("[name=moveStays]"));
  const all = from.rating + to.rating;
  bar.max = String(all);
  // ranks only cross from the first ability to the second
  bar.value = String(fresh ? from.rating - 1 : Math.min(whole(bar.value), from.rating));
  const stays = whole(bar.value);
  const says = `${from.name} ${from.rating} → ${stays}, ${to.name} ${to.rating} → ${all - stays}`;
  bar.setAttribute("aria-label", from.name);
  bar.setAttribute("aria-valuetext", says);
  bar.title = says;
  row.style.setProperty("--sots-extras-of", String(all));
  row.style.setProperty("--sots-extras-from", from.color || "var(--sots-extras-ink)");
  row.style.setProperty("--sots-extras-to", to.color || "var(--sots-extras-ink)");
  const pips = (/** @type {number} */ n, /** @type {string} */ side) => `<i class="sots-split-pip ${side}"></i>`.repeat(n);
  /** @type {HTMLElement} */ (row.querySelector("[data-pips]")).innerHTML = pips(stays, "is-from") + pips(from.rating - stays, "is-to is-moved") + pips(to.rating, "is-to");
  /** @type {HTMLElement} */ (row.querySelector("[data-from]")).textContent = String(stays);
  /** @type {HTMLElement} */ (row.querySelector("[data-to]")).textContent = String(all - stays);
}

/** Works out what moving ranks costs from the lines picked, unless the GM typed a price since. */
function drawPrice(/** @type {HTMLElement} */ part, /** @type {HTMLInputElement} */ price, /** @type {string} */ changed, /** @type {number} */ cost) {
  if (changed === "moveTax") delete price.dataset.typed;
  if (changed === "moveCost") price.dataset.typed = "true";
  if (price.dataset.typed) return;
  const picked = [...part.querySelectorAll(".sots-move-line")].some((x) => [...x.querySelectorAll("select")].every((pick) => pick.value));
  const taxes = [.../** @type {NodeListOf<HTMLInputElement>} */ (part.querySelectorAll("[name=moveTax]"))].reduce((sum, el) => sum + whole(el.value), 0);
  price.value = String(picked ? cost + taxes : 0);
  price.dispatchEvent(new Event("input", { bubbles: true }));
}

/** @typedef {{price: number, finished: number, abilities: Movable[]}} Move price: from the second finished adventure on; finished: how many the hero has */

/** Moving ranks is free between the first adventure and the second (SotS p. 99). */
const moveCost = (/** @type {number} */ price, /** @type {number} */ finished) => (finished > 1 ? price : 0);

/**
 * Keeps the part that moves ranks in step.
 * @param {HTMLElement} part
 * @param {Move} move
 */
function followMoves(part, { price: full, abilities }) {
  part.querySelector("[data-sots-move-more]")?.addEventListener("click", (e) => {
    /** @type {HTMLElement} */ (e.currentTarget).insertAdjacentHTML("beforebegin", moveLine(abilities));
  });
  part.addEventListener("input", (e) => {
    const field = /** @type {HTMLInputElement} */ (e.target);
    const line = /** @type {HTMLElement|null} */ (field.name === "moveStays" ? field.closest(".sots-move-line") : null);
    if (line) drawMove(line, abilities, false);
  });
  part.addEventListener("change", (e) => {
    const field = /** @type {HTMLSelectElement} */ (e.target);
    // General ranks go to General abilities, Investigative to Investigative
    const to = /** @type {HTMLSelectElement|null} */ (field.name === "moveFrom" ? field.parentElement?.querySelector("[name=moveTo]") : null);
    const kind = abilities.find((a) => a.id === field.value)?.kind;
    for (const g of to?.querySelectorAll("optgroup") ?? []) hold(g, kind && g.dataset.kind !== kind ? words("Lock.Why")("otherKind") : "");
    if (to) settle(to);
    if (to?.selectedOptions.item(0)?.closest("optgroup")?.disabled) to.value = "";
    const line = /** @type {HTMLElement|null} */ (/^move(?:From|To)$/u.test(field.name) ? field.closest(".sots-move-line") : null);
    if (line) drawMove(line, abilities, true);
    // the first line picked brings the price, and each line its tax, for the GM to type over
    const price = /** @type {HTMLInputElement|null} */ (part.querySelector("[name=moveCost]"));
    const cost = moveCost(full, whole(/** @type {HTMLInputElement|null} */ (part.querySelector("[name=finished]"))?.value));
    const says = part.querySelector("summary");
    if (field.name === "finished" && says) says.textContent = t("Move", { n: cost });
    if (price) drawPrice(part, price, field.name, cost);
  });
}

/**
 * Asks which ranks a hero takes, and which move.
 * @param {{name: string, left: number, lines: Line[], move: Move|null}} hero left: Advancement points; move: none while the rules do not price it
 * @returns {Promise<{rises: {key: string, n: number, cost: number}[], moves: import("../rules/fate-math.mjs").Move[], moveCost: number, finished: number}|null>}
 */
export async function askRises({ name, left, lines, move }) {
  const row = (/** @type {Line} */ x) =>
    `<div class="sots-rise" data-rise="${esc(x.key)}" style="--sots-extras-dot: ${esc(x.color || "var(--sots-extras-ink)")}"><span class="sots-rise-name">${esc(x.name)}</span><span class="sots-rise-have">${shown(x, 0)}</span>${stackHtml({ name: x.name, value: 0, max: x.temporary ? x.most : Math.min(x.most, Math.floor(left / x.price)), input: `name="n:${esc(x.key)}"`, pile: "data-roll-now" })}${x.temporary ? `<span class="sots-rise-left">${leftOver(x, 0)}</span>` : `<label class="sots-rise-cost">${esc(t("Cost"))}<input type="number" min="0" step="1" value="0" name="c:${esc(x.key)}"></label>`}</div>`;
  const [bought, shared] = [lines.filter((x) => !x.temporary), lines.filter((x) => x.temporary)];
  const headings = [...new Set(bought.map((x) => x.heading))];
  const content = `${boardHead({ name, color: paletteColor("advance"), icon: paletteIcon("advance") })}${
    bought.length || move ? `<fieldset class="sots-rises"><legend>${esc(t("WithPoints"))}</legend><div class="sots-rise-points">${points(left, 0)}</div><div class="sots-rise-list" data-endless>${headings.map((h) => `<h4>${esc(h)}</h4>${bought.filter((x) => x.heading === h).map(row).join("")}`).join("")}</div>${move ? `<details class="sots-moves"><summary>${esc(t("Move", { n: moveCost(move.price, move.finished) }))}</summary>${stackField({ name: "finished", label: t("Finished"), value: move.finished, color: paletteColor("advance") })}${moveLine(move.abilities)}<button type="button" class="sots-more" data-sots-move-more><i class="fa-solid fa-plus" inert></i> ${esc(t("Another"))}</button>${stackField({ name: "moveCost", label: t("Cost"), value: 0, color: paletteColor("advance") })}<p class="hint">${esc(t("MoveHint"))}</p></details>` : ""}</fieldset>` : ""
  }${shared.length ? `<fieldset class="sots-rises"><legend>${temporaryIcon()}${esc(t("WithParty"))}</legend>${shared.map(row).join("")}</fieldset>` : ""}`;
  const got = await ask(t("SpendTitle", { name }), content, t("Spend"), {}, {
    cls: "sots-advancing",
    width: WIDTHS.form,
    many: ["moveFrom", "moveTo", "moveStays"],
    follow: (form) => {
      const field = (/** @type {string} */ kind, /** @type {Line} */ x) => /** @type {HTMLInputElement} */ (form.elements.namedItem(`${kind}:${x.key}`));
      /** @type {Map<string, number>} */
      const drawn = new Map();
      const follow = (/** @type {Event} */ event) => {
        const at = /** @type {Partial<HTMLInputElement>} */ (event.target).name ?? "";
        const moved = lines.find((x) => at === `n:${x.key}`);
        // a cost typed over stays until the line's own ranks move
        if (moved && !moved.temporary && drawn.get(moved.key) !== whole(field("n", moved).value)) field("c", moved).value = String(whole(field("n", moved).value) * moved.price);
        const cost = bought.reduce((sum, x) => sum + whole(field("c", x).value), whole(/** @type {HTMLInputElement|null} */ (form.elements.namedItem("moveCost"))?.value));
        const line = form.querySelector(".sots-rise-points");
        if (line) line.innerHTML = points(left, Math.min(left, cost));
        for (const x of lines) {
          const [input, n] = [field("n", x), whole(field("n", x).value)];
          const stack = /** @type {HTMLElement} */ (input.closest(".sots-rise"));
          // what the points still reach
          if (!x.temporary) input.max = String(Math.min(x.most, n + Math.floor(Math.max(0, left - cost) / x.price)));
          const more = /** @type {HTMLButtonElement|null} */ (stack.querySelector("[data-stack='1']"));
          if (more) more.disabled = n >= Number(input.max);
          if (drawn.get(x.key) === n) continue;
          drawn.set(x.key, n);
          const have = stack.querySelector(".sots-rise-have");
          if (have) have.innerHTML = shown(x, n);
          const rest = stack.querySelector(".sots-rise-left");
          if (rest) rest.innerHTML = leftOver(x, Math.min(x.most, n));
        }
      };
      form.addEventListener("input", follow);
      const part = /** @type {HTMLElement|null} */ (form.querySelector(".sots-moves"));
      if (part && move) followMoves(part, move);
    },
  });
  if (!got) return null;
  const [from, to, stays] = ["moveFrom", "moveTo", "moveStays"].map((k) => /** @type {string[]} */ (/** @type {any} */ (got)[k]));
  return {
    rises: lines.map((x) => ({ key: x.key, n: Math.min(x.most, whole(got[`n:${x.key}`])), cost: whole(got[`c:${x.key}`]) })).filter((r) => r.n),
    moves: from.map((id, i) => ({ from: id, to: to[i], points: Math.max(0, (move?.abilities.find((a) => a.id === id)?.rating ?? 0) - whole(stays[i])), forced: Boolean(got["forced.moveTo"]) })),
    moveCost: whole(got.moveCost),
    finished: whole(got.finished),
  };
}
