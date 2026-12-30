/**
 * What the roll windows say of who is targeted, what an attack meets there, and who may not act.
 */
import { targetsNow } from "./card-store.mjs";
import { piecesOf } from "./pieces.mjs";
import { saveValue } from "./board-save.mjs";
import { THRESHOLD } from "./damage-math.mjs";
import { getTable } from "../rules/table-store.mjs";
import { comparedTo, levelOf, levelsOf } from "../rules/levels.mjs";
import { goodFor } from "./temporary.mjs";
import { coverEntries, fight, rangeEntries } from "../rules/field.mjs";
import { esc, words } from "../text.mjs";

const t = words("Roll");
const how = words("How");
const board = words("Board");

/** An attack in a fight needs someone to meet; outside one it rolls for the table to read. */
export const noTarget = () => Boolean(fight()) && !targetsNow().length;

/** What the window says of a hero who is defeated: the rules leave them nothing to do here, and the GM may let them. */
export const saysOut = (/** @type {any} */ actor, /** @type {boolean} */ out, /** @type {string} */ key) => (out ? `<p class="sots-roll-missing">${esc(game.i18n?.format(`SOTS-EXTRAS.Defeat.${key}`, { name: actor.name }) ?? key)}</p>` : "");

/** What the window says of points lent for one use: the GM judges whether it fits. */
export const saysGood = (/** @type {any} */ item) => (goodFor(item) ? `<p>${esc(game.i18n?.format("SOTS-EXTRAS.Temporary.GoodFor", { what: goodFor(item) }) ?? "")}</p>` : "");

/** What the window says where an attack has nobody to meet. */
export const saysNoTarget = (/** @type {boolean|undefined} */ missing) => (missing ? `<p class="sots-roll-missing">${esc(t("NoTarget"))}</p>` : "");

/** Their picks' labels, by key. */
export const labelled = (/** @type {import("./test-facts.mjs").On|undefined} */ on) => ({ ...on?.offers, ...Object.fromEntries((on?.rows ?? []).map((r) => [String(r.key), { label: String(on?.label), entries: [] }])) });

/** The actor of the only target; null with none, or several. */
export const oneTarget = (at = targetsNow()) => (at.length === 1 ? (/** @type {any} */ (foundry.utils.fromUuidSync(at[0].uuid))?.actor ?? null) : null);

/** @typedef {NonNullable<ReturnType<typeof import("./card-hits.mjs").targetDifficulty>>} Stood what an attack meets */

/**
 * The picks of what a target stands behind and how far off it is.
 * @param {Stood|null} stood
 * @param {string} ability
 * @param {number[]} reach
 * @param {number} most the last band it can be thrown to
 */
export const stoodPieces = (stood, ability, reach, most) =>
  stood
    ? piecesOf(stood.rows, {
        cover: { label: how("Piece.cover"), entries: coverEntries(), value: String(stood.rows.find((r) => r.key === "cover")?.n ?? 0) },
        range: { label: how("Piece.range"), entries: rangeEntries(ability, reach, most), value: stood.at ? String(stood.at) : "" },
      })
    : [];

/** The attacker's own cover, which is in their way too. */
export const ownCoverList = () => (coverEntries().length ? { ownCover: { label: how("Piece.ownCover"), entries: coverEntries().filter((e) => e.n > 0) } } : {});

/** The Difficulty a test has when nobody sets one; blank while the system has none. */
export function usualDifficulty() {
  try {
    const usual = game.settings?.get("investigator", "defaultTestDifficulty");
    return usual ?? "";
  } catch {
    // no such setting on this system version: leave it to the GM
    return "";
  }
}

/** How a Difficulty stands to the usual one, in words. */
export const thanUsual = (/** @type {number} */ n, /** @type {number|string} */ usual = usualDifficulty()) => (usual === "" ? "" : how(`Than.${comparedTo(levelsOf(getTable("difficulty")), Number(usual), n)}`));

/**
 * A target's Threshold in words, for a player who may not see the number.
 * @param {number|undefined} n
 * @param {"health"|"morale"} track
 * @param {number|string} usual the Difficulty a test has when nobody sets one
 */
export const inWords = (n, track, usual) =>
  n === undefined || usual === "" ? "" : how("Words", { track: t(`Track.${track}`), than: thanUsual(n, usual) });

/**
 * A Threshold typed over, for the target's own sheet. One a boost or a special stands in for is not the sheet's to write.
 * @param {Stood|null} stood
 * @param {"health"|"morale"} track
 * @param {Record<string, any>} now
 * @param {any} [target] whose sheet it is
 */
export function saveStood(stood, track, now, target = oneTarget()) {
  const at = `system.stats.${THRESHOLD[track]}`;
  return target && stood && foundry.utils.getProperty(target, at) === stood.own ? saveValue(target, at, now.difficulty, board("Threshold", { track: t(`Track.${track}`) })) : [];
}

/** What a sheet says apart from its numbers, such as a range out of reach. */
export const notesOf = (/** @type {Stood|null} */ stood) => (stood?.rows ?? []).filter((r) => r.n === undefined).map((r) => r.text).join(", ");

/**
 * The quick reference's levels as buttons that set the Difficulty; none while the levels are unset.
 * @param {number|string} difficulty
 */
export function levelPicks(difficulty) {
  const levels = levelsOf(getTable("difficulty"));
  if (!levels.length) return "";
  const now = difficulty === "" ? "" : levelOf(Number(difficulty), levels);
  return `<div class="sots-roll-levels" data-levels="${esc(JSON.stringify(levels))}">${levels.map((l) => `<button type="button" data-level="${l.n}" aria-pressed="${l.name === now}"><b>${l.n}</b> <span>${esc(l.name)}</span></button>`).join("")}</div>`;
}
