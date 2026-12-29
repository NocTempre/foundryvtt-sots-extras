/**
 * Hazards the GM sets on people: a fall or a fire deals its damage by a card
 * like any other, heat or cold hinders until it is taken off, and whoever is
 * without air holds their breath while they can, then tests Health each round,
 * Dazed at the first failure and out at the second. What each does is the GM's own (the hazards table, the rules
 * values), so a world without them shows nothing.
 */
import { heroesHere, partyHeroes } from "../party.mjs";
import { payerOf } from "./ranks.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { inTurn, removal } from "../sheet/writes.mjs";
import { onRelay, relay } from "../relay.mjs";
import { onFollowed } from "./follow.mjs";
import { bandPenalty } from "./bands.mjs";
import { airDifficulty, hazardFormula, hazardName, hazardTrack } from "./hazard-math.mjs";
import { blindOffered, blindStatus, isBlind } from "./blind.mjs";
import { kindOf, nowOf, swap } from "./effects.mjs";
import { mark } from "./defeat.mjs";
import { burnsOf, putHarm, staysSays } from "./harm.mjs";
import { harmFormula } from "./harm-math.mjs";
import { expose } from "./diseases.mjs";
import { askFor, onPaid, openFor } from "./spending.mjs";
import { rulesValues, setRules, setTable } from "./rules.mjs";
import { getTable, paletteIcon } from "./table-store.mjs";
import { affliction, ails } from "../sheet/afflictions.mjs";
import { current, trackName } from "../sheet/tracks.mjs";
import { trackTest } from "../sheet/track-test.mjs";
import { ask } from "../sheet/rolls.mjs";
import { boardHead, sumRow, whoField } from "../sheet/board-parts.mjs";
import { save } from "../sheet/board-save.mjs";
import { change, tell } from "./undo.mjs";
import { messageOf, onCard, onPress } from "../chat.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";

/** @typedef {import("./hazard-math.mjs").Air} Air */

const t = words("Hazard");
/** The actor's flag for its rounds without `air`; what heat or cold and being Dazed add are temporary effects (effects.mjs). */
const FLAG = "exposure";

const rows = () => getTable("hazards").filter((r) => hazardName(r) && hazardFormula(r, 1, 0));
const hurtPenalty = () => bandPenalty(1, getTable("healthBands"));
/** Whether the world has the figures for going without air. */
export const airOffered = () => int(rulesValues().airTest) > 0;

/** Whether the world has any hazard's figures. */
export const hazardsOffered = () => rows().length > 0 || airOffered() || blindOffered();

/** What heat or cold adds to someone's tests until it is taken off, spared it for now or not. */
const climateOn = (/** @type {any} */ actor) => int(nowOf(actor).climate);

/**
 * What heat or cold, and a first failure without air, add to a hero's tests.
 * @param {any} actor
 * @returns {{climate: {n: number, why: string}|null, dazed: {n: number, why: string}|null}}
 */
export function exposureOf(actor) {
  const [climate, dazed] = [climateOn(actor), int(nowOf(actor).dazed)].map((n, i) => (i || !nowOf(actor).spared ? n : 0));
  return { climate: climate ? { n: climate, why: t("ClimateWhy", { n: climate }) } : null, dazed: dazed ? { n: dazed, why: t("DazedWhy", { n: dazed }) } : null };
}

/**
 * Who may be in it: the heroes, and whoever stands on the scene or is targeted.
 * @returns {{uuid: string, name: string, img: string, actor: any, hero: any, picked: boolean}[]}
 */
export function people() {
  const canvas = /** @type {any} */ (globalThis).canvas;
  const picked = new Set([...(canvas?.tokens?.controlled ?? []), .../** @type {any} */ (game.user?.targets ?? [])].map((/** @type {any} */ x) => x.actor?.uuid));
  const tokens = /** @type {any[]} */ (canvas?.scene?.tokens?.contents ?? []).filter((x) => x.actor).map((x) => ({ uuid: String(x.uuid), name: String(x.name), actor: x.actor }));
  const heroes = heroesHere().filter((a) => !tokens.some((x) => x.actor === a)).map((a) => ({ uuid: String(a.uuid), name: String(a.name), actor: a }));
  return [...heroes, ...tokens].map(({ actor, ...p }) => ({ ...p, img: String(actor.img ?? ""), actor, hero: actor.type === "pc" ? actor : null, picked: picked.has(actor.uuid) }));
}

/** @typedef {import("./hazard-math.mjs").Hazard} Hazard */

/** The table's row a pick stands for; none for heat or cold, blindness, no air and one made up. */
const rowAt = (/** @type {Hazard[]} */ list, /** @type {unknown} */ what) => (String(what).startsWith("row:") ? list[Number(String(what).slice("row:".length))] : undefined);

/**
 * @typedef {{list: Hazard[], all: ReturnType<typeof people>, rowOf: (got: Record<string, any>) => Hazard|null}} From the table's hazards, who may be in it, and the hazard picked with its figures as they stand on the board
 */

const inputOf = (/** @type {HTMLFormElement} */ form, /** @type {string} */ name) => /** @type {HTMLInputElement} */ (form.elements.namedItem(name));
const boxesOf = (/** @type {HTMLFormElement} */ form) => /** @type {HTMLInputElement[]} */ ([...form.querySelectorAll("[name=who]")]);

/**
 * Fills the fields in from the hazard picked.
 * @param {HTMLFormElement} form
 * @param {Hazard|undefined} row
 */
function fillHazard(form, row) {
  for (const k of /** @type {const} */ (["each", "modifier", "least"])) inputOf(form, k).value = String(int(row?.[k]));
  inputOf(form, "change").step = String(int(row?.step) || 1);
  inputOf(form, "track").value = hazardTrack(row);
  inputOf(form, "armor").checked = Boolean(row?.armor);
  delete inputOf(form, "fixed").dataset.typed;
}

/**
 * Ticks who is in it: heat or cold, and blindness, show who is now, to add to or take off.
 * @param {HTMLFormElement} form
 * @param {ReturnType<typeof people>} all
 */
function tickThose(form, all) {
  const what = inputOf(form, "what").value;
  const isPicked = (/** @type {ReturnType<typeof people>[number]} */ p) => {
    if (what === "climate") return climateOn(p.hero) > 0;
    return what === "blind" ? isBlind(p.actor) : p.picked;
  };
  for (const [i, box] of boxesOf(form).entries()) box.checked = isPicked(all[i]);
}

/** What one field changes in the others when it is typed or picked. */
const FOLLOWS = /** @type {Record<string, (form: HTMLFormElement, event: Event) => void>} */ ({
  // what keeps Armor out of it is written of Health alone (p. 75)
  track: (form) => {
    inputOf(form, "armor").checked = inputOf(form, "track").value === "morale";
  },
  // thrown once into a fire, it is that much weaker for the scene
  stone: (form, event) => {
    if (event.type !== "change") return;
    const [stone, moved] = [inputOf(form, "stone"), inputOf(form, "change")];
    moved.value = String(int(moved.value) + int(stone.dataset.by) * (stone.checked ? -1 : 1));
  },
  fixed: (form) => {
    inputOf(form, "fixed").dataset.typed = "1";
  },
  goes: (form) => {
    const pick = /** @type {HTMLSelectElement} */ (/** @type {unknown} */ (inputOf(form, "goes")));
    const { out = "", rounds = "" } = pick.selectedOptions.item(0)?.dataset ?? {};
    [inputOf(form, "goesOut").value, inputOf(form, "goesRounds").value] = [out, rounds];
    form.querySelector("[data-goes]")?.toggleAttribute("hidden", !pick.value);
  },
});

/**
 * The fields a hazard needs are shown, the rest hidden.
 * @param {HTMLFormElement} form
 * @param {{row: boolean, each: boolean}} has whether it is one that does damage, and whether its dice go by how many times
 */
function showFields(form, { row, each }) {
  const what = inputOf(form, "what").value;
  const shown = { row, each: row && each, die: row && !each, custom: what === "custom", climate: what === "climate", air: what === "air" };
  for (const el of /** @type {NodeListOf<HTMLElement>} */ (form.querySelectorAll("[data-for]"))) el.hidden = !shown[/** @type {keyof typeof shown} */ (el.dataset.for)];
  // heat and cold are for the heroes
  for (const box of boxesOf(form)) if (box.parentElement) box.parentElement.hidden = "anyone" in box.dataset && !row && what === "climate";
}

/**
 * What it does, in a line; the damage it deals is filled in until it is typed over.
 * @param {HTMLFormElement} form
 * @param {Hazard|null} row
 * @param {boolean} each
 */
function sayHazard(form, row, each) {
  const what = inputOf(form, "what").value;
  const ruled = row ? hazardFormula(row, int(inputOf(form, "times").value), int(inputOf(form, "change").value)) : "";
  const fixed = inputOf(form, "fixed");
  if (!fixed.dataset.typed) fixed.value = each ? ruled || "0" : "";
  const says = fixed.value === "" ? ruled : String(int(fixed.value) || "");
  const doesSays = () => {
    if (row) return says ? t("Does", { formula: says }) : t("Nothing");
    const held = int(inputOf(form, "held").value);
    if (what === "air") return t(held > 0 ? "AirHeld" : "AirDoes", { n: int(rulesValues().airTest), held });
    return what === "blind" ? t("BlindDoes") : t("ClimateDoes", { n: int(inputOf(form, "adds").value) });
  };
  const line = form.querySelector(".sots-hazard-does");
  if (line) line.textContent = doesSays();
}

/**
 * What is picked decides the fields shown and what they start at, and the line says what it does.
 * @param {HTMLFormElement} form
 * @param {From} from
 */
function followHazard(form, { list, all, rowOf }) {
  const follow = (/** @type {Event} */ event) => {
    const from = /** @type {HTMLInputElement|null} */ (event.target)?.name ?? "what";
    const picked = rowAt(list, inputOf(form, "what").value);
    if (from === "what" || event.type === "open") {
      fillHazard(form, picked);
      if (event.type === "change") tickThose(form, all);
    }
    if (Object.hasOwn(FOLLOWS, from)) FOLLOWS[from](form, event);
    // the board takes the colour of what is hurt
    form.closest(".application")?.querySelector(".sots-board-head")?.setAttribute("data-hurts", inputOf(form, "track").value);
    const row = rowOf(Object.fromEntries(new FormData(form).entries()));
    const each = Boolean(int(picked?.each));
    showFields(form, { row: Boolean(row), each });
    sayHazard(form, row, each);
  };
  form.addEventListener("input", follow);
  form.addEventListener("change", follow);
  follow(new Event("open"));
}

/**
 * What the board would save: a hazard's own figures, a new hazard, or what being Dazed adds.
 * @param {Record<string, any>} got
 * @param {Hazard[]} list
 * @param {Hazard|null} row as the board has it
 * @returns {import("../sheet/board-save.mjs").Saver[]}
 */
function saveHazard(got, list, row) {
  const dazed = Math.max(0, int(got.dazed));
  if (got.what === "air") {
    return dazed === int(rulesValues().airDazed) ? [] : [{ says: `${t("DazedAdds")} ${dazed}`, run: async () => {
      await setRules({ airDazed: dazed });
      return {};
    } }];
  }
  if (!row) return [];
  if (got.what === "custom") {
    return String(got.name ?? "").trim() ? [{ says: t("SaveNew", { name: hazardName(row) }), run: async () => {
      await setTable("hazards", [...getTable("hazards"), row]);
      return {};
    } }] : [];
  }
  const was = rowAt(list, got.what);
  if (!was) return [];
  const changed = /** @type {const} */ (["each", "modifier", "least"]).filter((k) => int(was[k]) !== int(row[k]));
  const moved = hazardTrack(was) !== hazardTrack(row);
  const worn = Boolean(was.armor) !== Boolean(row.armor);
  if (!changed.length && !moved && !worn) return [];
  const name = hazardName(was);
  return [{
    says: `${name}: ${changed.map((k) => `${t({ each: "Each", modifier: "Modifier", least: "Least" }[k])} ${int(row[k])}`).concat(moved ? [trackName(hazardTrack(row))] : [], worn ? [t(row.armor ? "ArmorHelps" : "ArmorNot")] : []).join(", ")}`,
    run: async () => {
      await setTable("hazards", getTable("hazards").map((r) => (hazardName(r) === name ? { ...r, ...Object.fromEntries(changed.map((k) => [k, row[k]])), ...(moved ? { track: hazardTrack(row) } : {}), ...(worn ? { armor: Boolean(row.armor) } : {}) } : r)));
      return {};
    },
  }];
}

const number = (/** @type {string} */ name, /** @type {string} */ label, /** @type {number|string} */ value, shown = "", more = "") => `<div class="form-group" ${shown ? `data-for="${shown}"` : ""}><label>${esc(label)}</label><input name="${name}" type="number" step="1" value="${value}" ${more}></div>`;

/**
 * The hazards to pick from, and the name and track of the one picked.
 * @param {Hazard[]} list
 */
function whatFields(list) {
  const options = [...list.map((r, i) => [`row:${i}`, hazardName(r)]), ...(airOffered() ? [["air", t("Air")]] : []), ...(hurtPenalty() ? [["climate", t("Climate")]] : []), ...(blindOffered() ? [["blind", t("Blind")]] : []), ["custom", t("Custom")]];
  return `<div class="form-group"><label>${esc(t("What"))}</label><select name="what">${options.map(([k, n]) => `<option value="${esc(k)}">${esc(n)}</option>`).join("")}</select></div><div class="form-group" data-for="custom"><label>${esc(t("Name"))}</label><input name="name" type="text"></div><div class="form-group" data-for="row"><label>${esc(t("Track"))}</label><select name="track">${["health", "morale"].map((k) => `<option value="${k}">${esc(trackName(k))}</option>`).join("")}</select></div>`;
}

/** The damage it deals, and what makes it more or less. */
function damageFields() {
  const stone = Math.max(0, int(rulesValues().gearFire));
  const sum = sumRow({
    title: t("Damage"),
    start: number("each", t("Each"), 0, "each", 'min="1"') + number("modifier", t("Modifier"), 0, "die"),
    pieces: number("times", t("Times"), 1, "each", 'min="1"') + number("change", t("Change"), 0) + number("least", t("Least"), 0, "die", 'min="0"'),
    final: number("fixed", t("Deals"), "", "", `min="0" placeholder="${esc(t("AsRolled"))}"`),
  });
  return `<div data-for="row">${sum}<label class="checkbox"><input type="checkbox" name="armor"> ${esc(t("ArmorHelps"))}</label>${stone ? `<label class="checkbox"><input type="checkbox" name="stone" data-by="${stone}"> ${esc(t("FireDamped", { n: stone }))}</label>` : ""}</div>`;
}

/** Whether it goes on: a fire that is not put out does, for as long as what burns does. */
function goesFields() {
  const burns = burnsOf(getTable("burns"));
  return `<div data-for="row"><div class="form-group"><label>${esc(t("Goes"))}</label><select name="goes"><option value="">${esc(game.i18n?.localize("SOTS-EXTRAS.Pick.Off") ?? "")}</option>${burns.map((b, i) => `<option value="${i}" data-out="${b.difficulty}" data-rounds="${esc(b.rounds)}">${esc(b.name)} (${esc(staysSays(b.rounds))})</option>`).join("")}<option value="custom" data-out="" data-rounds="">${esc(t("Custom"))}</option></select></div>`
    + `<div data-goes hidden>${number("goesOut", t("GoesOut"), "", "", 'min="0"')}<div class="form-group"><label>${esc(t("GoesRounds"))}</label><input name="goesRounds" type="text" value="" placeholder="${esc(t("GoesUntil"))}"></div></div></div>`;
}

/**
 * The GM's window for a hazard.
 * @param {Hazard[]} list
 * @param {ReturnType<typeof people>} all
 */
const hazardBoard = (list, all) =>
  `${boardHead({ name: t("Title"), track: "health", attack: true, icon: paletteIcon("health") })
  + whatFields(list)
  + damageFields()
  + goesFields()
  + number("adds", t("Adds"), hurtPenalty(), "climate", 'min="1"')
  + number("held", t("Held"), int(rulesValues().airHeld), "air", 'min="0"')
  + number("dazed", t("DazedAdds"), int(rulesValues().airDazed), "air", 'min="0"')
  }<p class="sots-hazard-does"></p>${
    whoField(t("Who"), all.map((p) => ({ id: p.uuid, name: p.name, img: p.img, on: p.picked, data: p.hero ? "" : "data-anyone" })))}`;

/** @typedef {ReturnType<typeof people>} People */

/**
 * Heat or cold comes over the heroes picked, and leaves the others.
 * @param {People} all
 * @param {People} who
 * @param {number} adds
 */
async function putClimate(all, who, adds) {
  for (const p of all) {
    const n = who.includes(p) ? adds : 0;
    if (!p.hero || climateOn(p.hero) === n) continue;
    const done = await swap(p.hero, ["climate"], n ? kindOf("climate", n) : null);
    await tell(p.hero, `<p>${esc(t(n ? "ClimateOn" : "ClimateOff", { name: p.hero.name, n }))}</p>${n ? spares() : ""}`, { ...done, flags: { climate: { actor: p.hero.uuid } } });
  }
}

/** What each pick that is no damage does. */
const BESIDES = /** @type {Record<string, (all: People, who: People, got: any) => Promise<void>>} */ ({
  climate: (all, who, got) => putClimate(all, who, Math.max(0, int(got.adds))),
  blind: async (all, who) => {
    for (const p of all) if (isBlind(p.actor) !== who.includes(p)) await mark(p.actor, blindStatus(), who.includes(p));
  },
  air: async (_all, who, got) => {
    for (const p of who) await begin(p.actor, Math.max(0, int(got.held)), Math.max(0, int(got.dazed)));
  },
});

/**
 * Rolls a hazard's damage for whoever is in it, for the table to apply.
 * @param {Hazard} row
 * @param {string} formula
 * @param {People} who
 */
async function rollHazard(row, formula, who) {
  const roll = await new foundry.dice.Roll(formula).evaluate();
  const name = hazardName(row);
  await roll.toMessage(/** @type {any} */ ({ speaker: { alias: name }, flavor: t("Flavor", { name }), flags: { [MODULE_ID]: { card: { kind: "damage", ability: "", tracks: [hazardTrack(row)], net: !row.armor, targets: who.map(({ uuid, name: n }) => ({ uuid, name: n })) } } } }));
}

/**
 * A hazard that goes on: its harm is put on whoever is in it, for the rounds left after the first.
 * @param {Hazard} row
 * @param {string} formula
 * @param {People} who
 * @param {any} got
 */
async function goOn(row, formula, who, got) {
  // the hit was the first of its rounds
  const ruled = harmFormula(got.goesRounds);
  const lasts = ruled ? int((await new foundry.dice.Roll(ruled).evaluate()).total) - 1 : null;
  if (lasts !== null && lasts < 1) return;
  const what = burnsOf(getTable("burns")).find((_, i) => String(i) === got.goes)?.name ?? hazardName(row);
  const out = Math.max(0, int(got.goesOut));
  for (const p of who) {
    const on = await putHarm(p.actor, { from: "burns", name: what, icon: "icons/svg/fire.svg", harm: { formula, rounds: lasts, more: 0, lower: [], adds: 0, long: false }, track: hazardTrack(row), bare: !row.armor, ...(out ? { out: { difficulty: out, ability: "athletics" } } : {}) });
    await tell(p.actor, `<p>${esc(t(lasts === null ? "GoesOn" : "GoesOnFor", { name: p.name, what, n: lasts ?? 0 }))}</p>`, { made: [on.uuid], flags: { harm: { on: p.actor.uuid, id: on.id } } });
  }
}

/**
 * The hazard picked, with its figures as they stand on the board; null for what does no damage.
 * @param {Hazard[]} list
 * @param {Record<string, any>} got
 * @returns {Hazard|null}
 */
function hazardOn(list, got) {
  const row = got.what === "custom" ? { kind: String(got.name ?? "").trim() || t("Custom") } : rowAt(list, got.what);
  if (!row) return null;
  const hurts = { ...row, track: got.track, armor: Boolean(got.armor) };
  return int(row.each) ? { ...hurts, each: int(got.each) } : { ...hurts, modifier: int(got.modifier), least: int(got.least) };
}

/** The GM picks a hazard and who is in it. */
export async function openHazards() {
  if (!game.user?.isGM || !hazardsOffered()) return;
  const list = rows();
  const all = people();
  const rowOf = (/** @type {Record<string, any>} */ got) => hazardOn(list, got);
  const follow = (/** @type {HTMLFormElement} */ form) => {
    followHazard(form, { list, all, rowOf });
  };
  const got = /** @type {any} */ (await ask(t("Title"), hazardBoard(list, all), t("Go"), {}, { cls: "sots-hazard-dialog", many: ["who"], follow, savers: (now) => saveHazard(now, list, rowOf(now)) }));
  if (!got) return;
  if (got.save) {
    await save(null, saveHazard(got, list, rowOf(got)));
    return;
  }
  const who = all.filter((p) => got.who.includes(p.uuid));
  // heat, cold and blindness are taken off whoever is not chosen
  if (!who.length && !["climate", "blind"].includes(got.what)) {
    void ui.notifications?.info(t("Nobody"));
    return;
  }
  if (Object.hasOwn(BESIDES, got.what)) {
    await BESIDES[got.what](all, who, got);
    return;
  }
  const row = rowOf(got);
  if (!row) return;
  const formula = got.fixed === "" ? hazardFormula(row, int(got.times), int(got.change)) : String(Math.max(0, int(got.fixed)) || "");
  if (!formula) return;
  await rollHazard(row, formula, who);
  if (got.goes) await goOn(row, formula, who, got);
}

/** The ability that keeps heat and cold off, as the sheet prints it. */
const SPARES = "Wilderness Mastery";

/** The buttons that spend it: for the hero's own sake, or everyone's. */
const spares = () => /** @type {const} */ ([["one", "SpareOne", "climateOne"], ["all", "SpareAll", "climateAll"]]).filter(([, , rule]) => int(rulesValues()[rule]) > 0).map(([what, says, rule]) => `<button type="button" data-sots-spare="${what}">${esc(t(says, { n: int(rulesValues()[rule]), ability: SPARES }))}</button>`).join("");

/** A click on one of them: the hero pays for themselves at once, and everyone's share is asked of the table. */
async function spare(/** @type {any} */ actor, /** @type {string|undefined} */ what) {
  if (what === "all") {
    if (!openFor((x) => x.kind === "climate")) await askFor({ ability: SPARES, need: int(rulesValues().climateAll), what: t("ToSpare"), then: { kind: "climate" } });
    return;
  }
  const n = int(rulesValues().climateOne);
  const item = payerOf(actor, "wilderness-mastery");
  const none = () => ui.notifications?.info(t("NoneOf", { name: actor.name, ability: SPARES }));
  if (!item) {
    void none();
    return;
  }
  // the ability's turn: putting the effect on takes the hero's own
  await inTurn(item, async () => {
    if (!climateOn(actor) || nowOf(actor).spared) return;
    if (int(item.system.pool) < n) {
      void none();
      return;
    }
    const changes = await change(item, { "system.pool": int(item.system.pool) - n });
    await tell(actor, `<p>${esc(t("Spared", { name: actor.name }))}</p>`, { changes, ...(await swap(actor, [], kindOf("spared"))) });
  });
}

/**
 * A line about someone without air, with what may be done next.
 * @param {any} actor
 * @param {string} body
 * @param {number} round
 * @param {{changes?: import("./undo.mjs").Change[], rolls?: any[], made?: string[], ended?: import("./undo.mjs").Ended[]}} [done]
 */
const say = (actor, body, round, done = {}) => tell(actor, body, { ...done, flags: { air: { actor: actor.uuid, round } } });

const airOf = (/** @type {any} */ actor) => /** @type {Air|null} */ (actor?.getFlag(MODULE_ID, FLAG)?.air ?? null);
const next = () => `<button type="button" data-sots-air="next">${esc(t("Next"))}</button><button type="button" data-sots-air="breathe">${esc(t("Breathe"))}</button>`;

/** The rounds without air, with what being Dazed adds now in place of what it was to. */
const dazedBy = (/** @type {any} */ actor, /** @type {Air} */ air) => ({ ...air, dazed: int(nowOf(actor).dazed) });

/** A test without air now: the round's Difficulty, and what a disease in the lungs adds. */
const airTestOf = (/** @type {any} */ actor, /** @type {Air} */ air, /** @type {boolean} */ active) => airDifficulty(rulesValues(), dazedBy(actor, air), active) + [...(actor.items ?? [])].filter(ails).reduce((sum, i) => sum + affliction(i).breath, 0);

/** Whether a hero has failed often enough to be out; never while the rules do not say how often. */
const isOut = (/** @type {number} */ fails) => int(rulesValues().airFails) > 0 && fails >= int(rulesValues().airFails);

/** Whether someone has no breath left to hold; false while they hold it. */
export const isSuffocating = (/** @type {any} */ actor) => (airOf(actor)?.round ?? 0) > 0;

/** Whether someone is without air, their breath held or not. */
export const isAirless = (/** @type {any} */ actor) => Boolean(airOf(actor));

/**
 * The rounds without air begin; nothing for one already in them, since only a gasp of air starts the count again.
 * @param {any} actor
 * @param {number} held rounds of held breath first: they count up to the first round of suffocating, which is 1
 * @param {number} [dazed] what being Dazed adds, where the GM said
 */
const begin = (actor, held, dazed) => inTurn(actor, async () => {
  if (!airOf(actor)) await airRound(actor, { round: 1 - held, fails: 0, tested: 0, dazed: dazed ?? int(rulesValues().airDazed) });
});

/** They breathe again, and are Dazed no more; nothing for one who does. */
const breathe = (/** @type {any} */ actor) => inTurn(actor, async () => {
  if (!airOf(actor)) return;
  const changes = await change(actor, { [`flags.${MODULE_ID}.${FLAG}.air`]: removal() });
  await say(actor, `<p>${esc(t("Breathes", { name: actor.name }))}</p>${actor.type === "pc" ? `<button type="button" data-sots-air="expose">${esc(t("Expose"))}</button>` : ""}`, 0, { changes, ...(await swap(actor, ["dazed"])) });
});

/**
 * Takes someone's air away, a hero's or a foe's, from any client.
 * @param {any} actor
 * @param {{held?: boolean}} [how] held: they had warning, and hold their breath for as long as the rules say
 */
export const startAir = (actor, { held = false } = {}) => relay("airless", { actor: String(actor.uuid), held });

/** Gives someone their air back, from any client. */
export const stopAir = (/** @type {any} */ actor) => relay("breathe", { actor: String(actor.uuid) });

/**
 * A round without air begins: breath still held, a test to make, or a die of
 * Health gone for one already out.
 * @param {any} actor
 * @param {Air} air
 */
async function airRound(actor, air) {
  const rules = rulesValues();
  const changes = await change(actor, { [`flags.${MODULE_ID}.${FLAG}.air`]: { ...air, dazed: int(air.dazed ?? rules.airDazed) } });
  if (air.round < 1) {
    await say(actor, `<p>${esc(t("Holds", { name: actor.name, n: 1 - air.round }))}</p>${next()}`, air.round, { changes });
    return;
  }
  if (!isOut(air.fails)) {
    const button = (/** @type {boolean} */ active) => `<button type="button" data-sots-air="${active ? "active" : "still"}" data-board>${esc(t(active ? "TestActive" : "Test", { n: airTestOf(actor, air, active) }))}</button>`;
    await say(actor, `<p>${esc(t("Round", { name: actor.name, n: air.round }))}</p>${button(false)}${int(rules.airActive) ? button(true) : ""}${next()}`, air.round, { changes });
    return;
  }
  const { item, value } = current(actor, "health");
  const roll = await new foundry.dice.Roll(`${Math.max(0, int(rules.airLoss))}d6`).evaluate();
  changes.push(...(await change(item ?? actor, { [item ? "system.pool" : "system.resources.health.value"]: value - int(roll.total) })));
  await say(actor, `<p>${esc(t("Dying", { name: actor.name, n: int(roll.total) }))}</p>${await roll.render()}${next()}`, air.round, { changes, rolls: [roll] });
}

/** The buttons that run the rounds, which are the GM's. */
const RUNS = /** @type {Record<string, (actor: any, air: Air) => Promise<void>>} */ ({
  next: (actor, air) => inTurn(actor, () => airRound(actor, { ...air, round: air.round + 1 })),
  breathe: (actor) => breathe(actor),
});

/**
 * A press on a card about someone without air.
 * @param {string} what
 * @param {{actor: string, round: number}|undefined} flag the card's
 */
function onAir(what, flag) {
  const actor = /** @type {any} */ (flag ? foundry.utils.fromUuidSync(flag.actor) : null);
  if (what === "expose") {
    if (game.user?.isGM) void expose(actor);
    return;
  }
  const air = airOf(actor);
  // a card from a round gone by, or after the hero breathes, does nothing
  if (!actor?.isOwner || !air || air.round !== flag?.round) {
    if (flag) ui.notifications?.info(t("Past"));
    return;
  }
  if (Object.hasOwn(RUNS, what)) {
    if (game.user?.isGM) void RUNS[what](actor, air);
    return;
  }
  if (isOut(air.fails) || air.tested === air.round) {
    void ui.notifications?.info(t("Tested"));
    return;
  }
  void trackTest(actor, "health", airTestOf(actor, air, what === "active"), { kind: "air", actor: actor.uuid, round: air.round });
}

/**
 * @param {HTMLButtonElement} pressed
 */
function onClick(pressed) {
  const sparing = pressed.closest("[data-sots-spare]");
  if (sparing instanceof HTMLButtonElement) {
    const of = messageOf(sparing)?.getFlag(MODULE_ID, "climate")?.actor;
    const hero = /** @type {any} */ (of ? foundry.utils.fromUuidSync(of) : null);
    if (hero?.isOwner) void spare(hero, sparing.dataset.sotsSpare);
    return;
  }
  const button = pressed.closest("[data-sots-air]");
  if (button instanceof HTMLButtonElement && !button.disabled) onAir(button.dataset.sotsAir ?? "", messageOf(button)?.getFlag(MODULE_ID, "air"));
}

/** A test for air decided: its fails count up, and dazed or out follow. */
async function breathed(/** @type {{actor: string, round: number}} */ what, /** @type {{passed: boolean}} */ { passed }) {
  const actor = /** @type {any} */ (foundry.utils.fromUuidSync(what.actor));
  const now = airOf(actor);
  if (now?.round !== what.round || now.tested === what.round) return;
  const fails = now.fails + (passed ? 0 : 1);
  const changes = await change(actor, { [`flags.${MODULE_ID}.${FLAG}.air`]: { ...now, fails, tested: what.round } });
  if (passed) return;
  const daze = int(now.dazed ?? rulesValues().airDazed);
  const dazed = fails === 1 && daze ? await swap(actor, ["dazed"], kindOf("dazed", daze)) : {};
  if (isOut(fails)) await relay("out", { actor: actor.uuid, track: "health", bleeds: false });
  await say(actor, `<p>${esc(t(isOut(fails) ? "Out" : "Dazed", { name: actor.name, n: daze }))}</p>`, what.round, { changes, ...dazed });
}

export function registerHazards() {
  onFollowed("air", breathed);
  // the points are paid: whoever is in heat or cold is out of it for the scene
  onPaid("climate", async () => {
    const made = [];
    for (const hero of partyHeroes()) if (climateOn(hero) && !nowOf(hero).spared) made.push(...(await swap(hero, [], kindOf("spared"))).made);
    return { changes: [], made, says: t("AllSpared") };
  });
  const from = (/** @type {any} */ data) => /** @type {any} */ (foundry.utils.fromUuidSync(String(data?.actor)));
  onRelay("airless", (/** @type {any} */ data) => {
    const actor = from(data);
    if (actor && airOffered()) return begin(actor, data.held ? Math.max(0, int(rulesValues().airHeld)) : 0);

    return undefined;
  });
  onRelay("breathe", (/** @type {any} */ data) => {
    const actor = from(data);
    if (actor) return breathe(actor);

    return undefined;
  });
  onPress("[data-sots-spare], [data-sots-air]", onClick);
  // a hand at someone's throat takes the air at once, and gives it back
  const throttled = (/** @type {any} */ effect) => (effect.getFlag(MODULE_ID, "effect") === "strangled" && game.users?.activeGM?.isSelf ? effect.parent : null);
  Hooks.on("createActiveEffect", (/** @type {any} */ effect) => {
    const who = throttled(effect);
    if (who && airOffered() && !airOf(who)) void begin(who, 0);
  });
  Hooks.on("deleteActiveEffect", (/** @type {any} */ effect) => {
    const who = throttled(effect);
    if (who && airOf(who)) void breathe(who);
  });
  // the rounds are the GM's to run
  onCard((message, html) => {
    const flag = message.getFlag(MODULE_ID, "air");
    if (!flag || game.user?.isGM) return;
    const mine = /** @type {any} */ (foundry.utils.fromUuidSync(flag.actor))?.isOwner;
    for (const b of html.querySelectorAll(mine ? "[data-sots-air=next], [data-sots-air=breathe], [data-sots-air=expose]" : "[data-sots-air]")) b.remove();
  });
}
