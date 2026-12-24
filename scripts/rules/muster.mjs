/**
 * What Foundry's own Begin brings to a fight saved before play, by an import
 * or by hand: the heroes join, as many of each foe come as its token says, a
 * track given per Hero is made whole for them, and a fight kept hidden is
 * shown. An ally joins as they stand. The GM's client does it once, when the first round starts; a foe
 * that joins later brings its own number then.
 *
 * A token's number is set in its own settings. Until its fight begins the
 * players' tracker, which in this system lists hidden combatants too, is kept
 * from showing it.
 */
import { heroes } from "../dashboard/dashboard.mjs";
import { CIRCLES, TRACKS } from "../sheet/layout.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { countFor, freeSquares } from "./muster-math.mjs";
import { together } from "./initiative.mjs";
import { isMook } from "./options.mjs";
import { isFoe } from "./sides.mjs";
import { change, tell } from "./undo.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";

export const MANY = "many";
const t = words("Muster");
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

/** Squares in a row of tokens placed for a fight, and the first one's column. */
const ROW = { x: 2, wide: 10 };

/**
 * Free places on a scene for so many more tokens.
 * @param {any} scene
 * @param {number} n
 * @param {number} [from] the row to look from; by default the second one under every token there
 * @returns {{x: number, y: number}[]} in pixels
 */
export function placesOn(scene, n, from) {
  const size = Number(scene.grid?.size) || 100;
  const taken = scene.tokens.map((/** @type {any} */ x) => ({ x: Math.floor(x.x / size), y: Math.floor(x.y / size) }));
  const y = from ?? (taken.length ? Math.max(...taken.map((/** @type {any} */ c) => c.y)) + 2 : 2);
  return freeSquares(taken, n, { ...ROW, y }).map((c) => ({ x: c.x * size, y: c.y * size }));
}

/**
 * The heroes at the table join a fight that has none, each with a token, for the others to aim at.
 * @param {any} combat
 * @param {any} scene
 */
async function join(combat, scene) {
  if (!isOn(combat) || combat.combatants.some(isHero)) return;
  const party = heroes().map((h) => /** @type {any} */ (game.actors?.get(h.id))).filter(Boolean);
  const standing = (/** @type {any} */ a) => scene?.tokens.find((/** @type {any} */ x) => x.actorId === a.id);
  const missing = scene ? party.filter((a) => !standing(a)) : [];
  if (missing.length) {
    const at = placesOn(scene, missing.length);
    await scene.createEmbeddedDocuments("Token", await Promise.all(missing.map(async (a, i) => (await a.getTokenDocument(at[i])).toObject())));
  }
  await onFight(combat, () => combat.createEmbeddedDocuments("Combatant", party.map((a) => ({ actorId: a.id, ...(standing(a) ? { tokenId: standing(a).id, sceneId: scene.id } : {}) }))));
}

/**
 * The tracks a book gives a foe per Hero, made whole for so many.
 * @param {any} actor
 * @param {number} n
 * @returns {Promise<{changes: import("./undo.mjs").Change[], lines: string[]}>}
 */
export async function scale(actor, n) {
  /** @type {Record<string, unknown>} */
  const update = {};
  const lines = [];
  for (const { key, name } of TRACKS) {
    const r = actor?.system.resources?.[key];
    if (!r || !actor.getFlag(MODULE_ID, "foe")?.perHero?.[key]) continue;
    const each = int(r.max);
    const max = each * n;
    Object.assign(update, { [`system.resources.${key}`]: { min: Number(r.min ?? CIRCLES.foeMin), value: max, max }, [`flags.${MODULE_ID}.foe.perHero.${key}`]: false });
    lines.push(t("Track", { name: actor.name, track: name, each, n: max }));
  }
  return { changes: lines.length ? await change(actor, update) : [], lines };
}

/**
 * The foes of a fight in the number their tokens say, with their tracks for the heroes there.
 * @param {any} combat
 * @param {any[]} foes combatants
 */
async function bring(combat, foes) {
  const heroCount = Math.max(1, combat.combatants.filter(isHero).length);
  const changes = [];
  const lines = [];
  /** @type {string[]} */
  const made = [];
  for (const c of foes) {
    if (!isOn(combat)) break;
    const scaled = await scale(c.actor, heroCount);
    changes.push(...scaled.changes);
    lines.push(...scaled.lines);
    const token = c.token;
    const many = token?.getFlag(MODULE_ID, MANY);
    if (!many?.n) continue;
    const n = countFor(many, heroCount);
    const { name } = token;
    const scene = token.parent;
    // the number is spent: a token that says it again would bring them twice
    const copy = foundry.utils.mergeObject(token.toObject(), { [`flags.${MODULE_ID}.${MANY}`]: { n: 0, perHero: false }, actorLink: false });
    delete copy._id;
    const size = Number(scene.grid?.size) || 100;
    const at = placesOn(scene, n - 1, Math.floor(token.y / size));
    if (n > 1) changes.push(...(await change(token, { name: `${name} 1`, actorLink: false })));
    changes.push(...(await change(token, { [`flags.${MODULE_ID}.${MANY}`]: { n: 0, perHero: false } })));
    // each notes whom it came with, which two groups of one foe would not tell
    const more = n > 1 ? await scene.createEmbeddedDocuments("Token", at.map((p, i) => ({ ...copy, ...p, name: `${name} ${i + 2}` }))) : [];
    const joined = more.length ? await onFight(combat, () => combat.createEmbeddedDocuments("Combatant", more.map((/** @type {any} */ x) => ({ actorId: x.actorId, tokenId: x.id, sceneId: scene.id, hidden: x.hidden, flags: { [MODULE_ID]: { from: c.id } } })))) : [];
    // Mooks who come together act together; the GM parts them from a foe's card
    if (joined?.length && isMook(c.actor)) made.push(...((await onFight(combat, () => together(combat, [c, ...joined], name))) ?? []));
    made.push(...[...(joined ?? []), ...more].map((x) => String(x.uuid)));
    lines.push(t(many.perHero ? "PerHero" : "Many", { name, n, each: many.n }));
  }
  if (!lines.length) return;
  await tell(null, `<ul>${lines.map((l) => `<li>${esc(l)}</li>`).join("")}</ul>`, { changes, made, gm: combat.name || t("Unnamed") });
}

/** Shows a fight none of whose foes the players can see yet; one with some in sight keeps the others hidden. */
async function show(/** @type {any} */ combat) {
  const foes = combat.combatants.filter(isFoe);
  if (!isOn(combat) || !foes.length || foes.some((/** @type {any} */ c) => !c.hidden)) return;
  const others = combat.combatants.filter((/** @type {any} */ c) => !isHero(c));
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
  field.innerHTML = `<label for="${app.id}-many">${esc(t("Field"))}</label><div class="form-fields"><input id="${app.id}-many" type="number" name="${at}.n" min="0" max="40" step="1" value="${Number(many.n) || ""}" placeholder="1" data-dtype="Number"><label class="checkbox"><input type="checkbox" name="${at}.perHero" ${many.perHero ? "checked" : ""}> ${esc(t("Each"))}</label></div><p class="hint">${esc(t("Hint"))}</p>`;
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
  const waits = !game.user?.isGM && combat && !combat.started && !combat.combatants.some((/** @type {any} */ c) => c.visible);
  document.body.classList.toggle("sots-extras-fight-waits", Boolean(waits));
}

export function registerMuster() {
  Hooks.on("updateCombat", (/** @type {any} */ combat, /** @type {any} */ changes) => {
    if (changes.round === 1 && game.users?.activeGM?.isSelf) void muster(combat);
  });
  Hooks.on("createCombatant", onJoin);
  Hooks.on("renderTokenConfig", manyField);
  Hooks.on("renderCombatTracker", fightHead);
  for (const hook of ["renderCombatTracker", "canvasReady", "createCombat", "updateCombat", "deleteCombat", "createCombatant", "updateCombatant", "deleteCombatant"]) Hooks.on(/** @type {any} */ (hook), veil);
  Hooks.once("ready", () => document.body.classList.toggle("sots-extras-player", !game.user?.isGM));
}
