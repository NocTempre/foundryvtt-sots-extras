/**
 * A spell of the sorcerer's own making. The player says what it does, what it
 * takes first (time, helpers, a sacrifice), and the Corruption they and the GM
 * agree on. Against things, or with nobody to resist it, the points are all it
 * takes; against someone it is a Maneuver, so it goes on to the Sorcery test
 * with its words and points filled in.
 */
import { abilityKey } from "../sheet/abilities.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { rollTest } from "../sheet/test-roll.mjs";
import { isCorruption } from "./corruption-cost.mjs";
import { ask, pay, spent, stack, wordsField } from "./curses.mjs";
import { optionOn } from "./option-on.mjs";
import { rulesValues } from "./rules.mjs";
import { hallFor, hallNote, poolWith } from "./sanctum.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";
import { postCard } from "../chat.mjs";

const t = words("Spells");

/** Whether the rules say what Corruption does to its sorcerer, so that a spell has its price. */
export const spellsOffered = () => typeof rulesValues().internalBase === "number";

/** Whether an attack can be a Maneuver that takes points of Corruption, as a spell against someone is. */
const resisted = () => typeof rulesValues().attackSpendBonus === "number" && (typeof rulesValues().maneuverLoss === "number" || optionOn("maneuverTest"));

/**
 * @param {any} item the hero's Corruption
 */
export async function castSpell(item) {
  const pool = poolWith(item);
  if (!isCorruption(item) || pool < 1) return;
  const actor = item.parent;
  const sorcery = resisted() ? actor.items.find((/** @type {any} */ i) => i.type === "generalAbility" && abilityKey(i, MODULE_ID) === "sorcery") : null;
  const got = await ask(
    t("Title", { name: actor.name }),
    `${wordsField(t("Does"), "effect")}${wordsField(t("Takes"), "takes")}${stack(1, pool)}${hallNote(item)}${sorcery ? `<label class="checkbox"><input type="checkbox" name="against" value="1" ${game.user?.targets.size ? "checked" : ""}> ${esc(t("Against"))}</label><div class="sots-spell-partial">${wordsField(t("Partial"), "partial")}</div>` : ""}`,
    t("Cast"),
    (form) => {
      const partial = /** @type {HTMLElement|null} */ (form.querySelector(".sots-spell-partial"));
      if (partial) partial.hidden = !new FormData(form).get("against");
    },
  );
  if (!got) return;
  const said = (/** @type {string} */ key) => String(got[key] ?? "").trim();
  const [effect, takes, partial, points] = [said("effect") || t("Unsaid"), said("takes"), said("partial"), spent(pool, got.points)];
  if (sorcery && got.against) {
    const maneuver = partial ? t("Both", { effect, partial }) : effect;
    // the test takes its points from one of the two: the hero's own where there are enough
    const hall = points > int(item.system.pool) ? hallFor(item) : null;
    // nothing is paid until the test is rolled
    if (!(await rollTest(sorcery, { board: true, spell: { maneuver, point: hall ? `${hall.entry}:${Math.min(points, hall.n)}` : `${item.id}:${points}` } }))) return;
    if (!takes) return;
  } else await pay(item, points, [], said("effect"));
  await postCard(actor, `<p><b>${esc(t("Says", { name: actor.name, n: points }))}</b></p><p>${esc(effect)}</p>${takes ? `<p><b>${esc(t("Takes"))}:</b> ${esc(takes)}</p>` : ""}`, { kind: "corruption" });
}
