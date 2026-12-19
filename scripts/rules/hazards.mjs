/**
 * Hazards the GM sets on people: a fall or a fire deals its damage by a card
 * like any other, heat or cold hinders until it is taken off, and a hero
 * without air tests Health each round, Dazed at the first failure and out at
 * the second. What each does is the GM's own (the hazards table, the rules
 * values), so a world without them shows nothing.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { relay } from "../relay.mjs";
import { followTest } from "./follow.mjs";
import { bandPenalty } from "./bands.mjs";
import { airDifficulty, hazardFormula, hazardName } from "./hazard-math.mjs";
import { blindOffered, blindStatus, isBlind } from "./blind.mjs";
import { mark } from "./defeat.mjs";
import { rulesValues } from "./rules.mjs";
import { getTable } from "./table-store.mjs";

/** @typedef {import("./hazard-math.mjs").Air} Air */

const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Hazard.${key}`, data) ?? key;
const esc = (/** @type {string} */ s) => foundry.utils.escapeHTML(String(s));
const int = (/** @type {unknown} */ v) => Math.trunc(Number(v) || 0);
/** The hero's flag for what it is in: `climate`, what heat or cold adds; `air`, its rounds without any. */
const FLAG = "exposure";
const gone = () => new (/** @type {any} */ (foundry).data.operators.ForcedDeletion)();

const rows = () => getTable("hazards").filter((r) => hazardName(r) && hazardFormula(r, 1, 0));
const hurtPenalty = () => bandPenalty(1, getTable("healthBands"));
const airOffered = () => int(rulesValues().airTest) > 0;
const healthOf = (/** @type {any} */ actor) => actor?.items?.find((/** @type {any} */ i) => i.system?.linkToResource && i.system?.resourceId === "health");

/** Whether the world has any hazard's figures. */
export const hazardsOffered = () => rows().length > 0 || airOffered() || blindOffered();

/**
 * What heat or cold, and a first failure without air, add to a hero's tests.
 * @param {any} actor
 * @returns {{climate: {n: number, why: string}|null, dazed: {n: number, why: string}|null}}
 */
export function exposureOf(actor) {
  const { climate, air } = actor?.getFlag?.(MODULE_ID, FLAG) ?? {};
  const dazed = int(air?.fails) ? int(air.dazed) : 0;
  return { climate: int(climate) ? { n: int(climate), why: t("ClimateWhy", { n: int(climate) }) } : null, dazed: dazed ? { n: dazed, why: t("DazedWhy", { n: dazed }) } : null };
}

/**
 * Who may be in it: the heroes, and whoever stands on the scene or is targeted.
 * @returns {{uuid: string, name: string, actor: any, hero: any, picked: boolean}[]}
 */
function people() {
  const canvas = /** @type {any} */ (globalThis).canvas;
  const picked = new Set([...(canvas?.tokens?.controlled ?? []), .../** @type {any} */ (game.user?.targets ?? [])].map((/** @type {any} */ x) => x.actor?.uuid));
  const tokens = /** @type {any[]} */ (canvas?.scene?.tokens?.contents ?? []).filter((x) => x.actor).map((x) => ({ uuid: String(x.uuid), name: String(x.name), actor: x.actor }));
  const heroes = /** @type {any[]} */ (game.actors?.contents ?? []).filter((a) => a.type === "pc" && a.hasPlayerOwner && !tokens.some((x) => x.actor === a)).map((a) => ({ uuid: String(a.uuid), name: String(a.name), actor: a }));
  return [...heroes, ...tokens].map(({ actor, ...p }) => ({ ...p, actor, hero: actor.type === "pc" ? actor : null, picked: picked.has(actor.uuid) }));
}

/** The GM picks a hazard and who is in it. */
export async function openHazards() {
  if (!game.user?.isGM || !hazardsOffered()) return;
  const list = rows();
  const all = people();
  const climate = hurtPenalty();
  const options = [...list.map((r, i) => [`row:${i}`, hazardName(r)]), ...(airOffered() ? [["air", t("Air")]] : []), ...(climate ? [["climate", t("Climate")]] : []), ...(blindOffered() ? [["blind", t("Blind")]] : [])];
  const got = await foundry.applications.api.DialogV2.prompt(/** @type {any} */ ({
    window: { title: t("Title") },
    classes: ["sots-extras", "sots-roll-dialog", "sots-ward-dialog", "sots-hazard-dialog"],
    content: `<div class="form-group"><label>${esc(t("What"))}</label><select name="what">${options.map(([k, n]) => `<option value="${esc(k)}">${esc(n)}</option>`).join("")}</select></div>
<div class="form-group" data-for="each"><label>${esc(t("Times"))}</label><input name="times" type="number" min="1" step="1" value="1"></div>
<div class="form-group" data-for="row"><label>${esc(t("Change"))}</label><input name="change" type="number" step="1" value="0"></div>
<p class="sots-hazard-does"></p>
<fieldset><legend>${esc(t("Who"))}</legend>${all.map((p) => `<label class="checkbox" ${p.hero ? "" : 'data-for="anyone"'}><input type="checkbox" name="who" value="${esc(p.uuid)}" ${p.picked ? "checked" : ""}> ${esc(p.name)}</label>`).join("")}</fieldset>`,
    render: (/** @type {any} */ _e, /** @type {any} */ dialog) => {
      const form = /** @type {HTMLFormElement} */ (dialog.element.querySelector("form"));
      /** what is picked decides the fields shown, and the line says what it does */
      const follow = (/** @type {Event} */ event) => {
        const what = /** @type {HTMLSelectElement} */ (form.elements.namedItem("what")).value;
        const row = what.startsWith("row:") ? list[Number(what.slice(4))] : null;
        const value = (/** @type {string} */ name) => int(/** @type {HTMLInputElement} */ (form.elements.namedItem(name)).value);
        for (const el of /** @type {NodeListOf<HTMLElement>} */ (form.querySelectorAll("[data-for]"))) el.hidden = el.dataset.for === "anyone" ? !row && what !== "blind" : !row || (el.dataset.for === "each" && !int(row.each));
        /** @type {HTMLInputElement} */ (form.elements.namedItem("change")).step = String(int(row?.step) || 1);
        // heat or cold, and blindness, show who is in it now, to add to or take off
        if (event.type === "change" && /** @type {HTMLElement} */ (event.target).getAttribute("name") === "what") for (const p of all) {
          const box = /** @type {HTMLInputElement|null} */ (form.querySelector(`[name=who][value="${CSS.escape(p.uuid)}"]`));
          if (box) box.checked = what === "climate" ? Boolean(exposureOf(p.hero).climate) : what === "blind" ? isBlind(p.actor) : p.picked;
        }
        const says = row ? hazardFormula(row, value("times"), value("change")) : "";
        const line = form.querySelector(".sots-hazard-does");
        if (line) line.textContent = row ? (says ? t("Does", { formula: says }) : t("Nothing")) : what === "air" ? t("AirDoes", { n: int(rulesValues().airTest) }) : what === "blind" ? t("BlindDoes") : t("ClimateDoes", { n: climate });
      };
      form.addEventListener("input", follow);
      form.addEventListener("change", follow);
      follow(new Event("open"));
    },
    ok: { label: t("Go"), callback: (/** @type {any} */ _e, /** @type {any} */ button) => ({ ...Object.fromEntries(new FormData(button.form).entries()), who: new FormData(button.form).getAll("who").map(String) }) },
    rejectClose: false,
  }));
  if (!got) return;
  const answers = /** @type {any} */ (got);
  const who = all.filter((p) => answers.who.includes(p.uuid));
  if (answers.what === "climate") {
    for (const p of all) if (p.hero && Boolean(exposureOf(p.hero).climate) !== who.includes(p)) await p.hero.update({ [`flags.${MODULE_ID}.${FLAG}.climate`]: who.includes(p) ? climate : gone() });
    return;
  }
  if (answers.what === "blind") {
    for (const p of all) if (isBlind(p.actor) !== who.includes(p)) await mark(p.actor, blindStatus(), who.includes(p));
    return;
  }
  if (answers.what === "air") {
    for (const p of who) if (p.hero) await inTurn(p.hero, () => airRound(p.hero, { round: 1, fails: 0, tested: 0 }));
    return;
  }
  const row = list[Number(String(answers.what).slice(4))];
  const formula = hazardFormula(row, int(answers.times), int(answers.change));
  if (!formula || !who.length) return;
  const roll = await new foundry.dice.Roll(formula).evaluate();
  const name = hazardName(row);
  await roll.toMessage(/** @type {any} */ ({ speaker: { alias: name }, flavor: t("Flavor", { name }), flags: { [MODULE_ID]: { card: { kind: "damage", ability: "", tracks: ["health"], targets: who.map(({ uuid, name: n }) => ({ uuid, name: n })) } } } }));
}

/**
 * A line about a hero without air, with what may be done next.
 * @param {any} actor
 * @param {string} body
 * @param {number} round
 */
const say = (actor, body, round) =>
  foundry.documents.ChatMessage.create(/** @type {any} */ ({
    speaker: foundry.documents.ChatMessage.getSpeaker({ actor }),
    content: `<div class="sots-extras sots-band-card">${body}</div>`,
    flags: { [MODULE_ID]: { air: { actor: actor.uuid, round } } },
  }));

const airOf = (/** @type {any} */ actor) => /** @type {Air|null} */ (actor?.getFlag(MODULE_ID, FLAG)?.air ?? null);
const next = () => `<button type="button" data-sots-air="next">${esc(t("Next"))}</button><button type="button" data-sots-air="breathe">${esc(t("Breathe"))}</button>`;

/**
 * A round without air begins: a test to make, or a die of Health gone for one
 * already out.
 * @param {any} actor
 * @param {Air} air
 */
async function airRound(actor, air) {
  const rules = rulesValues();
  await actor.update({ [`flags.${MODULE_ID}.${FLAG}.air`]: { ...air, dazed: int(rules.airDazed) } });
  if (air.fails < 2) {
    const button = (/** @type {boolean} */ active) => `<button type="button" data-sots-air="${active ? "active" : "still"}">${esc(t(active ? "TestActive" : "Test", { n: airDifficulty(rules, air, active) }))}</button>`;
    return void (await say(actor, `<p>${esc(t("Round", { name: actor.name, n: air.round }))}</p>${button(false)}${int(rules.airActive) ? button(true) : ""}${next()}`, air.round));
  }
  const item = healthOf(actor);
  const roll = await new foundry.dice.Roll("1d6").evaluate();
  if (item) await item.update({ "system.pool": int(item.system.pool) - int(roll.total) });
  await say(actor, `<p>${esc(t("Dying", { name: actor.name, n: int(roll.total) }))}</p>${next()}`, air.round);
}

/** @param {MouseEvent} event */
function onClick(event) {
  const button = /** @type {HTMLElement} */ (event.target)?.closest?.("[data-sots-air]");
  if (!(button instanceof HTMLButtonElement) || button.disabled) return;
  const flag = /** @type {any} */ (game.messages?.get(String(button.closest("[data-message-id]")?.getAttribute("data-message-id"))))?.getFlag(MODULE_ID, "air");
  const actor = /** @type {any} */ (flag ? foundry.utils.fromUuidSync(flag.actor) : null);
  const air = airOf(actor);
  // a card from a round gone by, or after the hero breathes, does nothing
  if (!actor?.isOwner || !air || air.round !== flag.round) return void (flag && ui.notifications?.info(t("Past")));
  const what = button.dataset.sotsAir;
  if (what === "next" || what === "breathe") {
    if (!game.user?.isGM) return;
    if (what === "next") return void inTurn(actor, () => airRound(actor, { ...air, round: air.round + 1 }));
    return void inTurn(actor, async () => {
      await actor.update({ [`flags.${MODULE_ID}.${FLAG}.air`]: gone() });
      await say(actor, `<p>${esc(t("Breathes", { name: actor.name }))}</p>`, 0);
    });
  }
  const item = healthOf(actor);
  if (!item || air.fails >= 2 || air.tested === air.round) return void ui.notifications?.info(t("Tested"));
  void followTest(item, airDifficulty(rulesValues(), air, what === "active"), async ({ passed }) => {
    const now = airOf(actor);
    if (!now || now.round !== air.round || now.tested === air.round) return;
    const fails = now.fails + (passed ? 0 : 1);
    await actor.update({ [`flags.${MODULE_ID}.${FLAG}.air`]: { ...now, fails, tested: air.round } });
    if (passed) return;
    if (fails > 1) await relay("out", { actor: actor.uuid, track: "health", bleeds: false });
    await say(actor, `<p>${esc(t(fails > 1 ? "Out" : "Dazed", { name: actor.name, n: int(rulesValues().airDazed) }))}</p>`, air.round);
  });
}

export function registerHazards() {
  Hooks.once("ready", () => document.body.addEventListener("click", onClick));
  // the rounds are the GM's to run
  Hooks.on("renderChatMessageHTML", (/** @type {any} */ message, /** @type {HTMLElement} */ html) => {
    if (!message.getFlag(MODULE_ID, "air") || game.user?.isGM) return;
    for (const b of html.querySelectorAll("[data-sots-air=next], [data-sots-air=breathe]")) b.remove();
  });
}
