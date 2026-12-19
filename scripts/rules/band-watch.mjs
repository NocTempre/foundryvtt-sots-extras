/**
 * Health and Morale bands in play. When a hero's track falls into a band, a
 * chat card says so and offers its owner the test the band calls for;
 * reaching the second band raises their General Difficulties until
 * the adventure ends, kept on the hero until the GM clears it. Every General test
 * from the sheet then rises by what the hero's bands add (rolls.mjs). Off
 * while the band values are unset.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { rulesValues } from "./rules.mjs";
import { getTable } from "./table-store.mjs";
import { bandOf, bandPenalty, bandsEntered, edgesOf } from "./bands.mjs";
import { failedBand, pastLast, recovered } from "./defeat.mjs";
import { rollTest } from "../sheet/rolls.mjs";

/** @typedef {import("./bands.mjs").Track} Track */

const TRACKS = /** @type {const} */ (["health", "morale"]);
const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Band.${key}`, data) ?? key;
const esc = (/** @type {string} */ s) => foundry.utils.escapeHTML(String(s));

/**
 * The track a hero's ability item keeps, if it keeps one.
 * @param {any} item
 * @returns {Track|null}
 */
function trackOf(item) {
  const id = item?.system?.resourceId;
  return item?.parent?.type === "pc" && item.system?.linkToResource && (id === "health" || id === "morale") ? id : null;
}

/**
 * A track's band rows, unharmed first.
 * @param {Track} track
 */
const bandRows = (track) => getTable(`${track}Bands`);

/**
 * A band's name: its row's, else its number.
 * @param {Track} track
 * @param {number} band
 */
export function bandName(track, band) {
  return String(bandRows(track)[band]?.name ?? "") || t("Numbered", { n: band });
}

/** @typedef {{track: Track, band: number, name: string, penalty: number}} Band */

/**
 * A hero's bands as the band values make them, track by track, while those
 * values are set. Only the keeper reads this; the rest read what it stored.
 * @param {any} actor
 * @returns {Band[]}
 */
function bandsNow(actor) {
  /** @type {Band[]} */
  const out = [];
  for (const track of TRACKS) {
    const rows = bandRows(track);
    const edges = edgesOf(rows);
    const item = actor?.items?.find((/** @type {any} */ i) => trackOf(i) === track);
    if (!edges || !item) continue;
    const band = bandOf(Number(item.system.pool ?? 0), edges);
    out.push({ track, band, name: bandName(track, band), penalty: bandPenalty(band, rows) });
  }
  return out;
}

/**
 * A hero's bands, as stored on the hero (docs/TABLES.md: sheets read stored
 * values only).
 * @param {any} actor
 * @returns {Band[]}
 */
export function heroBands(actor) {
  const stored = actor?.getFlag?.(MODULE_ID, "bands");
  return Array.isArray(stored) ? stored : [];
}

/**
 * The keeper: stores a hero's bands when its track or the band values change.
 * @param {any} actor
 */
async function keepBands(actor) {
  if (actor?.type !== "pc") return;
  const now = bandsNow(actor);
  if (JSON.stringify(now) !== JSON.stringify(heroBands(actor))) await actor.update({ [`flags.${MODULE_ID}.bands`]: now });
}

/**
 * How much the hero's bands raise a General test's Difficulty, and why: the
 * worse of the two tracks, which do not add up (core book p. 78).
 * @param {any} actor
 * @returns {{total: number, parts: string[]}}
 */
export function heroPenalty(actor) {
  /** @type {{n: number, why: string}[]} */
  const rises = [];
  const bands = heroBands(actor);
  const lasting = /** @type {Record<string, number>} */ (actor?.getFlag?.(MODULE_ID, "lasting") ?? {});
  // a track's lasting rise is what remains once its band's own rise is gone
  for (const track of TRACKS) {
    const b = bands.find((x) => x.track === track);
    const n = Math.trunc(Number(lasting[track]) || 0);
    if (b?.penalty && b.penalty >= n) {
      rises.push({ n: b.penalty, why: `${b.name} +${b.penalty}` });
    } else if (n > 0) {
      rises.push({ n, why: t("Lasting", { track: t(track), n }) });
    }
  }
  const worst = rises.reduce((/** @type {typeof rises[number]|null} */ most, r) => (!most || r.n > most.n ? r : most), null);
  return { total: worst?.n ?? 0, parts: worst ? [worst.why] : [] };
}

/**
 * Posts what entering a band means, with the test it calls for.
 * @param {any} actor
 * @param {Track} track
 * @param {number} band
 * @param {{from: number, to: number, was: number}|null} [undo] on a fall's last card: the track and lasting rise before it, for its Undo
 */
async function announce(actor, track, band, undo = null) {
  const rules = rulesValues();
  const name = bandName(track, band);
  const test = rules[`${track}Test`];
  const body = band >= 3
    ? `<p>${esc(t("Out", { name: actor.name, band: name }))}</p>`
    : `<p>${esc(t("Entered", { name: actor.name, band: name }))}</p>${typeof test === "number" ? `<button type="button" data-sots-band-test="${esc(track)}" data-difficulty="${test}">${esc(t("Test", { track: t(track), n: test }))}</button>` : ""}`;
  await foundry.documents.ChatMessage.create(/** @type {any} */ ({
    speaker: foundry.documents.ChatMessage.getSpeaker({ actor }),
    content: `<div class="sots-extras sots-band-card">${body}${undo ? `<button type="button" class="sots-card-undo" data-sots-band-undo>${esc(t("Undo"))}</button>` : ""}</div>`,
    flags: { [MODULE_ID]: { band: { actor: actor.uuid, track, band, ...(undo ? { undo } : {}) } } },
  }));
}

/**
 * Acts on a fall: the card for each band entered, and the lasting rise on reaching the second.
 * @param {any} item
 * @param {number} from
 */
async function onFall(item, from) {
  const track = trackOf(item);
  const rules = rulesValues();
  const edges = track && edgesOf(bandRows(track));
  if (!track || !edges) return;
  const entered = bandsEntered(from, Number(item.system.pool ?? 0), edges);
  const actor = item.parent;
  const was = Number(actor.getFlag(MODULE_ID, "lasting")?.[track]) || 0;
  for (const band of entered) {
    if (band === 2 && rules[`${track}Lasting`]) {
      // what it was, so a fall put right in the same round takes the rise back
      const undo = { was, to: Number(item.system.pool ?? 0), ...momentNow() };
      await actor.update({ [`flags.${MODULE_ID}.lasting.${track}`]: Math.max(was, rules[`${track}Lasting`]), [`flags.${MODULE_ID}.lastingUndo.${track}`]: undo });
    }
    await announce(actor, track, band, band === entered.at(-1) ? { from, to: Number(item.system.pool ?? 0), was } : null);
    if (band >= 3) await pastLast(actor, track);
  }
}

/** The fight round a change happens in; none outside a fight. */
const momentNow = () => ({ combat: String(game.combat?.id ?? ""), round: Number(game.combat?.round ?? 0) });

/**
 * A track put back above the second band in the same round of a fight, with
 * nothing between: the lasting rise its fall set is taken back, and a line
 * says so. Outside a fight the fall's card has an Undo instead.
 * @param {any} item
 * @param {number} from
 */
async function onRise(item, from) {
  const track = trackOf(item);
  const edges = track && edgesOf(bandRows(track));
  const actor = item.parent;
  if (track && edges) await recovered(actor, track, bandOf(Number(item.system.pool ?? 0), edges));
  const undo = track ? actor.getFlag(MODULE_ID, "lastingUndo")?.[track] : null;
  if (!track || !edges || !undo) return;
  const now = momentNow();
  const same = Boolean(now.combat) && undo.to === from && undo.combat === now.combat && undo.round === now.round;
  const gone = new (/** @type {any} */ (foundry).data.operators.ForcedDeletion)();
  if (!same) {
    await actor.update({ [`flags.${MODULE_ID}.lastingUndo.${track}`]: gone });
    return;
  }
  if (bandOf(Number(item.system.pool ?? 0), edges) >= 2) return;
  await actor.update({ [`flags.${MODULE_ID}.lasting.${track}`]: undo.was || gone, [`flags.${MODULE_ID}.lastingUndo.${track}`]: gone });
  await foundry.documents.ChatMessage.create(/** @type {any} */ ({
    speaker: foundry.documents.ChatMessage.getSpeaker({ actor }),
    content: `<div class="sots-extras sots-band-card"><p>${esc(t("TakenBack", { name: actor.name, track: t(track) }))}</p></div>`,
  }));
}

/**
 * A fall's Undo, the GM's: the track goes back to where it was, and the
 * lasting rise it set with it, also when the track was already clicked back.
 * The card loses its button.
 * @param {any} message
 */
async function undoFall(message) {
  const flag = message.getFlag(MODULE_ID, "band");
  const actor = flag?.undo ? /** @type {any} */ (foundry.utils.fromUuidSync(flag.actor)) : null;
  const item = actor?.items?.find((/** @type {any} */ i) => trackOf(i) === flag.track);
  // the GM's, as a damage card's Undo is
  if (!item || !game.user?.isGM) return;
  // only while the track is where the fall left it, or already put back by hand
  const now = Number(item.system.pool ?? 0);
  if (now !== flag.undo.to && now !== flag.undo.from) {
    ui.notifications?.warn(t("Moved", { track: t(flag.track) }), { console: false });
    return;
  }
  const gone = new (/** @type {any} */ (foundry).data.operators.ForcedDeletion)();
  await actor.update({ [`flags.${MODULE_ID}.lasting.${flag.track}`]: flag.undo.was || gone, [`flags.${MODULE_ID}.lastingUndo.${flag.track}`]: gone });
  if (now !== flag.undo.from) await item.update({ "system.pool": flag.undo.from });
  if (message.isOwner) await message.update({ content: String(message.content).replace(/<button[^>]*data-sots-band-undo[^>]*>.*?<\/button>/, ""), [`flags.${MODULE_ID}.band.undo`]: gone });
  await foundry.documents.ChatMessage.create(/** @type {any} */ ({
    speaker: foundry.documents.ChatMessage.getSpeaker({ actor }),
    content: `<div class="sots-extras sots-band-card"><p>${esc(t("Undone", { name: actor.name, track: t(flag.track), n: flag.undo.from }))}</p></div>`,
  }));
}

/** The bands' tests under way: the track ability's uuid, to the band that calls for it. */
const tests = new Map();

/** @param {MouseEvent} event */
function onClick(event) {
  const undo = /** @type {HTMLElement} */ (event.target)?.closest?.("[data-sots-band-undo]");
  if (undo instanceof HTMLButtonElement) {
    const id = undo.closest("[data-message-id]")?.getAttribute("data-message-id");
    const message = id ? game.messages?.get(id) : null;
    undo.disabled = true;
    if (message) void undoFall(message);
    return;
  }
  const button = /** @type {HTMLElement} */ (event.target)?.closest?.("[data-sots-band-test]");
  if (!(button instanceof HTMLButtonElement)) return;
  const id = button.closest("[data-message-id]")?.getAttribute("data-message-id");
  const flag = /** @type {any} */ (id ? game.messages?.get(id) : null)?.getFlag(MODULE_ID, "band");
  const actor = flag ? /** @type {any} */ (foundry.utils.fromUuidSync(flag.actor)) : null;
  const item = actor?.items?.find((/** @type {any} */ i) => trackOf(i) === flag.track);
  if (!item || !actor.isOwner) return;
  tests.set(item.uuid, flag);
  void rollTest(item, { difficulty: Number(button.dataset.difficulty) });
}

export function registerBands() {
  // a fall's Undo is the GM's: other seats do not see it
  Hooks.on("renderChatMessageHTML", (/** @type {any} */ _message, /** @type {HTMLElement} */ html) => {
    if (!game.user?.isGM) html.querySelector("[data-sots-band-undo]")?.remove();
  });
  // a band's test, once it has a result: failing it has its own consequences
  Hooks.on("createChatMessage", (/** @type {any} */ test, /** @type {any} */ _options, /** @type {string} */ userId) => {
    const uuid = String(test.system?.abilityUuid ?? "");
    const flag = tests.get(uuid);
    if (!flag || userId !== game.user?.id || !test.rolls?.length) return;
    tests.delete(uuid);
    const base = test.system?.difficulty?.base;
    const actor = /** @type {any} */ (foundry.utils.fromUuidSync(flag.actor));
    if (actor && typeof base === "number" && Number(test.rolls[0].total) < base) void failedBand(actor, flag.track, flag.band);
  });
  Hooks.on("preUpdateItem", (/** @type {any} */ item, /** @type {any} */ changes, /** @type {any} */ options) => {
    if (trackOf(item) && changes?.system?.pool !== undefined) options.sotsTrackWas = Number(item.system.pool ?? 0);
  });
  Hooks.on("updateItem", (/** @type {any} */ item, /** @type {any} */ _changes, /** @type {any} */ options, /** @type {string} */ userId) => {
    if (userId !== game.user?.id || !trackOf(item)) return;
    void keepBands(item.parent);
    const was = options.sotsTrackWas;
    if (typeof was !== "number") return;
    if (Number(item.system.pool ?? 0) > was) void onRise(item, was);
    else void onFall(item, was);
  });
  Hooks.on("createItem", (/** @type {any} */ item, /** @type {any} */ _options, /** @type {string} */ userId) => {
    if (userId === game.user?.id && trackOf(item)) void keepBands(item.parent);
  });
  // new band values: the GM's client restores every hero's bands
  const rekeep = (/** @type {any} */ setting) => {
    if (setting?.key !== `${MODULE_ID}.rules` || !game.users?.activeGM?.isSelf) return;
    for (const actor of game.actors ?? []) void keepBands(actor);
  };
  Hooks.on("updateSetting", rekeep);
  Hooks.on("createSetting", rekeep);
  Hooks.once("ready", () => document.body.addEventListener("click", onClick));
}
