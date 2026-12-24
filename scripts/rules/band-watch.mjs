/**
 * Health and Morale bands in play. When a hero's track falls into a band, a
 * chat card says so and offers its owner the test the band calls for;
 * reaching the second band raises their General Difficulties until
 * the adventure ends, kept on the hero until the GM clears it. Every General test
 * from the sheet then rises by what the hero's bands add (rolls.mjs). Off
 * while the band values are unset.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { optionOn } from "./options.mjs";
import { rulesValues } from "./rules.mjs";
import { mayUndo } from "./undo.mjs";
import { getTable } from "./table-store.mjs";
import { bandOf, bandPenalty, bandsEntered, edgesOf } from "./bands.mjs";
import { failedBand, pastLast, recovered } from "./defeat.mjs";
import { askFate, inBody, leaveBody } from "./fate.mjs";
import { followTest, isFollowed, onFollowed } from "./follow.mjs";
import { exposureOf } from "./hazards.mjs";
import { messageOf, onCard, onPress, postCard } from "../chat.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";
import { removal } from "../sheet/writes.mjs";

/** @typedef {import("./bands.mjs").Track} Track */

const TRACKS = /** @type {const} */ (["health", "morale"]);
const t = words("Band");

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

/** Whether a hero is past a track's last band, and in no body but their own: they act no more until the scene ends (core pp. 79 and 83). */
export const isPastLast = (/** @type {any} */ actor) => !inBody(actor) && heroBands(actor).some((b) => b.band >= 3);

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
 * What the bands of both tracks add, as a pick.
 * @returns {import("../pick-math.mjs").Entry[]}
 */
export const bandEntries = () => TRACKS.flatMap((track) => bandRows(track).map((_, band) => ({ id: `${track}:${band}`, name: bandName(track, band), n: bandPenalty(band, bandRows(track)) }))).filter((e) => e.n > 0);

/**
 * How much the hero's bands raise a General test's Difficulty, and why: the
 * worse of the two tracks, which do not add up (core book p. 78), nor does
 * heat or cold, which counts as a band. Being Dazed comes on top.
 * @param {any} actor
 * @returns {import("../sheet/how-math.mjs").Row[]}
 */
export function heroPenalty(actor) {
  /** @type {{n: number, why: string}[]} */
  const rises = [];
  const bands = heroBands(actor);
  const lasting = /** @type {Record<string, number>} */ (actor?.getFlag?.(MODULE_ID, "lasting") ?? {});
  // a track's lasting rise is what remains once its band's own rise is gone
  for (const track of TRACKS) {
    const b = bands.find((x) => x.track === track);
    const n = int(lasting[track]);
    if (b?.penalty && b.penalty >= n) {
      rises.push({ n: b.penalty, why: `${b.name} +${b.penalty}` });
    } else if (n > 0) {
      rises.push({ n, why: t("Lasting", { track: t(track), n }) });
    }
  }
  const { climate, dazed } = exposureOf(actor);
  if (climate) rises.push(climate);
  const worst = rises.reduce((/** @type {typeof rises[number]|null} */ most, r) => (!most || r.n > most.n ? r : most), null);
  return [worst, dazed].filter((x) => x !== null).map((x) => ({ key: x === dazed ? "dazed" : "band", n: x.n, text: x.why }));
}

/**
 * Posts what entering a band means, with the test it calls for: none when the
 * points spent on the track's own test led here (core pp. 77 and 81), or an
 * optional rule does without it.
 * @param {any} actor
 * @param {Track} track
 * @param {number} band
 * @param {{from: number, to: number, was: number}|null} [undo] on a fall's last card: the track and lasting rise before it, for its Undo
 * @param {boolean} [tested]
 */
async function announce(actor, track, band, undo = null, tested = false) {
  const rules = rulesValues();
  const name = bandName(track, band);
  const test = tested || optionOn("noBandTest") ? undefined : rules[`${track}Test`];
  // what the table says the band does, in its own words
  const does = String(bandRows(track)[band]?.does ?? "");
  const told = does ? `<p class="sots-band-does">${esc(does)}</p>` : "";
  const body = band >= 3
    ? `<p>${esc(t("Out", { name: actor.name, band: name }))}</p>${told}`
    : `<p>${esc(t("Entered", { name: actor.name, band: name }))}</p>${told}${typeof test === "number" ? `<button type="button" data-sots-band-test="${esc(track)}" data-board data-difficulty="${test}">${esc(t("Test", { track: t(track), n: test }))}</button>` : ""}`;
  await postCard(actor, `${body}${undo ? `<button type="button" class="sots-card-undo" data-sots-band-undo>${esc(t("Undo"))}</button>` : ""}`, { flags: { band: { actor: actor.uuid, track, band, ...(undo ? { undo } : {}) } } });
}

/**
 * Acts on a fall: one card, for the deepest band entered, since a fall past
 * several asks for one test (core pp. 79 and 82), and the lasting rise on
 * reaching the second.
 * @param {any} item
 * @param {number} from
 */
async function onFall(item, from) {
  const track = trackOf(item);
  const rules = rulesValues();
  const edges = track && edgesOf(bandRows(track));
  if (!track || !edges) return;
  const tested = isFollowed(item);
  const to = Number(item.system.pool ?? 0);
  const actor = item.parent;
  // a ghost is out of the body it was in, and the wounds stay with that
  if (inBody(actor) && from >= 0 && to < 0) return leaveBody(actor);
  const entered = bandsEntered(from, to, edges);
  const deepest = entered.at(-1);
  if (!deepest) return;
  const was = Number(actor.getFlag(MODULE_ID, "lasting")?.[track]) || 0;
  if (entered.includes(2) && rules[`${track}Lasting`]) {
    // what it was, so a fall put right in the same round takes the rise back
    const undo = { was, to, ...momentNow() };
    await actor.update({ [`flags.${MODULE_ID}.lasting.${track}`]: Math.max(was, rules[`${track}Lasting`]), [`flags.${MODULE_ID}.lastingUndo.${track}`]: undo });
  }
  await announce(actor, track, deepest, { from, to, was }, tested);
  if (deepest < 3) return;
  await pastLast(actor, track);
  if (track === "health") await askFate(actor);
}

/** The fight round a change happens in; none outside a fight, or before a saved one begins. */
const momentNow = () => (game.combat?.started ? { combat: String(game.combat.id), round: Number(game.combat.round) } : { combat: "", round: 0 });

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
  const gone = removal();
  if (!same) {
    await actor.update({ [`flags.${MODULE_ID}.lastingUndo.${track}`]: gone });
    return;
  }
  if (bandOf(Number(item.system.pool ?? 0), edges) >= 2) return;
  await actor.update({ [`flags.${MODULE_ID}.lasting.${track}`]: undo.was || gone, [`flags.${MODULE_ID}.lastingUndo.${track}`]: gone });
  await postCard(actor, `<p>${esc(t("TakenBack", { name: actor.name, track: t(track) }))}</p>`);
}

/**
 * A fall's Undo, the GM's: the track goes back to where it was, and the
 * lasting rise it set with it, also when the track was already clicked back.
 * The card loses its button.
 * @param {any} message
 */
async function undoFall(message) {
  const flag = message.getFlag(MODULE_ID, "band");
  const { actor, item } = trackItem(flag?.undo ? flag : null);
  // the GM's, as a damage card's Undo is
  if (!item || !mayUndo(game.user)) return;
  // only while the track is where the fall left it, or already put back by hand
  const now = Number(item.system.pool ?? 0);
  if (now !== flag.undo.to && now !== flag.undo.from) {
    ui.notifications?.warn(t("Moved", { track: t(flag.track) }), { console: false });
    return;
  }
  const gone = removal();
  await actor.update({ [`flags.${MODULE_ID}.lasting.${flag.track}`]: flag.undo.was || gone, [`flags.${MODULE_ID}.lastingUndo.${flag.track}`]: gone });
  if (now !== flag.undo.from) await item.update({ "system.pool": flag.undo.from });
  if (message.isOwner) await message.update({ content: String(message.content).replace(/<button[^>]*data-sots-band-undo[^>]*>.*?<\/button>/, ""), [`flags.${MODULE_ID}.band.undo`]: gone });
  await postCard(actor, `<p>${esc(t("Undone", { name: actor.name, track: t(flag.track), n: flag.undo.from }))}</p>`);
}

/**
 * @param {HTMLButtonElement} pressed
 */
function onClick(pressed) {
  const undo = pressed.closest("[data-sots-band-undo]");
  if (undo instanceof HTMLButtonElement) {
    const message = messageOf(undo);
    undo.disabled = true;
    if (message) void undoFall(message);
    return;
  }
  const button = pressed.closest("[data-sots-band-test]");
  if (!(button instanceof HTMLButtonElement)) return;
  const flag = messageOf(button)?.getFlag(MODULE_ID, "band");
  const { actor, item } = trackItem(flag);
  if (!item || !actor.isOwner) return;
  void followTest(item, Number(button.dataset.difficulty), { kind: "band", item: item.uuid, band: flag.band });
}

export function registerBands() {
  // failing it has its own consequences, those of the band its spend led to; past the last there is nothing left to fail
  onFollowed("band", (what, { passed }) => {
    const item = /** @type {any} */ (foundry.utils.fromUuidSync(what.item));
    const track = item ? trackOf(item) : null;
    if (passed || !track) return;
    const edges = edgesOf(bandRows(track));
    const band = Math.max(what.band, edges ? bandOf(Number(item.system.pool ?? 0), edges) : 0);
    return band >= 3 ? null : failedBand(item.parent, track, band);
  });
  // a fall's Undo is the GM's: other seats do not see it
  onCard((_message, html) => {
    if (!mayUndo(game.user)) html.querySelector("[data-sots-band-undo]")?.remove();
  });
  Hooks.on("preUpdateItem", (/** @type {any} */ item, /** @type {any} */ changes, /** @type {any} */ options) => {
    if (!trackOf(item) || changes?.system?.pool === undefined) return;
    options.sotsTrackWas = Number(item.system.pool ?? 0);
    // whatever takes the points, the track stops at its own Min
    changes.system.pool = Math.max(Number(changes.system.min ?? item.system.min) || 0, Number(changes.system.pool) || 0);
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
  onPress("[data-sots-band-undo], [data-sots-band-test]", onClick);
}

/** Who a card's flag is about, and their ability of its track. */
function trackItem(/** @type {any} */ flag) {
  const actor = flag ? /** @type {any} */ (foundry.utils.fromUuidSync(flag.actor)) : null;
  return { actor, item: actor?.items?.find((/** @type {any} */ i) => trackOf(i) === flag.track) };
}
