/**
 * A scene told as a montage, such as a journey: round by round, one hero's
 * player names a threat, the next makes it worse, and a third tells how the
 * heroes came through. The scene screen shows the rounds on any scene whose
 * type says montage; the GM picks who has each turn, asks them in the chat
 * and may note what they said. The rounds are kept on the Scene.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { listOf } from "./beats.mjs";
import { MONTAGE, montageTurns } from "./scene-flag.mjs";

/** @typedef {{who: string[], said: string[]}} Round whose turn each part is, by the hero's id, empty for the GM; and what was said */

const TURNS = ["threat", "worse", "solved"];

/**
 * @param {string} key
 * @param {Record<string, string>} [data]
 */
const t = (key, data) => game.i18n?.format(`SOTS-EXTRAS.Montage.${key}`, data) ?? key;

/**
 * @param {any} scene
 * @returns {Round[]}
 */
const roundsOf = (scene) => listOf(scene?.getFlag(MODULE_ID, "montage")).map((r) => ({ who: Array.from({ length: MONTAGE }, (_, i) => String(r?.who?.[i] ?? "")), said: Array.from({ length: MONTAGE }, (_, i) => String(r?.said?.[i] ?? "")) }));

/**
 * @param {any} scene
 * @param {Round[]} rounds
 */
const keep = (scene, rounds) => scene?.setFlag(MODULE_ID, "montage", rounds);

/**
 * The rounds as the scene screen shows them.
 * @param {any} scene
 * @param {{id: string, name: string}[]} table the heroes
 */
export const montageView = (scene, table) => ({
  scene: String(scene?.id ?? ""),
  rounds: roundsOf(scene).map((r, at) => ({
    at,
    label: t("Round", { n: String(at + 1) }),
    turns: TURNS.map((key, i) => ({
      i,
      label: t(`Turn.${key}`),
      said: r.said[i],
      who: [{ id: "", name: t("Gm"), on: !table.some((h) => h.id === r.who[i]) }, ...table.map((h) => ({ id: h.id, name: h.name, on: h.id === r.who[i] }))],
    })),
  })),
});

/**
 * Another round, its turns going on round the table.
 * @param {any} scene
 * @param {string[]} heroes
 */
export const addRound = (scene, heroes) => keep(scene, [...roundsOf(scene), { who: montageTurns(heroes, roundsOf(scene)), said: Array.from({ length: MONTAGE }, () => "") }]);

/**
 * @param {any} scene
 * @param {number} at
 */
export const dropRound = (scene, at) => keep(scene, roundsOf(scene).filter((_, i) => i !== at));

/**
 * Who has a turn, or what they said.
 * @param {any} scene
 * @param {number} at the round
 * @param {number} turn
 * @param {"who"|"said"} key
 * @param {string} value
 */
export const editTurn = (scene, at, turn, key, value) => keep(scene, roundsOf(scene).map((r, i) => (i === at ? { ...r, [key]: r[key].with(turn, value) } : r)));

/**
 * Puts a turn's question to the table in the chat, after what was said in the round so far.
 * @param {any} scene
 * @param {number} at the round
 * @param {number} turn
 */
export async function askTurn(scene, at, turn) {
  const round = roundsOf(scene)[at];
  if (!round) return;
  const esc = (/** @type {string} */ s) => foundry.utils.escapeHTML(s);
  const name = String(game.actors?.get(round.who[turn])?.name ?? t("Gm"));
  const before = round.said.slice(0, turn).filter(Boolean).map((s) => `<blockquote>${esc(s)}</blockquote>`).join("");
  await foundry.documents.ChatMessage.create(/** @type {any} */ ({ speaker: { alias: String(scene.name) }, content: `<div class="sots-extras sots-montage-ask">${before}<p>${esc(t(`Ask.${TURNS[turn]}`, { name }))}</p></div>` }));
}
