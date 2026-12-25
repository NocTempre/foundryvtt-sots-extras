/**
 * A chase that ends in blows: everyone in it, each with how far off they start,
 * put into a fight the GM then starts as any other. The book gives no ranges
 * here, so the picks are a proposal and the GM's to change first.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { actorOf, nameList } from "./chase.mjs";
import { losersOf } from "./chase-math.mjs";
import { bandNames } from "./field.mjs";
import { pairKey } from "./fight-math.mjs";
import { isFoe } from "./sides.mjs";
import { esc, words } from "../text.mjs";
import { gmIds, postCard } from "../chat.mjs";

/** @typedef {import("./chase-math.mjs").Contest} Contest */
/** @typedef {import("./chase-math.mjs").Row} Row */

const t = words("Pursuit");
/** Where each starts, as a band of the ranges table counted from the nearest. */
const { NEAR, OWN, MIDDLE, FAR } = { NEAR: 1, OWN: 2, MIDDLE: 3, FAR: 4 };

/**
 * Who won, who the ranges are measured from, and how far from them everyone starts.
 * @param {Contest} c
 */
function plan(c) {
  const caught = c.rows.filter((r) => r.side === "a" && r.out?.why === "caught");
  const late = (/** @type {Row} */ r) => Boolean(r.out && ["behind", "lost", "left"].includes(r.out.why));
  const whichWinners = () => {
    if (c.fight === "none") return [];
    return c.fight ? c.rows.filter((r) => !r.out && r.side === c.fight) : c.rows.filter((r) => (caught.length ? r.side === "b" && !late(r) : r.side === "a" && r.out?.why !== "caught"));
  };
  const winners = whichWinners();
  // of those who lost, only who fights is in it
  const out = new Set(c.fight ? [] : losersOf(c).filter((r) => c.choices[r.id] !== "fight").map((r) => r.id));
  const inIt = c.rows.filter((r) => !out.has(r.id) && (r.out?.why !== "away" || !caught.length));
  const from = [...winners, ...inIt].find((r) => actorOf(r)?.type === "pc") ?? winners.at(0) ?? inIt.at(0);
  const start = (/** @type {Row} */ r) => {
    if (r.side === from?.side) return late(r) ? FAR : OWN;
    if (c.fight) return r.out ? FAR : MIDDLE;
    return late(r) ? FAR : NEAR;
  };
  return { winners, from, rows: inIt.map((r) => ({ ...r, at: r.id === from?.id ? 0 : start(r) })) };
}

/**
 * The step before the fight, or the fight itself.
 * @param {Contest} c
 * @param {"plan"|"open"} what plan: what the window shows; open: makes the fight
 * @param {Record<string, number>} [at] each one's band from the first, as picked
 * @returns {any}
 */
export function openFight(c, what, at = {}) {
  const { winners, from, rows } = plan(c);
  const names = bandNames();
  if (what === "open") return open(c, from, rows.map((r) => ({ ...r, at: at[r.id] ?? r.at })), winners);
  const bands = Object.fromEntries(names.map((n, i) => [i + 1, n]));
  return { first: winners.length ? t(winners.length > 1 ? "FirstOf" : "First", { names: nameList(winners) }) : t("FirstUsual"), from: from ? t("RangeFrom", { name: from.name }) : "", ranged: names.length > 0, rows: rows.filter((r) => r.id !== from?.id).map((r) => ({ id: r.id, name: r.name, img: actorOf(r)?.img, at: String(Math.min(names.length, r.at)), bands })) };
}

/**
 * Sets how far everyone is from everyone else.
 * @param {any} combat
 * @param {Row|undefined} from the one the ranges are measured from
 * @param {(Row & {at: number})[]} rows
 */
async function setRanges(combat, from, rows) {
  const top = bandNames().length;
  if (!top) return;
  const inFight = (/** @type {Row} */ r) => combat.combatants.find((/** @type {any} */ x) => x.actor?.uuid === r.uuid);
  // from the one they are measured from, as picked; two others on one side together, else as far as the farther
  const bandOf = (/** @type {Row & {at: number}} */ a, /** @type {Row & {at: number}} */ b) => {
    if (a.id === from?.id) return b.at;
    if (b.id === from?.id) return a.at;
    return a.side === b.side && a.at === b.at ? OWN : Math.max(a.at, b.at);
  };
  /** @type {Record<string, number>} */
  const ranges = { ...combat.getFlag(MODULE_ID, "field")?.ranges };
  for (const [i, a] of rows.entries()) {
    for (const b of rows.slice(i + 1)) {
      const [x, y] = [inFight(a), inFight(b)];
      if (x && y) ranges[pairKey(x.id, y.id)] = Math.min(top, Math.max(1, bandOf(a, b)));
    }
  }
  await combat.setFlag(MODULE_ID, "field", { ...combat.getFlag(MODULE_ID, "field"), ranges });
}

/**
 * Puts them into the scene's fight, with the ranges set: the one under way, or
 * one saved for a foe of the chase, or a new one.
 * @param {Contest} c
 * @param {Row|undefined} from
 * @param {(Row & {at: number})[]} rows
 * @param {Row[]} winners
 */
async function open(c, from, rows, winners) {
  const scene = /** @type {any} */ (globalThis).canvas?.scene;
  const tokenOf = (/** @type {Row} */ r) => scene?.tokens.find((/** @type {any} */ x) => x.actor?.uuid === r.uuid);
  const here = /** @type {any[]} */ (game.combats?.filter((/** @type {any} */ x) => x.scene?.id === scene?.id) ?? []);
  const foes = new Set(rows.filter((r) => actorOf(r)?.type !== "pc").map((r) => r.uuid));
  const saved = () => here.find((x) => !x.started && x.combatants.some((/** @type {any} */ y) => foes.has(y.actor?.uuid)));
  const combat = here.find((x) => x.active) ?? saved() ?? (await /** @type {any} */ (foundry.documents.Combat).implementation.create(/** @type {any} */ ({ scene: scene?.id ?? null })));
  if (!combat) return false;
  // made active, not made so: only that turns every seat's tracker to it from another fight
  if (!combat.active) await combat.activate();
  const inFight = (/** @type {Row} */ r) => combat.combatants.find((/** @type {any} */ x) => x.actor?.uuid === r.uuid);
  const missing = rows.filter((r) => actorOf(r) && !inFight(r));
  // a saved fight nobody has seen yet stays so until its first round shows all of it
  const unseen = !combat.started && combat.combatants.some(isFoe) && combat.combatants.filter(isFoe).every((/** @type {any} */ x) => x.hidden);
  if (missing.length) await combat.createEmbeddedDocuments("Combatant", missing.map((r) => ({ actorId: actorOf(r)?.id, ...(tokenOf(r) ? { tokenId: tokenOf(r).id, sceneId: scene.id } : {}), name: r.name, hidden: unseen && actorOf(r)?.type !== "pc" })));
  await setRanges(combat, from, rows);
  if (winners.length) await postCard(null, `<p>${esc(t(winners.length > 1 ? "FirstOf" : "First", { names: nameList(winners) }))}</p>`, { whisper: gmIds() });
  /** @type {any} */ (ui).sidebar?.changeTab("combat", "primary");
  return true;
}
