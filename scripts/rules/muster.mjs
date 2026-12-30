/**
 * What Foundry's own Begin brings to a fight saved before play, by an import
 * or by hand: the heroes join, as many of each foe come as its token says, a
 * track given per Hero is offered to the GM as a sum, and a fight kept hidden is
 * shown. An ally joins as they stand. The GM's client does it once, when the first round starts; a foe
 * that joins later brings its own number then.
 *
 * A token's number is set in its own settings. Until its fight begins the
 * players' tracker, which in this system lists hidden combatants too, is kept
 * from showing it.
 */
import { placesOn } from "../adventure/who.mjs";
import { heroesHere, isUnseen } from "../party.mjs";
import { CIRCLES, TRACKS } from "../sheet/layout.mjs";
import { ask } from "../sheet/ask.mjs";
import { boardHead } from "../sheet/board-parts.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { countFor, MANY, WAITS } from "./muster-math.mjs";
import { together } from "./turn-groups.mjs";
import { isMook } from "./options.mjs";
import { isFoe } from "./sides.mjs";
import { paletteColor, paletteIcon } from "./table-store.mjs";
import { change, tell } from "./undo.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";

const t = words("Muster");
/** The flag on a hero's token that a fight put in the scene: which fight, so that a reset takes it out again. */
export const JOINED = "joined";
const isHero = (/** @type {any} */ c) => c.actor?.type === "pc";

/** Whether a fight is still there: the GM may delete one the moment it starts. */
export const isOn = (/** @type {any} */ combat) => Boolean(game.combats?.has(combat.id));

/**
 * Writes to a fight, unless it has been deleted.
 * @template T
 * @param {any} combat
 * @param {() => Promise<T>} write
 */
const onFight = async (combat, write) => (isOn(combat) ? write() : undefined);

/**
 * The heroes in the scene join a fight that has none, each with a token, for the others to aim at.
 * @param {any} combat
 * @param {any} scene
 */
async function join(combat, scene) {
  if (!isOn(combat) || combat.combatants.some(isHero)) return;
  const party = heroesHere(scene);
  const standing = (/** @type {any} */ a) => scene?.tokens.find((/** @type {any} */ x) => x.actorId === a.id);
  const missing = scene ? party.filter((a) => !standing(a)) : [];
  if (missing.length) {
    const at = placesOn(scene, missing.length);
    await scene.createEmbeddedDocuments("Token", await Promise.all(missing.map(async (a, i) => (await a.getTokenDocument({ ...at[i], hidden: isUnseen(scene, a.id), flags: { [MODULE_ID]: { [JOINED]: String(combat.id) } } })).toObject())));
  }
  await onFight(combat, () => combat.createEmbeddedDocuments("Combatant", party.map((a) => ({ actorId: a.id, ...(standing(a) ? { tokenId: standing(a).id, sceneId: scene.id } : {}) }))));
}

/** @typedef {{name: string, track: string, key: string, each: number, who: any[]}} PerHero a track a book gives a foe per Hero; who: the combatants of that foe, whose sheet it is on */

/**
 * The tracks of a fight's foes that go by the number of heroes, a row for each foe.
 * @param {any[]} foes combatants
 * @returns {PerHero[]}
 */
function perHeroOf(foes) {
  /** @type {Map<string, PerHero>} */
  const rows = new Map();
  for (const c of foes) {
    for (const { key, name: track } of TRACKS) {
      const r = c.actor?.getFlag(MODULE_ID, "foe")?.perHero?.[key] ? c.actor.system.resources?.[key] : null;
      if (!r) continue;
      const at = `${c.actorId}.${key}`;
      const row = rows.get(at) ?? { name: String((game.actors?.get(c.actorId) ?? c).name), track, key, each: int(r.max), who: [] };
      row.who.push(c);
      rows.set(at, row);
    }
  }
  return [...rows.values()];
}

/**
 * Gives one foe its number for this fight. What it has lost by then stays
 * lost, and its sheet keeps the number per Hero: a token that shares the
 * sheet stands for itself from here on.
 * @param {any} c combatant
 * @param {PerHero} row
 * @param {number} n
 */
async function wholeFor(c, { key }, n) {
  const changes = c.token?.actorLink ? await change(c.token, { actorLink: false }) : [];
  const { actor } = c;
  const r = actor?.system.resources?.[key];
  if (!r || !actor.getFlag(MODULE_ID, "foe")?.perHero?.[key]) return changes;
  const lost = int(r.max) - int(r.value);
  return [...changes, ...(await change(actor, { [`system.resources.${key}`]: { min: Number(r.min ?? CIRCLES.foeMin), value: n - lost, max: n }, [`flags.${MODULE_ID}.foe.perHero.${key}`]: false }))];
}

/**
 * Offers the sum of what is written per Hero, for the GM to change, use or leave (core p. 157).
 * @param {any} combat
 * @param {any[]} foes combatants
 */
async function askPerHero(combat, foes) {
  const rows = perHeroOf(foes);
  if (!rows.length) return;
  const heroCount = Math.max(1, combat.combatants.filter(isHero).length);
  const line = (/** @type {PerHero} */ x, /** @type {number} */ i) => `<tr><th scope="row">${esc(x.name)}</th><td>${esc(x.track)}</td><td>${esc(t("OnSheet", { n: x.each }))}</td><td><input type="number" name="n${i}" min="0" step="1" value="${x.each * heroCount}" aria-label="${esc(`${x.name}, ${x.track}`)}"></td></tr>`;
  const got = await ask(t("Ask"), `${boardHead({ name: t("Ask"), who: t("Heroes", { n: heroCount }), color: paletteColor("foe"), icon: paletteIcon("foe") })}<table class="sots-per-hero"><thead><tr><th>${esc(t("Foe"))}</th><th></th><th>${esc(t("Sheet"))}</th><th>${esc(t("Fight"))}</th></tr></thead><tbody>${rows.map(line).join("")}</tbody></table>`, t("Use"), { leave: t("Leave") });
  if (!got || got.leave || !isOn(combat)) return;
  const changes = [];
  const lines = [];
  for (const [i, row] of rows.entries()) {
    const n = Math.max(0, int(got[`n${i}`]));
    for (const c of row.who) if (combat.combatants.has(c.id)) changes.push(...(await wholeFor(c, row, n)));
    lines.push(t("Track", { ...row, n }));
  }
  await tell(null, `<ul>${lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>`, { changes, gm: combat.name || t("Unnamed") });
}

/**
 * One token made the many it stands for, each with numbers of its own, and its number spent.
 * @param {any} token
 * @param {number} n
 * @returns {Promise<{more: any[], changes: import("./undo.mjs").Change[]}>} more: the tokens made beside it
 */
export async function spread(token, n) {
  const { name, parent: scene } = token;
  // the number is spent: a token that says it again would bring them twice
  const copy = foundry.utils.mergeObject(token.toObject(), { [`flags.${MODULE_ID}.${MANY}`]: { n: 0, perHero: false }, actorLink: false });
  delete copy._id;
  foundry.utils.setProperty(copy, `flags.${MODULE_ID}.from`, token.getFlag(MODULE_ID, "from") ?? token.id);
  const at = placesOn(scene, n - 1, Math.floor(token.y / (Number(scene.grid?.size) || 100)));
  const changes = await change(token, { ...(n > 1 ? { name: `${name} 1`, actorLink: false } : {}), [`flags.${MODULE_ID}.${MANY}`]: { n: 0, perHero: false } });
  const more = n > 1 ? await scene.createEmbeddedDocuments("Token", at.map((p, i) => ({ ...copy, ...p, name: `${name} ${i + 2}` }))) : [];
  return { more, changes };
}

/**
 * The foes of a fight in the number their tokens say. What their sheets give per Hero is offered beside it, and the fight goes on meanwhile.
 * @param {any} combat
 * @param {any[]} foes combatants
 */
async function bring(combat, foes) {
  const heroCount = Math.max(1, combat.combatants.filter(isHero).length);
  const changes = [];
  const lines = [];
  /** @type {string[]} */
  const made = [];
  const all = [...foes];
  for (const c of foes) {
    if (!isOn(combat)) break;
    const token = c.token;
    const many = token?.getFlag(MODULE_ID, MANY);
    if (!many?.n) continue;
    const n = countFor(many, heroCount);
    const { name } = token;
    const { more, changes: spreads } = await spread(token, n);
    changes.push(...spreads);
    // each notes whom it came with, which two groups of one foe would not tell
    const joined = more.length ? await onFight(combat, () => combat.createEmbeddedDocuments("Combatant", more.map((/** @type {any} */ x) => ({ actorId: x.actorId, tokenId: x.id, sceneId: x.parent.id, hidden: x.hidden, flags: { [MODULE_ID]: { from: c.id } } })))) : [];
    all.push(...(joined ?? []));
    // Mooks who come together act together; the GM parts them from a foe's card
    if (joined?.length && isMook(c.actor)) made.push(...((await onFight(combat, () => together(combat, [c, ...joined], name))) ?? []));
    made.push(...[...(joined ?? []), ...more].map((x) => String(x.uuid)));
    lines.push(t(many.perHero ? "PerHero" : "Many", { name, n, each: many.n }));
  }
  if (isOn(combat)) void askPerHero(combat, all);
  if (lines.length) await tell(null, `<ul>${lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>`, { changes, made, gm: combat.name || t("Unnamed") });
}

/**
 * One token made the many it stands for before any fight, as for a chase; a fight saved with it holds the others too.
 * @param {any} token
 * @param {number} n
 * @returns {Promise<any[]>} the tokens, itself the first
 */
export async function spreadOut(token, n) {
  const { name } = token;
  const { more, changes } = await spread(token, n);
  const made = [];
  for (const combat of /** @type {any[]} */ (game.combats?.contents ?? []).filter((x) => !x.getFlag(MODULE_ID, "begun"))) {
    const c = combat.combatants.find((/** @type {any} */ x) => x.tokenId === token.id);
    if (c) made.push(...await combat.createEmbeddedDocuments("Combatant", more.map((x) => ({ actorId: x.actorId, tokenId: x.id, sceneId: x.parent.id, hidden: c.hidden, flags: { [MODULE_ID]: { from: c.id } } }))));
  }
  await tell(null, `<p>${esc(t("Many", { name, n }))}</p>`, { changes, made: [...made, ...more].map((x) => String(x.uuid)), gm: name });
  return [token, ...more];
}

/** Shows a fight none of whose foes the players can see yet; one with some in sight keeps the others hidden, as does a token set to wait. */
async function show(/** @type {any} */ combat) {
  const foes = combat.combatants.filter(isFoe);
  if (!isOn(combat) || !foes.length || foes.some((/** @type {any} */ c) => !c.hidden)) return;
  const others = combat.combatants.filter((/** @type {any} */ c) => !isHero(c) && !c.token?.getFlag(MODULE_ID, WAITS));
  for (const scene of new Set(others.map((/** @type {any} */ c) => c.token?.parent).filter(Boolean))) {
    await scene.updateEmbeddedDocuments("Token", others.filter((/** @type {any} */ c) => c.token?.parent === scene).map((/** @type {any} */ c) => ({ _id: c.tokenId, hidden: false })));
  }
  await onFight(combat, () => combat.updateEmbeddedDocuments("Combatant", others.map((/** @type {any} */ c) => ({ _id: c.id, hidden: false }))));
}

/** @type {Map<string, Promise<void>>} the fights this client has brought together, by id */
const mustered = new Map();

/**
 * Brings a fight together as its first round starts, once.
 * @param {any} combat
 * @returns {Promise<void>}
 */
export function muster(combat) {
  const id = String(combat.id);
  if (!mustered.has(id)) {
    mustered.set(id, combat.getFlag(MODULE_ID, "begun") ? Promise.resolve() : (async () => {
      if (!combat.active) await onFight(combat, () => combat.activate({ render: false }));
      await join(combat, combat.scene ?? /** @type {any} */ (globalThis).canvas?.scene);
      await bring(combat, combat.combatants.filter(isFoe));
      await show(combat);
      await onFight(combat, () => combat.setFlag(MODULE_ID, "begun", true));
    })());
  }
  return /** @type {Promise<void>} */ (mustered.get(id));
}

/** A foe added to a fight already on brings the rest of its number with it. */
function onJoin(/** @type {any} */ c) {
  const combat = c.parent;
  if (!game.users?.activeGM?.isSelf || !combat?.started || !combat.getFlag(MODULE_ID, "begun") || !isFoe(c)) return;
  if (c.token?.getFlag(MODULE_ID, MANY)?.n) void bring(combat, [c]);
}

/** A token's settings take how many it stands for. */
function manyField(/** @type {any} */ app, /** @type {HTMLElement} */ element) {
  const token = app.document;
  if (!game.user?.isGM || token?.documentName !== "Token" || !isFoe(token) || element.querySelector(".sots-many")) return;
  const many = token.getFlag(MODULE_ID, MANY) ?? {};
  const at = `flags.${MODULE_ID}.${MANY}`;
  const field = document.createElement("div");
  field.className = "form-group sots-many";
  field.innerHTML = `<label for="${app.id}-many">${esc(t("Field"))}</label><div class="form-fields"><input id="${app.id}-many" type="number" name="${at}.n" min="0" max="40" step="1" value="${Number(many.n) || ""}" placeholder="1" data-dtype="Number"><label class="checkbox"><input type="checkbox" name="${at}.perHero" ${many.perHero ? "checked" : ""}> ${esc(t("Each"))}</label></div><p class="hint">${esc(t("Hint"))}</p><div class="form-fields"><label class="checkbox"><input type="checkbox" name="flags.${MODULE_ID}.${WAITS}" ${token.getFlag(MODULE_ID, WAITS) ? "checked" : ""}> ${esc(t("Waits"))}</label></div>`;
  const name = element.querySelector('[name="name"]')?.closest(".form-group");
  if (name) name.after(field);
  else element.querySelector('.tab[data-tab="identity"]')?.append(field);
}

/**
 * The fight's name over the tracker, and the button of Foundry's own menu that
 * names a fight and links it to its scene: this system's tracker leaves both
 * out, and one scene may have several fights saved.
 */
function fightHead(/** @type {any} */ app, /** @type {HTMLElement} */ element) {
  if (!game.user?.isGM) return;
  element.querySelector(".sots-extras-fight-head")?.remove();
  if (!app.viewed) return;
  const head = document.createElement("div");
  head.className = "sots-extras-fight-head";
  head.innerHTML = `<span>${esc(app.viewed.name || t("Unnamed"))}</span><button type="button" class="encounter-context-menu inline-control icon fa-solid fa-ellipsis-vertical" aria-label="${esc(t("Menu"))}" data-tooltip></button>`;
  element.prepend(head);
}

/** Whether this seat's tracker must not show the fight it is on: it has not begun, and nobody in it is in sight. */
function veil() {
  const combat = /** @type {any} */ (game.combat);
  const waits = !game.user?.isGM && combat && !combat.started && combat.combatants.every((/** @type {any} */ c) => !c.visible);
  document.body.classList.toggle("sots-extras-fight-waits", Boolean(waits));
}

export function registerMuster() {
  Hooks.on("updateCombat", (/** @type {any} */ combat, /** @type {any} */ changes) => {
    if (changes.round === 1 && game.users?.activeGM?.isSelf) void muster(combat);
  });
  // a reset sets a fight up again under the id it had, to be brought together anew
  Hooks.on("deleteCombat", (/** @type {any} */ combat) => {
    mustered.delete(String(combat.id));
  });
  Hooks.on("createCombatant", onJoin);
  Hooks.on("renderTokenConfig", manyField);
  Hooks.on("renderCombatTracker", fightHead);
  for (const hook of ["renderCombatTracker", "canvasReady", "createCombat", "updateCombat", "deleteCombat", "createCombatant", "updateCombatant", "deleteCombatant"]) Hooks.on(/** @type {any} */ (hook), veil);
  Hooks.once("ready", () => document.body.classList.toggle("sots-extras-player", !game.user?.isGM));
}
