/**
 * What goes on hurting someone: a fire that keeps burning, a poison that took
 * hold. It is a temporary effect like any other, so the GM ends it by hand,
 * and it carries what a round of it costs and how many are left. As a fight's
 * round ends each posts its damage; outside a fight the GM's button on the
 * card runs the next round.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { keyOf } from "../sheet/layout.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { postCalled } from "./called-test.mjs";
import { effectsOn, putOn } from "./effects.mjs";
import { harmFormula } from "./harm-math.mjs";
import { followTest, onFollowed } from "./follow.mjs";
import { tell } from "./undo.mjs";
import { addButton, onCard } from "../chat.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";
import { seenName } from "./sides.mjs";

/** @typedef {import("./harm-math.mjs").Harm} Harm */
/** @typedef {{formula: string, left: number|null, track: "health"|"morale", bare: boolean, test?: import("./called-test.mjs").Called}} Goes test: what each round asks for in place of damage; left: rounds still to come, null until it is ended; bare: Armor and Grit do nothing against it */

const t = words("Harm");

/** The id of the effect something leaves, which is there once for each thing. */
export const harmId = (/** @type {string} */ from) => `harm-${from}`;

/**
 * Puts on what goes on hurting someone.
 * @param {any} actor
 * @param {{from: string, name: string, icon?: string, harm: Harm, track?: "health"|"morale", bare?: boolean, out?: {difficulty: number, ability: string}, wakes?: number, test?: import("./called-test.mjs").Called}} what test: the one each round asks for; from: the thing's own id; out: the test that ends it; wakes: the Difficulty of a Morale test to make once it is over
 * @returns {Promise<any>} the effect
 */
export const putHarm = (actor, { from, name, icon = "icons/svg/poison.svg", harm, track = "health", bare = false, out, wakes = 0, test }) => {
  const whichLasts = () => {
    if (harm.rounds) return "removed";
    if (harm.long) return "adventure";
    return out || wakes ? "removed" : "scene";
  };
  return putOn(actor, {
    id: harmId(from), name, icon, stat: "harm", how: "add", n: null,
    lasts: whichLasts(),
    harm: { more: harm.more, adds: harm.adds, lower: harm.lower.map(keyOf) },
  }, { goes: { formula: harm.formula, left: harm.rounds, track, bare, ...(test ? { test } : {}) }, ...(out ? { difficulty: out.difficulty, ends: out.ability } : {}), ...(wakes ? { wakes } : {}) });
};

const goesOf = (/** @type {any} */ effect) => /** @type {Goes|null} */ (effect.getFlag(MODULE_ID, "goes") ?? null);

/**
 * Posts damage that is no attack's, for the table to apply.
 * @param {{name: string, formula: string, on: any, track: "health"|"morale", bare?: boolean, flavor?: string, flags?: Record<string, unknown>}} what bare: Armor and Grit do nothing against it
 * @returns {Promise<number>} what it came to
 */
export async function postHarm({ name, formula, on, track, bare = false, flavor, flags = {} }) {
  const token = game.combat?.combatants.find((/** @type {any} */ c) => c.actor === on)?.token;
  const who = String(token?.name ?? on.name);
  const roll = await new foundry.dice.Roll(formula).evaluate();
  await roll.toMessage(/** @type {any} */ ({
    speaker: { alias: name },
    flavor: flavor ?? t("Hurts", { what: name, name: who }),
    flags: { [MODULE_ID]: { ...flags, card: { kind: "damage", ability: "", tracks: [track], net: bare, targets: [{ uuid: String(token?.uuid ?? on.uuid), name: who }] } } },
  }));
  return int(roll.total);
}

/**
 * One more round of an effect: its damage on a card, and one round fewer to come.
 * @param {any} actor
 * @param {any} effect
 */
async function round(actor, effect) {
  const goes = goesOf(effect);
  if (!goes || (goes.left === null && !goes.formula)) return;
  const left = goes.left === null ? null : goes.left - 1;
  if (goes.formula) {
    const said = { what: effect.name, name: seenName(actor) };
    await postHarm({
      name: effect.name, formula: goes.formula, on: actor, track: goes.track, bare: goes.bare,
      flavor: left === null ? t("Goes", said) : t(left ? "Left" : "Last", { ...said, n: left }),
      // what a point bought is the poison's own; a fire is another source, which that poison makes worse (core p. 90)
      flags: { harm: { on: actor.uuid, id: effect.id, own: Boolean(effect.getFlag(MODULE_ID, "ability")) } },
    });
  }
  if (goes.test) {
    const who = { uuid: String(game.combat?.combatants.find((/** @type {any} */ c) => c.actor === actor)?.token?.uuid ?? actor.uuid), name: seenName(actor) };
    await postCalled(goes.test, [who], { alias: effect.name }, { line: t(left ? "Left" : "Last", { what: effect.name, name: seenName(actor), n: Number(left) }), flags: { harm: { on: actor.uuid, id: effect.id } } });
  }
  if (left === 0) await effect.delete();
  else if (left !== null) await effect.setFlag(MODULE_ID, "goes", { ...goes, left });
}

/** Every effect on an actor that goes on, one after another. */
const rounds = (/** @type {any} */ actor) => inTurn(actor, async () => {
  for (const e of effectsOn(actor)) await round(actor, e);
});

/** The burns the GM's table has, as a pick reads them. */
export const burnsOf = (/** @type {Record<string, any>[]} */ rows) => rows.filter((r) => String(r.name ?? "").trim()).map((r) => ({ name: String(r.name), difficulty: int(r.difficulty), rounds: harmFormula(r.rounds) }));

/** The button of the test someone makes once a drug lets go of them (core p. 140). */
function wakeButton(/** @type {any} */ message, /** @type {HTMLElement} */ html) {
  const flag = message.getFlag(MODULE_ID, "wakes");
  const actor = flag ? /** @type {any} */ (foundry.utils.fromUuidSync(String(flag.on), { strict: false })) : null;
  const morale = actor?.items?.find((/** @type {any} */ i) => i.system?.linkToResource && i.system?.resourceId === "morale");
  if (!morale?.isOwner) return;
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.sotsWakes = "";
  button.dataset.board = "";
  button.textContent = t("WakeTest", { n: flag.difficulty });
  button.addEventListener("click", () => {
    void followTest(morale, Number(flag.difficulty), { kind: "wakes", actor: actor.uuid });
  });
  addButton(html, button);
}

export function registerHarm() {
  Hooks.on("deleteActiveEffect", (/** @type {any} */ effect, /** @type {any} */ options) => {
    const difficulty = Number(effect.getFlag(MODULE_ID, "wakes")) || 0;
    // one taken back or put on anew did not run its course
    if (!difficulty || options.sotsReplaced || !game.users?.activeGM?.isSelf || !effect.parent) return;
    void tell(effect.parent, `<p>${esc(t("Wakes", { name: effect.parent.name, what: effect.name }))}</p>`, { flags: { wakes: { on: String(effect.parent.uuid), difficulty } } });
  });
  onFollowed("wakes", async ({ actor }, { passed }) => {
    const who = /** @type {any} */ (foundry.utils.fromUuidSync(actor));
    if (who) await tell(who, `<p>${esc(t(passed ? "Remembers" : "Forgets", { name: who.name }))}</p>`);
  });
  onCard(wakeButton);
  Hooks.on("updateCombat", (/** @type {any} */ combat, /** @type {any} */ changed) => {
    if (!game.users?.activeGM?.isSelf || !(changed.round > 1 && changed.round > (combat.previous?.round ?? 0))) return;
    for (const actor of new Set(combat.combatants.map((/** @type {any} */ c) => c.actor).filter(Boolean))) void rounds(actor);
  });
  onCard((message, html) => {
    const flag = message.getFlag(MODULE_ID, "harm");
    const actor = flag ? /** @type {any} */ (foundry.utils.fromUuidSync(String(flag.on), { strict: false })) : null;
    const effect = actor?.effects.get(flag.id);
    // a fight's rounds run themselves
    if (!effect || !game.user?.isGM || game.combat?.started) return;
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.sotsHarmNext = "";
    button.textContent = t("Next");
    button.addEventListener("click", () => {
      button.disabled = true;
      const now = actor.effects.get(flag.id);
      if (now) void inTurn(actor, () => round(actor, now));
    });
    addButton(html, button);
  });
}

/** A line for a board: what stays on whoever is in it. */
export const staysSays = (/** @type {string} */ n) => (n ? t("For", { n: esc(n) }) : t("Until"));
