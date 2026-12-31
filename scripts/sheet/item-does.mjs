/**
 * What a piece of gear does, in boxes on its line: one colour protects, another works
 * against a foe, the rest is quiet. Filled, or a frame round a coloured token,
 * is pressed (item-acts.mjs); an outline counts by itself. What is
 * pressed on and off is filled while it is on, and faint while it is not.
 */
import { ABILITY_ITEM } from "./ability-item.mjs";
import { groupColor, placeOf } from "./ability-groups.mjs";
import { signed } from "./how-math.mjs";
import { pipsHtml } from "./pips.mjs";
import { notedAs, nowOf, readyOf } from "../rules/effects.mjs";
import { nameOf, rowSays } from "../rules/ranks.mjs";
import { turns } from "../rules/ranks-math.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { paletteColor } from "../rules/table-store.mjs";
import { exposedBy, isOn, ranksOn, rollsOf, usesOf } from "../rules/worn.mjs";
import { esc, textOf, words } from "../text.mjs";
import { int } from "../numbers.mjs";

/** @typedef {"defense"|"offense"|"other"|"ability"} Side */
/** @typedef {{label: string, side: Side, act?: string, row?: number, turns?: boolean, holds?: boolean, color?: string, cover?: boolean, tip?: string}} Box act: what a press does; row: the row of the item's own list it is for; turns: a press turns it on and off; holds: the item's uses are its; color: its tokens' */

const t = words("GearDoes");

/**
 * The boxes of the numbers and ticks in gear's own fields.
 * @type {[string, Side, Partial<Box>?][]}
 */
const FIELDS = [
  ["armor", "defense"], ["grit", "defense"], ["meets", "defense"], ["half", "defense", { holds: true }], ["recoil", "defense"], ["cures", "defense", { holds: true }],
  ["maneuver", "offense"], ["spheres", "other"], ["corruption", "other"], ["pool", "other", { holds: true }], ["eases", "other"], ["sway", "other"],
];
/** The fields that hold words: they count once there are any. */
const WORDS = new Set(["spheres", "cures"]);

/**
 * @param {any} item
 * @returns {Box[]}
 */
function fieldBoxes(item) {
  const open = exposedBy(item);
  /** @type {Box[]} */
  const exposed = open ? [{ label: t("exposed", { n: open }), side: "other", act: "turnOn", turns: true }] : [];
  if (item.type === ABILITY_ITEM) return item.system?.kind === "attack" ? [{ label: t("damage", { n: signed(int(item.system.damage?.modifier)) }), side: "offense" }, ...exposed] : exposed;
  if (item.type !== "equipment") return [];
  const fields = item.system?.fields ?? {};
  const given = (/** @type {string} */ key) => (WORDS.has(key) ? Boolean(textOf(fields[key]).trim()) : int(fields[key]) > 0);
  const rolls = rollsOf(item);
  return [
    ...exposed,
    ...FIELDS.filter(([key]) => given(key)).map(([key, side, more]) => ({ label: t(key, { n: int(fields[key]) }), side, ...(WORDS.has(key) ? { tip: textOf(fields[key]) } : {}), ...more })),
    ...(int(fields.favor) > 0 ? [{ label: t("favor"), side: /** @type {const} */ ("ability"), act: "use", holds: true, color: paletteColor("uses") }] : []),
    ...(rolls ? [{ label: textOf(fields.rolls), side: /** @type {const} */ ("other"), act: "use", holds: true }] : []),
  ];
}

/** An effect as its box names it: with its number, where the rules hold one. */
const effectSays = (/** @type {string} */ id) => {
  const ready = readyOf(id);
  return ready ? `${ready.name}${ready.n === null ? "" : ` ${ready.how === "add" ? signed(ready.n) : ready.n}`}` : (notedAs(id)?.name ?? "");
};

/** What it takes off a fire, where the rules say. */
const damps = () => (int(rulesValues().gearFire) ? ` ${signed(-int(rulesValues().gearFire))}` : "");

/**
 * The box of one row of the item's list.
 * @param {any} item
 * @param {import("../rules/ranks-math.mjs").Row} r
 * @param {number} row
 * @returns {Box}
 */
function rowBox(item, r, row) {
  const what = String(r.what);
  if (r.kind === "points") return { label: `${nameOf(item.parent, r.to)}${r.n > 1 ? ` ${r.n}` : ""}`, side: "ability", act: "use", row, holds: true, color: groupColor(placeOf(r.to)?.group ?? "") };
  if (r.kind === "self" || r.kind === "target") return { label: effectSays(what), side: r.kind === "self" ? "other" : "offense", act: "use", row, holds: true };
  if (r.kind !== "opens") return { label: rowSays(item, r), side: "other", ...(turns(r) ? { act: "turnOn", turns: true } : {}) };
  if (what === "cover") return { label: t("cover"), side: "other", cover: true, color: paletteColor("cover"), tip: t("CoverTip") };
  return { label: what === "damp" ? t("damp") + damps() : t("burn"), side: what === "damp" ? "other" : "offense", act: "use", row, holds: true };
}

/**
 * All an item does, a box each; only the first that may hold its uses does.
 * @param {any} item it, or its line in a compendium's index
 * @returns {Box[]}
 */
export function doesOf(item) {
  let held = false;
  return [...fieldBoxes(item), ...ranksOn(item).map((r, i) => rowBox(item, r, i))].filter((b) => b.label).map((b) => {
    const holds = Boolean(b.holds) && !held;
    held ||= holds;
    return { ...b, holds };
  });
}

/** The same in words, for a list to pick from. */
export const doesSays = (/** @type {any} */ item) => doesOf(item).map((b) => b.label).join(", ");

/** The cover someone has on Health now, 0 for none; and the most the rules give. */
export const coverNow = (/** @type {any} */ actor) => ({ now: Math.max(0, int(nowOf(actor).cover?.health)), most: Math.max(0, int(rulesValues().coverMost)) });

/**
 * The tokens of cover, each a button where it can be set.
 * @param {any} item
 * @param {boolean} still
 */
function coverTokens(item, still) {
  const { now, most } = coverNow(item.parent);
  if (still) return pipsHtml({ rating: 0, pool: now, room: most - now, color: paletteColor("cover"), label: `${t("cover")} ${now}` });
  return Array.from({ length: most }, (_, i) => `<button type="button" class="sots-pip ${i < now ? "filled" : ""}" data-action="cover" data-n="${i + 1}" aria-pressed="${i < now}" aria-label="${esc(`${t("cover")} ${i + 1}`)}"></button>`).join("");
}

/**
 * The uses an item has left, in its box: coloured where a press spends one, in the box's own colour where something else does.
 * @param {any} item
 * @param {Box} box
 */
function useTokens(item, box) {
  const u = box.holds ? usesOf(item) : null;
  if (!u) return box.side === "ability" ? pipsHtml({ rating: 1, pool: 1, color: box.color, label: "" }) : "";
  return pipsHtml({ rating: u.most, pool: u.left, color: box.act ? box.color || paletteColor("uses") : "currentcolor", label: words("Uses")("Left", { n: u.left, most: u.most }) });
}

/**
 * How a box looks: what it is for, whether it is pressed, and whether it counts now.
 * @param {any} item
 * @param {Box} b
 */
function lookOf(item, b) {
  if (b.turns && !isOn(item)) return "is-off";
  const u = b.holds ? usesOf(item) : null;
  const press = (b.act || b.cover) && b.side !== "ability" ? " is-press" : "";
  return `is-${b.side}${press}${u && !u.ready && u.left ? " is-resting" : ""}`;
}

/**
 * What a box says when it is hovered.
 * @param {any} item
 * @param {Box} b
 */
function tipOf(item, b) {
  if (b.tip || !b.act) return b.tip ?? "";
  if (b.turns) return t(isOn(item) ? "TurnOff" : "TurnOn");
  const say = words("Uses");
  const u = b.holds ? usesOf(item) : null;
  if (!u) return say("Plain", { item: item.name });
  return say(u.ready || !u.left ? "Left" : "LeftRests", { n: u.left, most: u.most });
}

/**
 * The boxes of an item, as markup.
 * @param {any} item a hero's
 * @param {{still?: boolean}} [how] still: for reading alone
 */
export const doesHtml = (item, { still = false } = {}) => doesOf(item).map((b) => {
  const tip = tipOf(item, still ? { ...b, act: "" } : b);
  const says = `class="sots-does ${lookOf(item, b)}" ${tip ? `data-tooltip="${esc(tip)}"` : ""}`;
  const inside = esc(b.label) + (b.cover ? `<span class="sots-does-tokens" style="--sots-extras-dot: ${esc(b.color)}">${coverTokens(item, still)}</span>` : useTokens(item, b));
  if (!b.act || still) return `<span ${says}>${inside}</span>`;
  return `<button type="button" ${says} data-action="${b.act}" ${b.row === undefined ? "" : `data-row="${b.row}"`} ${b.turns ? `aria-pressed="${isOn(item)}"` : ""}>${inside}</button>`;
}).join("");

/** Whether one of its boxes shows how often it can still be used, and one is pressed to use it. */
export const showsUses = (/** @type {any} */ item) => doesOf(item).some((b) => b.holds);
