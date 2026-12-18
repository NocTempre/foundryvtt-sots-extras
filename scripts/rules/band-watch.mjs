/**
 * Health and Morale bands in play. When a hero's track falls into a band, a
 * chat card says so and offers its owner the test the band calls for;
 * reaching the second band raises their General Difficulties for the rest of
 * the adventure, kept on the hero until the GM clears it. Every General test
 * from the sheet then rises by what the hero's bands add (rolls.mjs). Off
 * while the band values are unset.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { rulesValues } from "./rules.mjs";
import { getTable } from "./table-store.mjs";
import { bandOf, bandPenalty, bandsEntered, edgesOf } from "./bands.mjs";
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
 * How much the hero's bands raise a General test's Difficulty, and why.
 * @param {any} actor
 * @returns {{total: number, parts: string[]}}
 */
export function heroPenalty(actor) {
  const parts = [];
  let total = 0;
  const bands = heroBands(actor);
  const lasting = /** @type {Record<string, number>} */ (actor?.getFlag?.(MODULE_ID, "lasting") ?? {});
  // a track's lasting rise is what remains once its band's own rise is gone
  for (const track of TRACKS) {
    const b = bands.find((x) => x.track === track);
    const n = Math.trunc(Number(lasting[track]) || 0);
    if (b?.penalty && b.penalty >= n) {
      total += b.penalty;
      parts.push(`${b.name} +${b.penalty}`);
    } else if (n > 0) {
      total += n;
      parts.push(t("Lasting", { track: t(track), n }));
    }
  }
  return { total, parts };
}

/**
 * Posts what entering a band means, with the test it calls for.
 * @param {any} actor
 * @param {Track} track
 * @param {number} band
 */
async function announce(actor, track, band) {
  const rules = rulesValues();
  const name = bandName(track, band);
  const test = rules[`${track}Test`];
  const body = band >= 3
    ? `<p>${esc(t("Out", { name: actor.name, band: name }))}</p>`
    : `<p>${esc(t("Entered", { name: actor.name, band: name }))}</p>${typeof test === "number" ? `<button type="button" data-sots-band-test="${esc(track)}" data-difficulty="${test}">${esc(t("Test", { track: t(track), n: test }))}</button>` : ""}`;
  await foundry.documents.ChatMessage.create(/** @type {any} */ ({
    speaker: foundry.documents.ChatMessage.getSpeaker({ actor }),
    content: `<div class="sots-extras sots-band-card">${body}</div>`,
    flags: { [MODULE_ID]: { band: { actor: actor.uuid, track, band } } },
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
  for (const band of entered) {
    if (band === 2 && rules[`${track}Lasting`]) {
      const lasting = actor.getFlag(MODULE_ID, "lasting") ?? {};
      await actor.setFlag(MODULE_ID, "lasting", { ...lasting, [track]: Math.max(Number(lasting[track]) || 0, rules[`${track}Lasting`]) });
    }
    await announce(actor, track, band);
  }
}

/** @param {MouseEvent} event */
function onClick(event) {
  const button = /** @type {HTMLElement} */ (event.target)?.closest?.("[data-sots-band-test]");
  if (!(button instanceof HTMLButtonElement)) return;
  const id = button.closest("[data-message-id]")?.getAttribute("data-message-id");
  const flag = /** @type {any} */ (id ? game.messages?.get(id) : null)?.getFlag(MODULE_ID, "band");
  const actor = flag ? /** @type {any} */ (foundry.utils.fromUuidSync(flag.actor)) : null;
  const item = actor?.items?.find((/** @type {any} */ i) => trackOf(i) === flag.track);
  if (!item || !actor.isOwner) return;
  void rollTest(item, { difficulty: Number(button.dataset.difficulty), penalty: false });
}

export function registerBands() {
  Hooks.on("preUpdateItem", (/** @type {any} */ item, /** @type {any} */ changes, /** @type {any} */ options) => {
    if (trackOf(item) && changes?.system?.pool !== undefined) options.sotsTrackWas = Number(item.system.pool ?? 0);
  });
  Hooks.on("updateItem", (/** @type {any} */ item, /** @type {any} */ _changes, /** @type {any} */ options, /** @type {string} */ userId) => {
    if (userId !== game.user?.id || !trackOf(item)) return;
    void keepBands(item.parent);
    if (typeof options.sotsTrackWas === "number") void onFall(item, options.sotsTrackWas);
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
