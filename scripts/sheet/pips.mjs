/**
 * A row of pips: a pool's points, one pip each, ten to a line. Those there are
 * full, those picked to be spent now dashed, those spent a ring with a dot. A
 * row longer than a line says its count after it.
 */
import { inGroups } from "./homes.mjs";
import { esc } from "../text.mjs";

const LINE = 10;

/**
 * @param {{rating: number, pool: number, picked?: number, room?: number, color?: string, ring?: string, once?: boolean, label: string}} row pool: what is there, the picked among them; room: the open places after them; color: from the rules' tables, the ink where there is none; ring: the colour of what paid for them, round each one, spent or not; once: gone when used, in the colour of a use; label: what a screen reader says
 */
export function pipsHtml({ rating, pool, picked = 0, room = 0, color = "", ring = "", once = false, label }) {
  const there = Math.max(0, Math.trunc(pool) || 0);
  const all = Math.max(there, Math.trunc(rating) || 0);
  const kept = there - Math.min(there, Math.max(0, Math.trunc(picked) || 0));
  const pips = Array.from({ length: all }, (_, i) => {
    const lookOf = () => {
      if (i < kept) return "filled";
      return i < there ? "staged" : "spent";
    };
    return `<i class="sots-pip ${ring ? "is-ringed " : ""}${once ? "is-use " : ""}${lookOf()}"></i>`;
  }).join("") + '<i class="sots-pip"></i>'.repeat(Math.max(0, room));
  const style = [color && `--sots-extras-dot: ${esc(color)}`, ring && `--sots-extras-ring: ${esc(ring)}`].filter(Boolean).join("; ");
  return `<span class="sots-pip-row${ring ? " is-ringed" : ""}" role="img" aria-label="${esc(label)}" ${style ? `style="${style}"` : ""}><span>${pips}</span>${all > LINE ? `<b>${kept}</b>` : ""}</span>`;
}

/**
 * What a price holds back, from the left: each point a pip with a ring round
 * it, in its payer's colour, with a dot once it is spent. A place nothing pays for is empty.
 * @param {{places: number, parts: {n: number, color: string}[], spent: boolean, label: string}} row
 */
export function ringedPips({ places, parts, spent, label }) {
  const paid = parts.flatMap(({ n, color }) => Array.from({ length: Math.max(0, n) }, () => `<i class="sots-pip is-ringed ${spent ? "spent" : "filled"}" style="--sots-extras-dot: ${esc(color)}"></i>`));
  const open = '<i class="sots-pip is-ringed"></i>'.repeat(Math.max(0, places - paid.length));
  return `<span class="sots-pip-row is-ringed" role="img" aria-label="${esc(label)}"><span>${paid.join("")}${open}</span></span>`;
}

/** Points past this fold into one group and how many times it stands there; a cost past it makes no groups. */
const FOLDS = 12;

/**
 * Points in groups of what one thing costs: each full group ringed, the open
 * places of the next one dashed. A cost of 0 makes a plain row.
 * @param {{n: number, size: number, color?: string, label: string}} row
 */
export function groupedPips({ n, size, color = "", label }) {
  if (size < 1 || size > FOLDS) return pipsHtml({ rating: n, pool: n, color, label });
  const { groups, over } = inGroups(n, size);
  const pip = (/** @type {number} */ count, /** @type {string} */ kind) => `<i class="sots-pip ${kind}"></i>`.repeat(count);
  const full = `<span class="sots-pip-group is-full">${pip(size, "filled")}</span>`;
  const folds = n > FOLDS && groups > 1;
  const rest = over || !groups ? `<span class="sots-pip-group">${pip(over, "filled")}${pip(size - over, "staged")}</span>` : "";
  return `<span class="sots-pip-groups" role="img" aria-label="${esc(label)}" ${color ? `style="--sots-extras-dot: ${esc(color)}"` : ""}>${folds ? `${full}<b>× ${groups}</b>` : full.repeat(groups)}${rest}</span>`;
}
