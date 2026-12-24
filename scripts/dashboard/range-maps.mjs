/**
 * The range maps of the fight screen: one for each hero, a very coarse canvas
 * with a column for each range, nearest first, and everyone else in it as a
 * coin. The one who is up has theirs on top and large; which others show is
 * each seat's own pick. A coin dragged to another column, or moved with the
 * arrow keys, says how far off it now is, and what that does to everyone else
 * is worked out and said (range-moves.mjs). Foes dropped on each other stand
 * together from then on, until their link is opened and one is dragged out.
 *
 * The coins are the carousel's own entries, which the tracker builds, so a
 * hover, a click and a double click on one do what they do there.
 */
import { openingView } from "./opening.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { abilityKey, roleOf } from "../sheet/abilities.mjs";
import { isAbilityItem, weaponsOf } from "../sheet/ability-item.mjs";
import { bandNames, rangeAt, reachOf, thrownTo } from "../rules/field.mjs";
import { pairKey, tooNear } from "../rules/fight-math.mjs";
import { toLoad } from "../rules/loading.mjs";
import { groupOf, isLocked, level, maybe, odd } from "../rules/range-math.mjs";
import { aroundOf, changeRanges, mayChange, rangesOf } from "../rules/range-moves.mjs";
import { nowOf } from "../rules/effects.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { mayUndo } from "../rules/undo.mjs";
import { getTable } from "../rules/table-store.mjs";
import { listOf, words } from "../text.mjs";
import { int } from "../numbers.mjs";
import { closestTo } from "../find.mjs";

/** How many of its effects a coin shows, and how far a press moves, in pixels, before it is a drag. */
const SHOWN = 3;
const DRAG = 6;

/** @typedef {{fight: string, shown: Set<string>, placing: Set<string>|null, only: boolean, arm: string}} Seat what this seat picked: whose maps show, before the first turn too; whether a drag corrects one range; the attack the columns are judged by */

const t = words("Maps");

/**
 * @returns {Seat}
 */
export const newSeat = () => ({ fight: "", shown: new Set(), placing: null, only: false, arm: "" });

/**
 * The attacks a hero can be judged by, each with a weapon it is made with.
 * @param {any} actor
 * @returns {{id: string, label: string, key: string, weapon: any}[]}
 */
const armsOf = (actor) =>
  actor.items.filter((/** @type {any} */ i) => i.type === "generalAbility" && roleOf(i, MODULE_ID).hurts.length).flatMap((/** @type {any} */ i) => {
    const key = abilityKey(i, MODULE_ID);
    const held = weaponsOf(actor, key);
    return (held.length ? held : [null]).map((w) => ({ id: `${i.id}.${w?.id ?? ""}`, label: w ? `${i.name}: ${w.name}` : String(i.name), key, weapon: w }));
  }).filter((/** @type {any} */ a) => reachOf(a.key, a.weapon).length);

/** Whether someone holds a shot ready that a step right up to them sets off. */
const hasShot = (/** @type {any} */ actor) =>
  (actor?.items?.contents ?? []).some((/** @type {any} */ i) => isAbilityItem(i, "attack") && i.system.ability === "warfare" && tooNear([...(i.system.ranges ?? [])], 1) && !toLoad(i));

/**
 * What the last change did, in words, for whoever may see those it names.
 * @param {any} combat
 * @param {Set<string>} seen
 */
function said(combat, seen) {
  const [field, around, bands] = [rangesOf(combat), aroundOf(combat), bandNames()];
  const band = (/** @type {number} */ n) => bands[n - 1] ?? "";
  const one = (/** @type {string} */ id) => String(combat.combatants.get(id)?.name ?? "");
  const all = (/** @type {string} */ id) => listOf(groupOf(field, id).filter((x) => seen.has(x)).map(one));
  const many = (/** @type {string} */ id) => (groupOf(field, id).filter((x) => seen.has(x)).length > 1 ? "Many" : "");
  const at = (/** @type {string} */ a, /** @type {string} */ b) => band(field.ranges[pairKey(a, b)] ?? 0);
  /** @type {{text: string, warn?: boolean}[]} */
  const lines = [];
  // a move of an earlier turn is no longer news
  const m = field.moved?.at === around.at ? field.moved : null;
  const up = around.up;
  if (!m || !seen.has(m.me) || !seen.has(m.to)) {
    if (up && seen.has(up)) lines.push({ text: t(`Idle${many(up)}`, { who: all(up) }) });
    else if (around.placing) lines.push({ text: t("Placing") });
  } else if (m.only) {
    lines.push({ text: t("Only", { a: one(m.me), b: all(m.to), now: band(m.n) }) });
  } else {
    const movedWord = () => {
      if (m.placed) return "Placed";
      return m.n < m.was ? "Toward" : "Away";
    };
    lines.push({ text: t(`${movedWord()}${many(m.me)}`, { who: all(m.me), whom: all(m.to), was: band(m.was), now: band(m.n) }) });
    for (const o of m.also) {
      if (!seen.has(o.id) || !seen.has(o.via)) continue;
      lines.push({ text: t(o.now < o.was ? "Nearer" : "Farther", { who: all(o.id), was: band(o.was), now: band(o.now), me: all(m.me), x: at(m.me, o.via), via: one(o.via), y: at(o.via, o.id) }) });
    }
    for (const o of m.picked) if (seen.has(o.ids[0])) lines.push({ text: t("Picked", { who: all(o.ids[0]), was: band(o.was), now: band(o.now) }) });
    if (!m.placed && !m.also.length && !m.picked.length && around.metres.length) lines.push({ text: t("Stay") });
    const allowed = int(rulesValues().moveRanges);
    const most = allowed && allowed + int(nowOf(combat.combatants.get(m.me)?.actor).move);
    if (most && field.used?.at === around.at && field.used.n > most) lines.push({ text: t("Over", { n: field.used.n, most }), warn: true });
    if (!m.placed && m.was > 1 && m.n === 1) {
      const mine = around.people.find((p) => p.id === m.me)?.side === "foe";
      for (const id of groupOf(field, m.to)) if (seen.has(id) && mine !== (around.people.find((p) => p.id === id)?.side === "foe") && hasShot(combat.combatants.get(id)?.actor)) lines.push({ text: t("Shot", { name: one(id) }), warn: true });
    }
  }
  const three = odd(field, around);
  if (three?.every((id) => seen.has(id))) lines.push({ text: t("Odd", { names: listOf(three.map(one)) }), warn: true });
  const may = m && mayChange(game.user, combat, { do: "along", id: "" }) ? maybe(field, around).filter((o) => seen.has(o.ids[0])) : [];
  return {
    lines,
    may: may.length && m ? { says: t(m.n < m.was ? "MayNearer" : "MayFarther", { who: all(m.me) }), picks: may.map((o) => ({ id: o.ids[0], label: t("MayPick", { who: all(o.ids[0]), now: band(o.now) }) })) } : null,
    undo: field.past.length > 0 && mayUndo(game.user),
  };
}

/** Whose map is on top: the hero who is up, or on another's turn the hero nearest to them. */
function topOf(/** @type {any} */ combat, /** @type {any[]} */ heroes) {
  const now = combat.combatant;
  if (!now) return null;
  if (heroes.includes(now)) return now;
  const { ranges } = rangesOf(combat);
  const off = (/** @type {any} */ h) => ranges[pairKey(String(h.id), String(now.id))] || Infinity;
  return heroes.reduce((a, b) => (off(b) < off(a) ? b : a), heroes[0]);
}

/** What a range means for the shot being judged. */
const reachSays = (/** @type {{out?: boolean, raise: number}} */ { out, raise }) => {
  if (out) return t("OutOfReach");
  return t(raise ? "Hard" : "InReach", { n: raise });
};

/**
 * The maps this seat sees, or null in a fight with no hero, or while the ranges have no names.
 * @param {any} combat
 * @param {any[]} turns the carousel's entries, those this seat may see
 * @param {Seat} seat
 */
export function mapsOf(combat, turns, seat) {
  // the ranges without a name end the maps, but for one somebody is in
  const names = bandNames();
  const bands = names.slice(0, Math.max(names.findLastIndex(Boolean) + 1, ...Object.values(rangesOf(combat).ranges)));
  const seen = new Set(turns.map((x) => String(x.id)));
  const heroes = combat.turns.filter((/** @type {any} */ c) => seen.has(String(c.id)) && c.actor?.type === "pc");
  if (!bands.length || !heroes.length) return null;
  const mine = heroes.filter((/** @type {any} */ c) => c.actor === game.user?.character).map((/** @type {any} */ c) => String(c.id));
  if (seat.fight !== combat.id) Object.assign(seat, { ...newSeat(), fight: String(combat.id), shown: new Set(mine) });
  const [field, around] = [rangesOf(combat), aroundOf(combat)];
  const top = topOf(combat, heroes);
  const placing = around.placing;
  if (placing) seat.placing ??= new Set(heroes.map((/** @type {any} */ c) => String(c.id)));
  const shown = placing ? /** @type {Set<string>} */ (seat.placing) : seat.shown;
  const arms = top && top === combat.combatant && top.isOwner ? armsOf(top.actor) : [];
  const arm = arms.find((a) => a.id === seat.arm) ?? arms.at(0);
  const distances = getTable("ranges").map((r) => int(r.distance));

  const mapOf = (/** @type {any} */ hero) => {
    const id = String(hero.id);
    const units = turns.filter((x) => x.id !== id && groupOf(field, x.id).find((g) => seen.has(g)) === x.id).map((x) => {
      const ids = groupOf(field, x.id).filter((g) => seen.has(g));
      const coins = ids.map((g) => turns.find((y) => y.id === g)).map((y) => ({
        ...y,
        map: id,
        at: field.ranges[pairKey(id, y.id)] ?? 0,
        ally: around.people.find((p) => p.id === y.id)?.side === "ally",
        led: field.moved && ((field.moved.me === id && field.moved.to === y.id) || (field.moved.me === y.id && field.moved.to === id)),
        // a player sees a foe's Health and Morale, and the rest is the GM's
        icons: [...(y.effects?.icons ?? [])].slice(0, SHOWN),
        moves: mayChange(game.user, combat, { do: "move", map: id, tok: y.id, n: 1 }),
      }));
      const locked = isLocked(field, x.id);
      return { key: x.id, at: coins[0].at, coins, many: coins.length > 1, locked, cap: coins.map((c) => c.name).join(" + "), link: coins.length > 1 && game.user?.isGM ? { id: x.id, label: t(locked ? "Linked" : "Unlinked", { names: listOf(coins.map((c) => String(c.name))) }) } : null };
    });
    const big = hero === top;
    const judged = big && arm ? { ability: arm.key, reach: reachOf(arm.key, arm.weapon), most: thrownTo(arm.weapon?.system.tags) } : null;
    return {
      ...turns.find((x) => x.id === id),
      big,
      label: t("Map", { name: String(hero.name) }),
      units: units.filter((u) => !u.at),
      zones: bands.map((name, i) => {
        const met = judged ? rangeAt(judged.ability, judged.reach, i + 1, judged.most) : null;
        return {
          n: i + 1, name, map: id,
          ends: distances[i] ? t("Ends", { n: distances[i] }) : "",
          met: met ? reachSays(met) : "",
          out: Boolean(met?.out), hard: Boolean(met?.raise),
          units: units.filter((u) => u.at === i + 1),
        };
      }),
    };
  };
  const opening = openingView(combat, turns);
  const maps = [...(top ? [top] : []), ...heroes.filter((/** @type {any} */ c) => c !== top && shown.has(String(c.id)))].map(mapOf);
  return {
    maps: opening && !opening.ranges ? [] : maps,
    opening,
    tools: !opening || opening.ranges,
    placing,
    gm: Boolean(game.user?.isGM),
    picks: heroes.length > 1 ? heroes.map((/** @type {any} */ c) => ({ ...turns.find((x) => x.id === c.id), shown: c === top || shown.has(String(c.id)), fixed: c === top })) : [],
    apart: placing && game.user?.isGM ? bands.map((name, i) => ({ n: i + 1, name, on: level(field, around) === i + 1 })) : [],
    said: said(combat, seen),
    only: !placing && { on: seat.only },
    arms: arms.length > 1 ? arms.map((a) => ({ id: a.id, label: a.label, on: a === arm })) : [],
  };
}

const coinOf = (/** @type {EventTarget|null} */ el) => closestTo(el, "[data-map-coin]");
const zoneOf = (/** @type {Element|null} */ el, /** @type {string} */ map) => /** @type {HTMLElement|null} */ (el?.closest(`[data-map-zone="${CSS.escape(map)}"]`) ?? null);

/**
 * Makes the maps of a drawn fight answer to a drag and the arrow keys, and
 * their buttons to a click. A click that ends a drag is no click on a coin.
 * @param {HTMLElement} root
 * @param {Seat} seat
 * @param {() => void} draw
 */
export function enlivenMaps(root, seat, draw) {
  const maps = /** @type {HTMLElement|null} */ (root.querySelector(".sots-range-maps"));
  if (!maps) return;
  /**
   * @param {string} map
   * @param {string} tok
   * @param {number} n
   */
  const go = (map, tok, n) => {
    void changeRanges({ do: "move", map, tok, n, only: seat.only });
  };
  maps.addEventListener("pointerdown", (event) => {
    const coin = coinOf(event.target);
    if (!coin?.classList.contains("is-movable") || event.button !== 0 || /** @type {HTMLElement} */ (event.target).closest("button")) return;
    drag(event, coin, go);
  });
  maps.addEventListener("keydown", (event) => {
    const coin = coinOf(event.target);
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step || !coin?.classList.contains("is-movable")) return;
    event.preventDefault();
    event.stopPropagation();
    const n = int(coin.dataset.at) + step;
    if (n >= 1 && n <= bandNames().length) go(String(coin.dataset.mapCoin), String(coin.dataset.combatantId), n);
  });
  maps.addEventListener("click", (event) => {
    const button = /** @type {HTMLElement|null} */ (/** @type {HTMLElement} */ (event.target).closest("[data-range-do]"));
    if (!button) return;
    event.stopPropagation();
    const { rangeDo: what, id = "", n } = button.dataset;
    if (what === "show") {
      const set = seat.placing && button.hasAttribute("data-placing") ? seat.placing : seat.shown;
      if (!set.delete(id)) set.add(id);
      draw();
    } else if (what === "apart") void changeRanges({ do: "apart", n: Number(n) });
    else if (what === "link" || what === "along") void changeRanges({ do: what, id });
    else if (what === "undo") void changeRanges({ do: "undo" });
  });
  maps.addEventListener("change", (event) => {
    const el = /** @type {HTMLInputElement|HTMLSelectElement} */ (event.target);
    if (el.dataset.rangeSeat === "only") seat.only = /** @type {HTMLInputElement} */ (el).checked;
    if (el.dataset.rangeSeat === "arm") {
      seat.arm = el.value;
      draw();
    }
  });
}

/**
 * Follows a coin from the press to the drop. The drop is looked up on the page, so a redraw meanwhile changes nothing.
 * @param {PointerEvent} from
 * @param {HTMLElement} coin
 * @param {(map: string, tok: string, n: number) => void} go
 */
function drag(from, coin, go) {
  const map = String(coin.dataset.mapCoin);
  const tok = String(coin.dataset.combatantId);
  const whole = /** @type {HTMLElement} */ (coin.closest(".sots-range-unit.is-locked") ?? coin);
  const foe = coin.classList.contains("is-foe") && Boolean(game.user?.isGM);
  /** @type {HTMLElement|null} */
  let ghost = null;
  const over = (/** @type {PointerEvent} */ e) => {
    const el = document.elementFromPoint(e.clientX, e.clientY);
    const on = coinOf(el);
    const onto = foe && on?.dataset.mapCoin === map && on.classList.contains("is-foe") && !whole.contains(on) && on.dataset.combatantId !== tok && on.dataset.group !== coin.dataset.group ? on : null;
    return { zone: zoneOf(el, map), onto };
  };
  const mark = (/** @type {Element|null} */ zone, /** @type {Element|null} */ onto) => {
    for (const [name, el] of /** @type {const} */ ([["is-over", zone], ["is-onto", onto]])) {
      for (const x of document.querySelectorAll(`.sots-range-maps .${name}`)) if (x !== el) x.classList.remove(name);
      el?.classList.add(name);
    }
  };
  const moved = (/** @type {PointerEvent} */ e) => {
    if (!ghost) {
      if (Math.hypot(e.clientX - from.clientX, e.clientY - from.clientY) < DRAG) return;
      ghost = document.createElement("div");
      ghost.className = "sots-extras sots-carousel sots-range-ghost";
      const copy = /** @type {HTMLElement} */ (whole.cloneNode(true));
      for (const x of [copy, ...copy.querySelectorAll("[id]")]) x.removeAttribute("id");
      ghost.append(copy);
      document.body.append(ghost);
      whole.classList.add("is-dragged");
    }
    ghost.style.left = `${e.clientX}px`;
    ghost.style.top = `${e.clientY}px`;
    const { zone, onto } = over(e);
    mark(zone, onto);
  };
  const done = (/** @type {PointerEvent} */ e) => {
    window.removeEventListener("pointermove", moved);
    window.removeEventListener("pointerup", done);
    window.removeEventListener("pointercancel", done);
    mark(null, null);
    if (!ghost) return;
    ghost.remove();
    whole.classList.remove("is-dragged");
    // the click that follows the drop is part of it
    const quiet = (/** @type {Event} */ x) => {
      x.stopPropagation();
    };
    window.addEventListener("click", quiet, { capture: true, once: true });
    setTimeout(() => {
      window.removeEventListener("click", quiet, { capture: true });
    }, 0);
    if (e.type !== "pointerup") return;
    const { zone, onto } = over(e);
    if (onto) void changeRanges({ do: "meet", map, tok, onto: String(onto.dataset.combatantId) });
    else if (zone) go(map, tok, Number(zone.dataset.n));
  };
  window.addEventListener("pointermove", moved);
  window.addEventListener("pointerup", done);
  window.addEventListener("pointercancel", done);
}
