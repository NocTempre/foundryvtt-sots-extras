/**
 * How a card with targets looks: a line for each of them under the result, with
 * the buttons this user may press. It writes nothing.
 */
import { esc, listOf, words } from "../text.mjs";
import { SOAK, damageTaken, saidFormula } from "./damage-math.mjs";
import { aidOf, appliedKey, attackTotal, cardOf, cardTotal, dodgeableOf, tracksOf } from "./card-store.mjs";
import { int } from "../numbers.mjs";
import { drawSpend } from "./bought.mjs";
import { dodgeAt, dodger, easers, grudged, moreFoes, outcome, refused, refusedSoak, resistedAt, takenBy, thresholdOf, turnedBack } from "./card-hits.mjs";
import { lacksTrack } from "./layout.mjs";
import { gmHere } from "../relay.mjs";
import { mayUndo } from "../rules/undo.mjs";
import { MODULE_ID } from "./pack.mjs";
import { seesFoe } from "../rules/sees.mjs";
import { rulesValues } from "../rules/rules.mjs";
import { freeButtons, putsSays } from "./maneuver-effects.mjs";
import { optionOn } from "../rules/option-on.mjs";
import { actorOf } from "./tracks.mjs";
import { hasTag } from "../rules/fight-math.mjs";
import { drawBest } from "./best-thing.mjs";
import { otherSays } from "../rules/field.mjs";
import { halvedNow, statNow } from "../rules/round-boost.mjs";
import { flashbackButton, wardsOver } from "../rules/wards.mjs";
import { charmOver } from "../rules/worn.mjs";
import { isFoe } from "../rules/sides.mjs";

/** @typedef {import("./card-store.mjs").Card} Card */
/** @typedef {import("./card-store.mjs").Spot} Spot */
/** @typedef {import("./tracks.mjs").Track} Track */

const t = words("Card");
const teamSays = words("Team");
const wardSays = words("Ward");

/** What a maneuver's defender chose, in words. */
const choseSays = (/** @type {{accept: boolean, n: number, tested?: boolean}} */ { accept, n, tested }, /** @type {string} */ track) => {
  if (accept) return t("Accepted");
  return tested ? t("Resisted") : t("Took", { n, track: t(track) });
};

/** A damage formula in words. */
const said = (/** @type {string} */ formula) => saidFormula(formula, (n) => t("AtLeast", { n }));

/**
 * The line of a hit that is turned back, with its button, or what was applied; "" for one that is not.
 * @param {Spot} spot
 * @param {number} total the damage before Armor or Grit
 */
function turnedLine(spot, total) {
  const { message, card, at, actor, track } = spot;
  const key = appliedKey(at, track);
  const done = card.turned?.[key];
  const attacker = foundry.documents.ChatMessage.getSpeakerActor(message.speaker);
  // an applied hit keeps what it was then
  const n = done?.n ?? (card.applied?.[key] !== undefined ? int(card.back?.[key]) : turnedBack(card, actor, track, takenBy(spot, total).soak, total));
  if (!attacker || !n || lacksTrack(attacker, track)) return "";
  const name = String(message.speaker?.alias || attacker.name);
  const may = attacker.isOwner && (message.isOwner || gmHere());
  const undo = mayUndo(game.user) && done?.changes ? ` <button type="button" class="sots-card-undo" data-sots-turned="undo" data-track="${esc(track)}" data-at="${at}">${esc(t("Undo"))}</button>` : "";
  const act = done
    ? `<span class="sots-card-done">${esc(t("Applied", { n, track: t(track) }))}</span>${undo}`
    : `<button type="button" data-sots-turned="apply" data-track="${esc(track)}" data-at="${at}" ${may ? "" : "disabled"}>${esc(t("TurnedApply", { name }))}</button>`;
  return `<div class="sots-card-turned"><span>${esc(t("Turned", { name }))}</span> <b data-hurts="${esc(track)}">${n} ${esc(t(track))}</b> ${act}</div>`;
}

/**
 * A card spoken by a hero or foe on the module's sheets takes the sheets'
 * paper and ink: the classes here, the look in sheet.css. A system test card
 * has no flavor line, so it gets one naming what it is, as the module's own
 * damage and attack cards have.
 * @param {any} message
 * @param {HTMLElement} html
 */
function dress(message, html) {
  const actor = foundry.documents.ChatMessage.getSpeakerActor(message.speaker);
  const classes = /** @type {string[]} */ (actor?.sheet?.options.classes ?? []);
  if (!classes.includes("sots-hero")) return;
  html.classList.add("sots-extras", "sots-chat", classes.includes("sots-foe") ? "is-foe" : "is-hero");
  drawSpend(message, html);
  const header = html.querySelector(".message-header");
  if (!header) return;
  // the roller's portrait beside their name, as the design lays a card out
  if (!header.querySelector(".sots-card-portrait") && actor?.img) {
    const portrait = document.createElement("img");
    portrait.className = "sots-card-portrait";
    portrait.src = actor.img;
    portrait.alt = "";
    header.prepend(portrait);
  }
  // a test's band names its ability
  if (message.type === "abilityTest" && !header.querySelector(".flavor-text")) {
    const band = document.createElement("span");
    band.className = "flavor-text";
    band.textContent = String(message.system?.abilityName || t("Test"));
    header.append(band);
  }
}

/** A line of a card, as an element of its own. */
function note(/** @type {string} */ className, /** @type {string} */ text) {
  const div = document.createElement("div");
  div.className = className;
  div.textContent = text;
  return div;
}

/** The lines above the targets: the maneuver, the Sphere, and what was added, where nothing else on the card says so. */
function headNotes(/** @type {any} */ message, /** @type {Card} */ card) {
  if (card.kind !== "attack") return [];
  const [bonus, penalty] = [int(card.bonus), int(card.penalty)];
  const says = [bonus ? t("Bonus", { n: bonus }) : "", penalty ? t("Penalty", { n: penalty, why: card.penaltyWhy || t("PenaltyWhy") }) : ""].filter(Boolean).join(", ");
  return [
    ...(card.maneuver ? [note("sots-card-maneuver", t("Maneuver", { effect: card.maneuver }))] : []),
    ...(card.sphere ? [note("sots-card-bonus", t("Sphere", { name: card.sphere }))] : []),
    // how it was made says the same where the card has it
    ...(says && !message.getFlag(MODULE_ID, "how") ? [note("sots-card-bonus", says)] : []),
  ];
}

/** Words in brackets beside a target. */
const aside = (/** @type {string} */ text) => ` <span class="sots-card-sum">(${esc(text)})</span>`;

const lacksSays = (/** @type {Track} */ track) => `<span class="is-miss">${esc(t("NoTrack", { track: t(track) }))}</span>`;

/** The buttons a maneuver's defender has: to accept it, or to take the damage, with their Armor or Grit off it. */
function choiceHtml(/** @type {Spot} */ { message, card, at, actor, track }) {
  const full = refused(message, card, at);
  // the numbers after Armor or Grit would tell a player who may not see it
  const soak = seesFoe(actor, track === "health" ? "armor" : "grit") ? refusedSoak(card, actor, track) : 0;
  const n = damageTaken(full, soak);
  const [uuid, off] = [esc(card.targets[at].uuid), actor.isOwner || gmHere() ? "" : "disabled"];
  const soaks = soak > 0 && full ? `<label class="sots-card-sum"><input type="checkbox" checked data-sots-soaked="${n}" data-full="${full}" data-track="${esc(track)}" ${off}> ${esc(t("Soaks", { n: soak, name: t(`Soak.${track}`) }))}</label>` : "";
  const eases = full && actor.isOwner && easers(actor).length ? `<button type="button" data-sots-ease="${uuid}">${esc(t("Ease", { n: int(rulesValues().maneuverEase) }))}</button>` : "";
  return `<button type="button" data-sots-maneuver="accept" data-track="${esc(track)}" data-uuid="${uuid}" ${off}>${esc(t("Accept"))}</button><input type="number" min="0" step="1" data-sots-takes value="${n}" data-tooltip="${esc(t("TakeHint"))}" aria-label="${esc(t("TakeHint"))}" ${off}><button type="button" data-sots-maneuver="take" data-track="${esc(track)}" data-uuid="${uuid}" ${off}>${esc(t("Take", { n, track: t(track) }))}</button>${soaks}${eases}`;
}

/** A maneuver that hit: its defender accepts the effect, or takes the damage or tests against it. */
function maneuverHtml(/** @type {Spot} */ spot) {
  const { message, card, at, actor, track } = spot;
  const { uuid } = card.targets[at];
  const chose = card.choices?.[at];
  const eased = int(card.eased?.[at]);
  const answer = () => {
    if (chose) return `<span class="sots-card-done">${esc(choseSays(chose, track))}</span>${chose.accept && card.puts ? freeButtons(actor, uuid) : ""}`;
    return optionOn("maneuverTest") ? `<button type="button" data-sots-resist="${esc(uuid)}" data-board data-track="${esc(track)}" ${actor.isOwner ? "" : "disabled"}>${esc(t("Resist", { track: t(track), n: resistedAt(message, card, at) }))}</button>` : choiceHtml(spot);
  };
  return [
    eased ? aside(t("Eased", { n: eased })) : "",
    card.puts && !chose ? aside(putsSays(card.puts)) : "",
    answer(),
    card.grudge?.[at] ? aside(t("Grudged", { n: int(card.grudge[at]) })) : "",
    !chose && actor.type === "npc" && grudged(message) ? `<button type="button" data-sots-grudge="${esc(uuid)}">${esc(t("Grudge"))}</button>` : "",
  ].join("");
}

/** A hero with the Athletics Talent may dodge a Warfare hit, until the hit's damage is on them. */
function dodgeHtml(/** @type {Spot} */ { message, card, at, actor, track }) {
  const by = dodgeableOf(card) && card.applied?.[appliedKey(at, track)] === undefined ? dodger(actor) : null;
  return by ? `<button type="button" data-sots-dodge="${at}" data-board ${actor.isOwner ? "" : "disabled"}>${esc(t("Dodge", { n: dodgeAt(actor, attackTotal(message, card)), ability: String(by.name ?? "") }))}</button>` : "";
}

/** What an attack came to against one target on one track, with what can be done about it. */
function attackHtml(/** @type {Spot} */ spot) {
  const { message, card, at, actor, track } = spot;
  if (lacksTrack(actor, track)) return lacksSays(track);
  const { hit, crit } = outcome(message, card, actor, track);
  const sees = seesFoe(actor, "threshold");
  const critical = crit && !card.maneuver && !card.own ? ` <b class="is-crit">${esc(t("Critical"))}</b>` : "";
  const why = sees && card.why?.[at]?.[track] ? aside(card.why[at][track]) : "";
  const says = `<span class="${hit ? "is-hit" : "is-miss"}">${esc(t(`${hit ? "Hit" : "Miss"}${sees ? "" : "Only"}`, { track: t(track), threshold: thresholdOf(card, actor, track) }))}${critical}</span>${why}`;
  if (!hit) return says;
  // the damage rolled with the attack: one click puts it on this target
  const damage = card.damage ? applyButton(spot, cardTotal(message, card, at)) + turnedLine(spot, cardTotal(message, card, at)) : "";
  const maneuver = card.maneuver && (optionOn("maneuverTest") || typeof rulesValues().maneuverLoss === "number") ? maneuverHtml(spot) : "";
  return `${says}${dodgeHtml(spot)}${damage}${maneuver}`;
}

/** What a card says of one target, on each track it hurts. */
function tracksHtml(/** @type {any} */ message, /** @type {Card} */ card, /** @type {number} */ at, /** @type {any} */ actor) {
  if (!actor) return `<span>${esc(t("Gone"))}</span>`;
  const spots = tracksOf(card).map((track) => ({ message, card, at, actor, track }));
  if (card.kind === "attack") return card.dodged?.[at] ? `<span class="sots-card-done">${esc(t("Dodged"))}</span>` : spots.map(attackHtml).join("");
  const total = int(message.rolls?.[0]?.total);
  return spots.map((spot) => (lacksTrack(actor, spot.track) ? lacksSays(spot.track) : applyButton(spot, total))).join("");
}

/** The line of one target. */
function targetRow(/** @type {any} */ message, /** @type {Card} */ card, /** @type {number} */ at) {
  const { uuid, name } = card.targets[at];
  const actor = actorOf(uuid);
  const [own, aid] = [card.own?.[at], card.aid?.[at]];
  const sums = [own ? t("DamageLine", { formula: said(own.formula) }) : "", aid ? teamSays("Added", { n: aid.n, by: aid.by }) : ""].filter(Boolean);
  const row = note("sots-card-target", "");
  row.innerHTML = [
    `<span class="sots-card-name">${esc(name)}</span>${card.stood?.[at] ? aside(t("StoodIn", { name: card.stood[at].name })) : ""}`,
    tracksHtml(message, card, at, actor),
    sums.length ? ` <span class="sots-card-sum">${own ? `<b>${int(own.total)}</b> ` : ""}${esc(sums.join(", "))}</span>` : "",
    actor && message.getFlag(MODULE_ID, "harm") ? freeButtons(actor, uuid) : "",
  ].join("");
  return row;
}

/** How many foes more an attack may strike. */
function spareOf(/** @type {any} */ message, /** @type {Card} */ card) {
  if (card.kind !== "attack" || card.maneuver || card.help) return 0;
  const tracks = tracksOf(card);
  const extra = card.targets.map((x, at) => (actorOf(x.uuid) && !card.own?.[at] && !card.dodged?.[at] ? Math.max(...tracks.map((track) => outcome(message, card, actorOf(x.uuid), track).extra)) : 0));
  return Math.max(0, ...extra) - Object.keys(card.own ?? {}).length;
}

/** The rest of a strong attack: the foes it may also strike, or only how many where no fight says who. */
function spareNote(/** @type {any} */ message, /** @type {Card} */ card, /** @type {number} */ spare) {
  const near = moreFoes(message, card);
  const flat = int(rulesValues().cleaveFlat);
  const unsure = near.filter((x) => x.maybe);
  const dealt = card.damage?.crit && Object.keys(card.applied ?? {}).length;
  const critical = (near.length || dealt) && card.damage?.crit ? ` (${esc(teamSays(dealt ? "CriticalDealt" : "NotCritical"))})` : "";
  const buttons = near.map((x) => `<button type="button" data-sots-also="${esc(x.uuid)}">${esc(teamSays("Also", { name: x.name }))}</button>${flat > 0 ? ` <button type="button" data-sots-also="${esc(x.uuid)}" data-flat="${flat}">${esc(teamSays("AlsoFlat", { n: flat, name: x.name }))}</button>` : ""}`).join(" ");
  const div = note("sots-card-extra sots-card-tags", "");
  div.innerHTML = `${esc(t("Extra", { n: spare }))}${critical} ${buttons}${unsure.length ? ` <span class="sots-card-sum">${esc(teamSays("Unsure", { names: listOf(unsure.map((x) => x.name)) }))}</span>` : ""}`;
  return div;
}

/** What the weapon does besides, and the shot that has to be loaded again. */
function tagsNote(/** @type {any} */ message, /** @type {Card} */ card, /** @type {string[]} */ tags) {
  const div = note("sots-card-tags", tags.join("; "));
  const weapon = card.weapon ? foundry.documents.ChatMessage.getSpeakerActor(message.speaker)?.items.get(card.weapon) : null;
  if (weapon?.isOwner && hasTag(tags, "reload")) div.insertAdjacentHTML("beforeend", ` <button type="button" data-sots-reload="${esc(weapon.uuid)}">${esc(t("Reload", { name: weapon.name }))}</button>`);
  return div;
}

/** The lines under the targets. */
function footNotes(/** @type {any} */ message, /** @type {Card} */ card) {
  const spare = spareOf(message, card);
  const tags = card.kind === "attack" ? card.route?.tags ?? [] : [];
  return [
    ...(spare > 0 ? [spareNote(message, card, spare)] : []),
    // a teamwork attack says what it gave, and to whom
    ...(card.help && card.helped ? [note("sots-card-aid", teamSays("Gave", { n: card.helped.dice, name: card.help.name, foe: card.helped.foe }))] : []),
    ...(tags.length ? [tagsNote(message, card, tags)] : []),
  ];
}

/** The damage the hit rolled, on the same card. */
function damageNote(/** @type {NonNullable<Card["damage"]>} */ { total, net, formula, lift }) {
  const line = note("sots-card-damage", "");
  line.innerHTML = `<b>${esc(String(int(total)))}</b> <span>${esc(net ? t("DamageSet") : t("DamageLine", { formula: `${said(formula)}${lift ? ` ${t("Lifted", { n: lift })}` : ""}` }))}</span>`;
  return line;
}

/**
 * @param {any} message
 * @param {HTMLElement} html
 */
export function render(message, html) {
  dress(message, html);
  const card = cardOf(message);
  if (message.rolls?.length && message.isContentVisible !== false) drawBest(message, html);
  // a test the GM has yet to roll has no total to read
  if (!card?.targets.length || !message.rolls?.length) return;
  const box = note("sots-extras sots-card-targets", "");
  if (card.kind === "attack" && card.damage) box.append(damageNote(card.damage));
  box.append(...headNotes(message, card), ...card.targets.map((_, at) => targetRow(message, card, at)), ...footNotes(message, card));
  (html.querySelector(".message-content") ?? html).append(box);
}

/** Where a hit was applied: what it took, and the GM's button to take it back. */
function appliedHtml(/** @type {Spot} */ { card, at, actor, track }, /** @type {number} */ n) {
  const key = appliedKey(at, track);
  const did = card.undo?.[key];
  const drained = (card.drained?.[key] ?? []).map((d) => t("Drained", { n: d.n, name: d.name })).join(", ");
  const undo = mayUndo(game.user) && did?.changes ? ` <button type="button" class="sots-card-undo" data-sots-undo="${esc(track)}" data-at="${at}">${esc(t("Undo"))}</button>` : "";
  const ward = did?.ward ? ` (${esc(actor.items?.get(did.ward)?.name ?? wardSays("Drawn"))})` : "";
  return `<span class="sots-card-done">${esc(t(seesFoe(actor, track) ? "Applied" : "AppliedUnseen", { n, track: t(track) }))}${ward}${drained ? ` (${esc(drained)})` : ""}</span>${undo}`;
}

/** The sum a hit makes: the damage, less the target's Armor or Grit; a foe's other Armor or Grit says when it holds, also where it is none. */
function sumHtml(/** @type {Spot} */ { card, actor, track }, /** @type {ReturnType<typeof takenBy>} */ { soak, ignored, half, untouched }, /** @type {number} */ total) {
  const name = t(`Soak.${track}`);
  const about = { ability: card.ability, tags: card.route?.tags ?? [] };
  const other = otherSays(actor, SOAK[track], about);
  return [
    other ? t("Other", { name, n: statNow(actor, SOAK[track], about), when: other }) : "",
    soak > 0 ? t("Less", { total, soak, name }) : "",
    ignored.n ? t("Ignores", { by: ignored.name, n: ignored.n, name }) : "",
    half ? wardSays(halvedNow(actor, track) ? "Half" : "Guarded") : "",
    untouched ? t("Untouched") : "",
  ].filter(Boolean).map((x) => ` <span class="sots-card-sum">${esc(x)}</span>`).join("");
}

/** The wards and charms the hurt one may draw on for a hit, once they see what it does. */
function wardsHtml(/** @type {Spot} */ spot, /** @type {number} */ total, /** @type {boolean} */ may) {
  const { card, at, actor, track } = spot;
  const button = (/** @type {string} */ id, /** @type {string} */ label) => ` <button type="button" data-sots-apply="${esc(track)}" data-ward="${esc(id)}" data-uuid="${esc(card.targets[at].uuid)}" ${may && gmHere() ? "" : "disabled"}>${esc(label)}</button>`;
  const [wards, charm] = [wardsOver(actor), charmOver(actor)];
  const flashback = isFoe(actor) ? "" : flashbackButton();
  return `${wards.map((w) => button(w.id, wardSays(wards.length > 1 ? "UseOf" : "Use", { name: w.by, n: takenBy(spot, total, "ward").n, track: t(track) }))).join("") || flashback}${charm ? button(charm.id, wardSays("Charm", { item: charm.name, n: takenBy(spot, total, "charm").n, track: t(track) })) : ""}`;
}

/**
 * A target's Apply button, or what was applied.
 * @param {Spot} spot
 * @param {number} total the damage before Armor or Grit
 */
function applyButton(spot, total) {
  const { message, card, at, actor, track } = spot;
  const done = card.applied?.[appliedKey(at, track)];
  if (done !== undefined) return appliedHtml(spot, done);
  const may = (message.isOwner && gmHere()) || actor.isOwner;
  const taken = takenBy(spot, total);
  // the numbers after Armor or Grit would tell a player who may not see it
  const sees = seesFoe(actor, track === "health" ? "armor" : "grit");
  const button = (/** @type {string} */ data, /** @type {string} */ key, /** @type {number} */ n) => `<button type="button" data-sots-apply="${esc(track)}"${data} data-uuid="${esc(card.targets[at].uuid)}" ${may ? "" : "disabled"}>${esc(t(`${key}${sees ? "" : "Unseen"}`, { n, track: t(track) }))}</button>`;
  // a critical and the foes besides are one or the other: the hit without its dice keeps the others open
  const crit = card.kind === "attack" && !card.own?.[at] ? card.damage?.crit : undefined;
  const plain = crit && moreFoes(message, card).length ? ` ${button(' data-plain="true"', "ApplyPlain", takenBy(spot, int(crit.total) + int(aidOf(card, at))).n)}` : "";
  const wards = sees && taken.n && !taken.half ? wardsHtml(spot, total, may) : "";
  return `${button("", plain ? "ApplyCrit" : "Apply", taken.n)}${plain}${wards}${sees ? sumHtml(spot, taken, total) : ""}`;
}
