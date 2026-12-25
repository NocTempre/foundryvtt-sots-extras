/**
 * The Party sheet's Pools tab: the Refresh tokens with all that adds, holds or
 * discards them, and the party's other pools. The GM alone changes them; a
 * hero takes a Refresh token beside an ability (refresh.mjs).
 */
import { asking, award, endScene, release, unused, worthMore } from "../rules/refresh.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { paletteColor } from "../rules/table-store.mjs";
import { words } from "../text.mjs";
import { whole } from "../numbers.mjs";
import { add, move, remove, update } from "./lists.mjs";
import { pipsHtml } from "./pips.mjs";
import { addTokens, changePartyPools, changeRefresh, otherPools, refreshPool } from "./pools.mjs";
import { tower } from "./tower.mjs";

/** What a challenge is worth by its size, and what a hero's scene without a fight is: rules values. */
const SIZES = /** @type {const} */ (["awardSmall", "awardMiddling", "awardGreat", "awardGreatest"]);
const QUIET = /** @type {const} */ (["quietLeast", "quietMost"]);

/** What a dragged pool says it is. */
export const POOL_DRAG = "sots-extras-pool";

const t = words("Refresh");

/**
 * What the tab shows.
 * @param {any[]} heroes the party's
 * @param {Set<string>} idle those left out of the scene without a fight, by id
 * @param {boolean} shapes whether the pen is on
 */
export function poolsContext(heroes, idle, shapes) {
  const rules = /** @type {Record<string, unknown>} */ (rulesValues());
  const pool = refreshPool();
  const label = words("Rules.Value");
  const gm = Boolean(game.user?.isGM);
  const [value, held] = [whole(pool?.value), whole(pool?.held)];
  const active = heroes.filter((a) => !idle.has(a.id)).length;
  const others = otherPools().map((p) => {
    const name = p.name || words("Sheet")("NewPool");
    return { ...p, name, points: p.value || p.max, pips: pipsHtml({ rating: p.max, pool: p.value, label: words("Party.Pools")("Left", { name, n: p.value }) }) };
  });
  return {
    gm,
    edits: gm && shapes,
    color: paletteColor("refresh"),
    says: t("Says", { n: value }),
    name: pool?.name ?? "",
    value,
    pile: tower(value),
    held,
    ended: gm && asking(),
    unused: unused(),
    rate: whole(rules.refreshRate) > 0,
    sizes: SIZES.filter((k) => whole(rules[k])).map((k) => ({ n: rules[k], label: label(k) })).concat(worthMore().map(({ key, n }) => ({ n, label: t(`Villain.${key}`) }))),
    heroes: heroes.map((a) => ({ id: a.id, name: a.name, on: !idle.has(a.id) })),
    active,
    rates: [...new Set(QUIET.map((k) => whole(rules[k])).filter(Boolean))].map((each) => ({ each, n: each * active })),
    others,
    lists: others.length > 0 || (gm && shapes),
  };
}

/** The number typed beside a button; an empty box is where to type it. */
function typed(/** @type {HTMLElement} */ target) {
  const box = /** @type {HTMLInputElement|null} */ (target.parentElement?.querySelector("input[type=number]"));
  if (!box?.value) box?.focus();
  return whole(box?.value);
}

const poolOf = (/** @type {HTMLElement} */ el) => el.closest("[data-pool]")?.getAttribute("data-pool") ?? "";

/**
 * What the tab's buttons do, by their `data-do`; only for a GM.
 * @type {Partial<Record<string, (target: HTMLElement, back: boolean, active: number) => unknown>>}
 */
const DOES = {
  step: ({ dataset }) => {
    const left = unused();
    return changeRefresh((pool) => ({ value: Math.max(0, pool.value + Number(dataset.step)), ...(left ? {} : { ended: false }) }));
  },
  solve: (target) => award("Solved", whole(target.dataset.n ?? typed(target))),
  quiet: (target, _back, many) => {
    const each = whole(target.dataset.n ?? typed(target));
    return award("Quiet", many * each, { many, each });
  },
  release: () => release(),
  endScene: ({ dataset }) => endScene(Boolean(dataset.keep)),
  spend: (target, back) => addTokens(poolOf(target), back ? 1 : -1),
  remove: (target) => changePartyPools((pools) => remove("pools", pools, poolOf(target))),
};

/**
 * @param {PointerEvent} event
 * @param {HTMLElement} target
 * @param {number} active how many heroes the scene without a fight counts
 */
export async function onPools(event, target, active) {
  event.preventDefault();
  const back = event.button === 2;
  // only a pool's own points answer the right button
  if (game.user?.isGM && (!back || target.dataset.do === "spend")) await DOES[String(target.dataset.do)]?.(target, back, active);
}

/** A name or number typed on the tab: the Refresh tokens', or another pool's. */
export async function typePool(/** @type {HTMLInputElement} */ input) {
  if (!game.user?.isGM) return;
  const field = String(input.dataset.poolField);
  // an emptied count is no count: what was there stays
  if (field === "value" && !input.value.trim()) {
    input.value = input.defaultValue;
    return;
  }
  const change = { [field]: field === "name" ? input.value.trim() : whole(input.value) };
  const id = poolOf(input);
  // a pool never holds more than its most, whichever of the two is typed
  const kept = (/** @type {import("./lists.mjs").Pool} */ pool) => {
    const next = { ...pool, ...change };
    return { ...change, value: next.max ? Math.min(next.value, next.max) : next.value };
  };
  await (id ? changePartyPools((pools) => update("pools", pools, id, kept(/** @type {import("./lists.mjs").Pool} */ (pools.find((p) => p.id === id) ?? pools[0])))) : changeRefresh(() => change));
  // the same number again draws nothing new
  if (field === "value") input.value = String((id ? otherPools().find((p) => p.id === id) : refreshPool())?.value ?? 0);
}

/** Another pool of the party's, to be named. */
export const addPool = (/** @type {string} */ id) => changePartyPools((pools) => add("pools", pools, id, { name: words("Sheet")("NewPool") }));

/** A pool dragged onto another takes its place; the Refresh tokens stay first. */
export const movePool = (/** @type {string} */ id, /** @type {string} */ onto) => changePartyPools((pools) => (pools[0].id === onto || pools[0].id === id ? pools : move("pools", pools, id, onto)));
