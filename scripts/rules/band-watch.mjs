/**
 * Health and Morale bands in play. When a hero's track falls into a band, a
 * chat card says so and offers its owner the test the band calls for;
 * reaching the second band raises their General Difficulties until
 * the adventure ends, kept on the hero until the GM clears it. Every General test
 * from the sheet then rises by what the hero's bands add (rolls.mjs). Off
 * while the band values are unset.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { optionOn } from "./option-on.mjs";
import { rulesValues } from "./rules.mjs";
import { mayUndo } from "./undo.mjs";
import { getTable, onRules } from "./table-store.mjs";
import { bandOf, bandPenalty, bandsEntered, edgesOf, heldBand, OUT } from "./bands.mjs";
import { failedBand, isTraitor, pastLast, recovered } from "./defeat.mjs";
import { askFate, inBody, leaveBody } from "./fate.mjs";
import { followTest, isFollowed, onFollowed } from "./follow.mjs";
import { exposureOf } from "./hazards.mjs";
import { messageOf, onCard, onPress, postCard } from "../chat.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";
import { inTurn, isGone, removal } from "../sheet/writes.mjs";
import { seenName } from "./sides.mjs";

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
 * @param {Band[]} had the bands that counted until now
 * @returns {Band[]}
 */
function bandsNow(actor, had) {
  /** @type {Band[]} */
  const out = [];
  for (const track of TRACKS) {
    const rows = bandRows(track);
    const edges = edgesOf(rows);
    const item = actor?.items?.find((/** @type {any} */ i) => trackOf(i) === track);
    if (!edges || !item) continue;
    const band = heldBand(bandOf(Number(item.system.pool ?? 0), edges), had.find((b) => b.track === track)?.band ?? 0);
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

/** Whether a hero is past a track's last band, and in no body but their own: they act no more until the scene ends (core pp. 79 and 83), unless they turned traitor at the end of their Morale (core p. 82). */
export const isPastLast = (/** @type {any} */ actor) => !inBody(actor) && heroBands(actor).some((b) => b.band >= OUT && !(b.track === "morale" && isTraitor(actor)));

/**
 * The keeper: stores a hero's bands when its track or the band values change.
 * @param {any} actor
 * @param {{track: Track, band: number}} [undone] the band that counted before a fall that is taken back
 */
async function keepBands(actor, undone) {
  if (actor?.type !== "pc") return;
  await inTurn(actor, async () => {
    // deleted while this waited its turn
    if (isGone(actor)) return;
    const now = bandsNow(actor, heroBands(actor).map((b) => (b.track === undone?.track ? { ...b, band: undone.band } : b)));
    if (JSON.stringify(now) !== JSON.stringify(heroBands(actor))) await actor.update({ [`flags.${MODULE_ID}.bands`]: now });
  });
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
 * @param {{from: number, to: number, was: number, band: number, rested: number}|null} [undo] on a fall's last card: the track, the lasting rise, the band that counted and the days rested before it, for its Undo
 * @param {boolean} [tested]
 */
async function announce(actor, track, band, undo = null, tested = false) {
  const rules = rulesValues();
  const name = bandName(track, band);
  const test = tested || optionOn("noBandTest") ? undefined : rules[`${track}Test`];
  // what the table says the band does, in its own words
  const does = String(bandRows(track)[band]?.does ?? "");
  const told = does ? `<p class="sots-band-does">${esc(does)}</p>` : "";
  const body = band >= OUT
    ? `<p>${esc(t("Out", { name: seenName(actor), band: name }))}</p>${told}`
    : `<p>${esc(t("Entered", { name: seenName(actor), band: name }))}</p>${told}${typeof test === "number" ? `<button type="button" data-sots-band-test="${esc(track)}" data-board data-difficulty="${test}">${esc(t("Test", { track: t(track), n: test }))}</button>` : ""}`;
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
  // read at once: the keeper is about to store the new one
  const had = heroBands(actor).find((b) => b.track === track)?.band ?? 0;
  // a ghost is out of the body it was in, and the wounds stay with that
  if (inBody(actor) && from >= 0 && to < 0) {
    await leaveBody(actor);
    return;
  }
  const entered = bandsEntered(from, to, edges);
  const deepest = entered.at(-1);
  if (!deepest) return;
  const was = Number(actor.getFlag(MODULE_ID, "lasting")?.[track]) || 0;
  const rested = int(actor.getFlag(MODULE_ID, "rested")?.[track]);
  const least = int(rules[`${track}Lasting`]);
  if (entered.includes(2) && least) {
    // the days rested until now were for the rise before it
    await actor.update({ [`flags.${MODULE_ID}.lasting.${track}`]: Math.max(was, least), [`flags.${MODULE_ID}.rested.${track}`]: 0 });
  }
  await announce(actor, track, deepest, { from, to, was, band: had, rested }, tested);
  if (deepest < OUT) return;
  await pastLast(actor, track);
  if (track === "health") await askFate(actor);
}

/**
 * A track that went up: what its band held back is recovered. The lasting rise
 * of the second band stays, however soon it is healed (core pp. 79 and 83);
 * the fall's card has an Undo for a misclick.
 * @param {any} item
 */
async function onRise(item) {
  const track = trackOf(item);
  const edges = track && edgesOf(bandRows(track));
  if (track && edges) await recovered(item.parent, track, bandOf(Number(item.system.pool ?? 0), edges));
}

/**
 * A fall's Undo, the GM's: the track goes back to where it was, and the
 * lasting rise it set and the band that counted with it, also when the track was already clicked back.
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
  await actor.update({ [`flags.${MODULE_ID}.lasting.${flag.track}`]: flag.undo.was || gone, [`flags.${MODULE_ID}.rested.${flag.track}`]: int(flag.undo.rested) });
  if (now !== flag.undo.from) await item.update({ "system.pool": flag.undo.from });
  await keepBands(actor, { track: flag.track, band: int(flag.undo.band) });
  if (message.isOwner) await message.update({ content: String(message.content).replace(/<button[^>]*data-sots-band-undo[^>]*>.*?<\/button>/u, ""), [`flags.${MODULE_ID}.band.undo`]: gone });
  await postCard(actor, `<p>${esc(t("Undone", { name: seenName(actor), track: t(flag.track), n: flag.undo.from }))}</p>`);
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
    if (passed || !track) return undefined;
    const edges = edgesOf(bandRows(track));
    const band = Math.max(what.band, edges ? bandOf(Number(item.system.pool ?? 0), edges) : 0);
    return band >= OUT ? null : failedBand(item.parent, track, band);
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
    if (Number(item.system.pool ?? 0) > was) void onRise(item);
    else void onFall(item, was);
  });
  Hooks.on("createItem", (/** @type {any} */ item, /** @type {any} */ _options, /** @type {string} */ userId) => {
    if (userId === game.user?.id && trackOf(item)) void keepBands(item.parent);
  });
  // new band values: the GM's client restores every hero's bands
  onRules(() => {
    if (!game.users?.activeGM?.isSelf) return;
    for (const actor of game.actors) void keepBands(actor);
  });
  onPress("[data-sots-band-undo], [data-sots-band-test]", onClick);
}

/** Who a card's flag is about, and their ability of its track. */
function trackItem(/** @type {any} */ flag) {
  const actor = flag ? /** @type {any} */ (foundry.utils.fromUuidSync(flag.actor)) : null;
  return { actor, item: actor?.items?.find((/** @type {any} */ i) => trackOf(i) === flag.track) };
}
