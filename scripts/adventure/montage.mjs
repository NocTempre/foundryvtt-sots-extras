/**
 * A scene told as a montage, such as a journey: round by round, the players
 * tell its parts in turn. The montage table says which parts a kind has; the
 * scene or the beat picks its kind, or has parts of its own. The scene screen
 * shows the rounds; the GM picks who has each turn, asks them in the chat and
 * may note what they said. The rounds are kept on the Scene, each with the
 * parts it was begun with.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { beatsOf } from "./beats.mjs";
import { askedOf, follows, gmMay, montagePick, montageTurns, partsFrom, roundsFrom, startCustom } from "./montage-math.mjs";
import { CUSTOM } from "../pick-math.mjs";
import { getTable } from "../rules/table-store.mjs";
import { partWho } from "./montage-pick.mjs";
import { playerName } from "./scene-names.mjs";
import { esc, words } from "../text.mjs";
import { actorWith } from "../find.mjs";

/** @typedef {import("./montage-math.mjs").Part} Part */
/** @typedef {import("./montage-math.mjs").Round} Round */
/** @typedef {{montage?: string, montageParts?: Part[]}} Told a scene or a beat, as far as its montage goes */

const t = words("Montage");

const roundsOf = (/** @type {any} */ scene) => roundsFrom(scene?.getFlag(MODULE_ID, "montage"));

/** The last change begun: each waits for the one before it, so none is made to a montage read before that was stored. */
let last = Promise.resolve();

/** @param {() => Promise<unknown>|undefined} change */
function inTurn(change) {
  const done = last.then(async () => {
    await change();
  });
  last = done.catch(() => undefined);
  return done;
}

/**
 * @param {any} scene
 * @param {(rounds: Round[]) => Round[]} change
 */
const keep = (scene, change) => inTurn(() => scene?.setFlag(MODULE_ID, "montage", change(roundsOf(scene))));

const gone = () => String(game.i18n?.localize("SOTS-EXTRAS.Scene.Missing"));

/** What stands for whoever has a turn: the hero, or the GM or nobody yet. */
const teller = (/** @type {string} */ id, /** @type {Part} */ part) => (id ? String(actorWith(id)?.name ?? gone()) : t(gmMay(part) ? "Gm" : "Nobody"));

const kindOf = (/** @type {string} */ key) => getTable("montage").find((r) => r.key === key);

/** The parts a scene or a beat is told in. */
const partsOf = (/** @type {Told} */ told) => (told.montage === CUSTOM ? told.montageParts ?? [] : partsFrom(kindOf(String(told.montage))?.parts));

/** Who may have a turn: the heroes here, whoever has it though they have left the scene since, and the GM where the part says so. */
function takers(/** @type {{id: string, name: string}[]} */ table, /** @type {string} */ has, /** @type {Part} */ part) {
  const heroes = [...table, ...(has && table.every((h) => h.id !== has) ? [{ id: has, name: teller(has, part) }] : [])];
  return [{ id: "", name: teller("", part), on: !has }, ...heroes.map((h) => ({ id: h.id, name: h.name, on: h.id === has }))];
}

/**
 * The montage as the scene screen shows it: its kind, its own parts where it has them, and the rounds.
 * @param {any} scene
 * @param {Told} whole the scene
 * @param {(Told & {id: string})|undefined} beat the beat on show; its kind stands over the scene's
 * @param {{id: string, name: string}[]} table the heroes
 */
export function montageView(scene, whole, beat, table) {
  const told = beat?.montage ? beat : whole;
  const key = montagePick(told.montage);
  if (!key) return null;
  const kind = kindOf(key);
  const own = key === CUSTOM;
  return {
    scene: String(scene?.id ?? ""),
    beat: beat?.montage ? beat.id : "",
    name: own ? game.i18n?.localize("SOTS-EXTRAS.Pick.Custom") : String(kind?.name || kind?.key || t("Unknown")),
    page: own ? "" : String(kind?.page ?? ""),
    // what the kind is told by comes with a book, or is typed in the table
    toImport: own ? !getTable("montage").length : !kind,
    own,
    parts: own ? partsOf(told).map((p, at) => ({ ...p, at, picks: partWho(p.who) })) : [],
    ready: askedOf(partsOf(told)).length > 0,
    // those told here: another beat's stay with it
    rounds: roundsOf(scene).map((r, at) => ({ ...r, at })).filter((r) => r.beat === (beat?.montage ? beat.id : "")).map((r, n) => ({
      at: r.at,
      label: t("Round", { n: String(n + 1) }),
      turns: r.parts.map((part, i) => ({
        i,
        label: part.label || part.asks,
        asks: part.label ? part.asks : "",
        said: r.said[i],
        same: follows(r.parts, i) ? teller(r.who[i], r.parts[i - 1]) : "",
        who: takers(table, r.who[i], part),
      })),
    })),
  };
}

/**
 * Another round of the parts a scene or a beat is told in, its turns going on round the table.
 * @param {any} scene
 * @param {string} beat the beat's id, empty for the scene
 * @param {string[]} heroes
 */
export async function addRound(scene, beat, heroes) {
  await keep(scene, (rounds) => {
    const parts = askedOf(partsOf(toldIn(scene, beat)));
    return parts.length ? [...rounds, { beat, parts, who: montageTurns(heroes, rounds, parts), said: parts.map(() => "") }] : rounds;
  });
}

/** What a scene, or its beat of this id, holds of its montage. */
function toldIn(/** @type {any} */ scene, /** @type {string} */ beat) {
  const flag = scene?.getFlag(MODULE_ID, "adventure");
  return beat ? beatsOf(flag).find((b) => b.id === beat) ?? {} : { montage: montagePick(flag?.montage), montageParts: partsFrom(flag?.montageParts) };
}

/**
 * Changes the parts a scene or a beat has of its own.
 * @param {any} scene
 * @param {string} beat the beat's id, empty for the scene
 * @param {(parts: Part[]) => Part[]} change
 */
export const editParts = (scene, beat, change) => inTurn(() => {
  const parts = change(toldIn(scene, beat).montageParts ?? []);
  const sections = beatsOf(scene?.getFlag(MODULE_ID, "adventure"));
  return beat ? scene?.setFlag(MODULE_ID, "adventure.sections", sections.map((b) => (b.id === beat ? { ...b, montageParts: parts } : b))) : scene?.setFlag(MODULE_ID, "adventure.montageParts", parts);
});

/**
 * Drops a round, once the GM is sure where something was said in it.
 * @param {any} scene
 * @param {number} at
 */
export async function dropRound(scene, at) {
  const title = t("Remove");
  if (roundsOf(scene).at(at)?.said.some(Boolean) && !(await foundry.applications.api.DialogV2.confirm(/** @type {any} */ ({ classes: ["sots-extras", "sots-roll-dialog", "sots-board"], window: { title }, content: `<p>${esc(t("RemoveSure"))}</p>`, rejectClose: false })))) return;
  await keep(scene, (rounds) => rounds.filter((_, i) => i !== at));
}

/**
 * Who has a turn, or what they said.
 * @param {any} scene
 * @param {number} at the round
 * @param {number} turn
 * @param {"who"|"said"} key
 * @param {string} value
 */
export const editTurn = (scene, at, turn, key, value) => keep(scene, (rounds) => rounds.map((r, i) => (i === at ? { ...r, [key]: r[key].with(turn, value) } : r)));

/**
 * Puts a turn's question to the table in the chat, after what was said in the round so far.
 * @param {any} scene
 * @param {number} at the round
 * @param {number} turn
 */
export async function askTurn(scene, at, turn) {
  // what was just typed first
  await last;
  const round = roundsOf(scene).at(at);
  const part = round?.parts.at(turn);
  if (!round || !part) return;
  const from = follows(round.parts, turn) ? round.parts[turn - 1] : part;
  const name = String(actorWith(round.who[turn])?.name ?? (gmMay(from) ? t("Gm") : ""));
  const before = round.said.slice(0, turn).filter(Boolean).map((s) => `<blockquote>${esc(s)}</blockquote>`).join("");
  await foundry.documents.ChatMessage.create(/** @type {any} */ ({ speaker: { alias: playerName(scene) }, content: `<div class="sots-extras sots-chat sots-montage-ask">${before}${name ? `<p><b>${esc(name)}</b></p>` : ""}<p>${esc(part.asks || part.label)}</p></div>` }));
}

export function registerMontage() {
  // picking Custom starts from the parts of the kind picked before, whichever window it is picked in
  Hooks.on("preUpdateScene", (/** @type {any} */ scene, /** @type {any} */ change) => {
    const now = change?.flags?.[MODULE_ID]?.adventure;
    const was = scene.getFlag(MODULE_ID, "adventure");
    if (!now || !was) return;
    const kind = (/** @type {string} */ key) => kindOf(key)?.parts;
    startCustom(now, was, kind);
    const beats = beatsOf(was);
    if (Array.isArray(now.sections)) for (const b of now.sections) startCustom(b, beats.find((x) => x.id === b.id), kind);
  });
}
