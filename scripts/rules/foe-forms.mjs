/**
 * A foe with more than one form, such as a person and a beast: one Actor, and
 * a switch on its card. The form it is in is the sheet as it stands; each
 * other keeps its numbers, pools, attacks and specials on the foe
 * (`flags.sots-extras.foe.forms`) until the switch is turned to it, and is
 * edited by turning to it. A special may turn it as well (does-math.mjs).
 */
import { isAbilityItem } from "../sheet/ability-item.mjs";
import { TRACKS } from "../sheet/layout.mjs";
import { read } from "../sheet/lists.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { inTurn, removal } from "../sheet/writes.mjs";
import { ALT_STATS } from "./foe-alt.mjs";
import { carried, died, paidOn } from "./form-math.mjs";
import { change } from "./undo.mjs";
import { words } from "../text.mjs";

/** @typedef {{stats: Record<string, number>, tracks: Record<string, import("./form-math.mjs").Track>, pools: any[], alt: Record<string, any>, perHero: Record<string, boolean|undefined>, none: Record<string, boolean|undefined>, items: any[], dead?: boolean}} Kept what a form keeps while the foe is in another; dead: it died in it, so it is as it was if the foe turns back */
/** @typedef {{id: string, name: string, kept?: Kept, spent?: boolean}} Form kept: none for the form it is in; spent: it came into that form out of Health for what the other had lost, which is no death */

const t = words("Forms");
const FOE = `flags.${MODULE_ID}.foe`;
const STATS = [...ALT_STATS, "alertness", "stealth"];

/** @returns {Form[]} a foe's forms, in their order; none for a foe with one shape */
export const formsOf = (/** @type {any} */ actor) => actor.getFlag(MODULE_ID, "foe")?.forms ?? [];

/** The switch as the card draws it. */
export const formsView = (/** @type {any} */ actor) => formsOf(actor).map((f) => ({ id: f.id, name: f.name || t("Unnamed"), typed: f.name, on: !f.kept }));

/** The items a form has of its own. */
const ownItems = (/** @type {any} */ actor) => /** @type {any[]} */ (actor.items.contents).filter((i) => isAbilityItem(i));

/**
 * What the foe is now, as a form keeps it.
 * @param {any} actor
 * @returns {Kept}
 */
function keptOf(actor) {
  const source = actor.toObject();
  const foe = source.flags?.[MODULE_ID]?.foe ?? {};
  return {
    stats: Object.fromEntries(STATS.map((k) => [k, Number(source.system.stats?.[k]) || 0])),
    tracks: Object.fromEntries(TRACKS.flatMap(({ key }) => (source.system.resources?.[key] ? [[key, source.system.resources[key]]] : []))),
    pools: read("pools", foe.pools),
    alt: foe.alt ?? {},
    perHero: foe.perHero ?? {},
    none: foe.none ?? {},
    items: ownItems(actor).map((i) => i.toObject()),
  };
}

/**
 * Turns a foe to another of its forms.
 * @param {any} actor
 * @param {string} [id] the form; without one, the next
 * @returns {Promise<{name: string, did: Required<Pick<import("./undo.mjs").Did, "changes"|"made"|"ended">>}|null>} its new form's name, and what turning did; null where it turns to none
 */
export const turnTo = (actor, id = "") => inTurn(actor, async () => {
  const forms = formsOf(actor);
  const at = forms.findIndex((f) => !f.kept);
  const next = id ? forms.find((f) => f.id === id) : forms[(at + 1) % forms.length];
  if (!next?.kept) return null;
  const will = next.kept;
  const was = keptOf(actor);
  const dead = died(was.tracks) && !forms[at].spent;
  // one that rises from its death in another form is as that form has it, and one put back is as dead as it was
  const own = dead || will.dead;
  const tracks = Object.fromEntries(Object.entries(will.tracks).map(([k, r]) => [k, own ? r : carried(was.tracks[k], r)]));
  const spent = !own && died(tracks);
  const changes = await change(actor, {
    ...Object.fromEntries(STATS.map((k) => [`system.stats.${k}`, will.stats[k] ?? 0])),
    ...Object.fromEntries(Object.entries(tracks).map(([k, r]) => [`system.resources.${k}`, r])),
    ...Object.fromEntries(ALT_STATS.filter((k) => will.alt[k] ?? was.alt[k]).map((k) => [`${FOE}.alt.${k}`, will.alt[k] ? { n: null, when: "", on: false, ...will.alt[k] } : removal()])),
    ...Object.fromEntries(TRACKS.flatMap(({ key }) => [[`${FOE}.perHero.${key}`, will.perHero[key] ?? false], [`${FOE}.none.${key}`, will.none[key] ?? false]])),
    [`${FOE}.pools`]: paidOn(was.pools, will.pools),
    [`${FOE}.forms`]: forms.map((f) => {
      if (f === next) return { id: f.id, name: f.name, ...(spent ? { spent } : {}) };
      return f.kept ? f : { id: f.id, name: f.name, kept: dead ? { ...was, dead } : was };
    }),
  });
  await actor.deleteEmbeddedDocuments("Item", was.items.map((i) => i._id));
  const items = await actor.createEmbeddedDocuments("Item", will.items, { keepId: true });
  return { name: next.name || t("Unnamed"), did: { changes, made: items.map((/** @type {any} */ i) => String(i.uuid)), ended: was.items.map((data) => ({ on: String(actor.uuid), type: /** @type {const} */ ("Item"), data })) } };
});

/**
 * Another form, which starts as the foe is now; the first one names the form it is in as well.
 * @param {any} actor
 */
export const addForm = (actor) => inTurn(actor, () => {
  const forms = formsOf(actor);
  const kept = keptOf(actor);
  const fresh = { id: foundry.utils.randomID(), name: "", kept: { ...kept, items: kept.items.map((i) => ({ ...i, _id: foundry.utils.randomID() })) } };
  return actor.update({ [`${FOE}.forms`]: [...(forms.length ? forms : [{ id: foundry.utils.randomID(), name: "" }]), fresh] });
});

/** Names a form. */
export const nameForm = (/** @type {any} */ actor, /** @type {string} */ id, /** @type {string} */ name) => inTurn(actor, () => actor.update({ [`${FOE}.forms`]: formsOf(actor).map((f) => (f.id === id ? { ...f, name: name.trim() } : f)) }));

/**
 * Takes a form away; the one it is in only once it has turned to another.
 * @param {any} actor
 * @param {string} id
 */
export async function dropForm(actor, id) {
  if (formsOf(actor).some((f) => f.id === id && !f.kept)) await turnTo(actor);
  const left = formsOf(actor).filter((f) => f.id !== id);
  await inTurn(actor, () => actor.update({ [`${FOE}.forms`]: left.length > 1 ? left : removal() }));
}
