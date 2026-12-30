/**
 * What the GM may do to a hero with a point of an Enemy's (core p. 210): make
 * a maneuver against them harder, one of theirs easier to survive, or a hit on
 * them a die worse. The book's number fills in; the GM may type another, and
 * the point is a line in the chat with an Undo.
 */
import { rulesValues } from "../rules/rules.mjs";
import { change } from "../rules/undo.mjs";
import { sayFaction } from "./faction-line.mjs";
import { read, update } from "./lists.mjs";
import { MODULE_ID } from "./pack.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";

const t = words("Enemy");

/** The rules value each use of a point takes its number from. */
const USES = /** @type {const} */ ({ raise: "enemyRaise", die: "enemyDice", ease: "enemyEase" });
/** @typedef {keyof typeof USES} Use */

const listOf = (/** @type {any} */ hero) => hero?.getFlag?.(MODULE_ID, "sheet")?.allegiances;

/** A hero's Enemies with a point left, their Grudge points among them. */
const enemiesOf = (/** @type {any} */ hero) => (game.user?.isGM && hero?.type === "pc" ? read("allegiances", listOf(hero)).filter((e) => e.side === "against" && e.pool + e.unranked > 0) : []);

/**
 * The pick of an Enemy's point and what it does, for the GM; empty while the hero has none or the rules say no number.
 * @param {any} hero
 * @param {Use[]} uses
 */
export function enemyFields(hero, uses) {
  const rules = /** @type {Record<string, any>} */ (rulesValues());
  const options = enemiesOf(hero).flatMap((e) => uses.filter((u) => int(rules[USES[u]])).map((u) => `<option value="${esc(e.id)}|${u}" data-n="${int(rules[USES[u]])}">${esc(t(u, { name: e.name || "…" }))}</option>`));
  if (!options.length) return "";
  return `<div class="form-group"><label>${esc(t("Label"))}</label><div class="form-fields"><select name="enemy"><option value="" data-n="">${esc(game.i18n?.localize("SOTS-EXTRAS.Pick.Off") ?? "")}</option>${options.join("")}</select><input type="number" name="enemyBy" min="0" step="1" value="" aria-label="${esc(t("By"))}" hidden></div></div>`;
}

/**
 * What the fields say, by its use; none where nothing was picked.
 * @param {Record<string, any>} got
 * @returns {{id: string, use: Use, n: number}|null}
 */
export function readEnemy(got) {
  const [id, use] = String(got.enemy ?? "").split("|", 2);
  const n = Math.max(0, int(got.enemyBy));
  return id && use && n ? { id, use: /** @type {Use} */ (use), n } : null;
}

/**
 * Takes the point: one with no rank first.
 * @param {any} hero
 * @param {string} id the Enemy's line
 */
export async function payEnemy(hero, id) {
  const entry = enemiesOf(hero).find((e) => e.id === id);
  if (!entry) return;
  const less = entry.unranked ? { unranked: entry.unranked - 1 } : { pool: entry.pool - 1 };
  await sayFaction(hero, entry, await change(hero, { [`flags.${MODULE_ID}.sheet.allegiances`]: update("allegiances", listOf(hero), id, less) }));
}

export function registerEnemyPoints() {
  document.addEventListener("change", (event) => {
    const pick = /** @type {HTMLSelectElement} */ (event.target);
    if (pick.name !== "enemy" || !pick.closest(".sots-roll-dialog")) return;
    const by = /** @type {HTMLInputElement|null} */ (pick.form?.elements.namedItem("enemyBy") ?? null);
    if (!by) return;
    by.value = pick.selectedOptions.item(0)?.dataset.n ?? "";
    by.hidden = !pick.value;
  });
}
