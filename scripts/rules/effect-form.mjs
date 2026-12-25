/**
 * A temporary effect of the user's own: the fields that say what it is
 * called, what it changes and by how much, and how long it lasts. The sheets'
 * + opens them in a window; any other form may take them in.
 */
import { ABILITIES, ability, abilityKey } from "../sheet/abilities.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { partyHeroes } from "../party.mjs";
import { effectColumns, putOn, readyMades, readyOf } from "./effects.mjs";
import { counts, onAbility, onFoe, onPerson, settled, spiritSide, takesFoe } from "./effect-math.mjs";
import { foesHere } from "./frailty.mjs";
import { heroes } from "../dashboard/table-heroes.mjs";
import { CUSTOM } from "../pick-math.mjs";
import { boardHead } from "../sheet/board-parts.mjs";
import { esc } from "../text.mjs";
import { int } from "../numbers.mjs";

const t = (/** @type {string} */ key) => game.i18n?.localize(`SOTS-EXTRAS.${key}`) ?? key;

/** One line of the form. */
const row = (/** @type {string} */ label, /** @type {string} */ fields, on = true) => `<div class="form-group" ${on ? "" : "hidden"}><label>${esc(t(label))}</label><div class="form-fields">${fields}</div></div>`;

/** An actor's General abilities, by key and name; for one that lists none, as a foe, every one the book has. */
function generalOf(/** @type {any} */ actor) {
  const own = [...actor.items].filter((i) => i.type === "generalAbility" && abilityKey(i, MODULE_ID)).map((i) => ({ key: abilityKey(i, MODULE_ID), name: String(i.name) }));
  return own.length ? own : ABILITIES.filter((a) => a.kind === "general").map(({ key, name }) => ({ key, name }));
}

/** Which General ability of an actor an effect is for. */
const ofField = (/** @type {any} */ actor, on = false) => row("Effects.Form.Of", `<select name="of">${generalOf(actor).sort((a, b) => a.name.localeCompare(b.name)).map((i) => `<option value="${esc(i.key)}">${esc(i.name)}</option>`).join("")}</select>`, on);

/** Which foe an effect is against. */
const foeField = (on = false) => row("Effects.Form.Foe", `<select name="foe">${foesHere().map((f) => `<option value="${esc(f.id)}">${esc(f.name)}</option>`).join("")}</select>`, on);

/** The people an effect may be about: the other heroes, and the foes here. */
const peopleFor = (/** @type {any} */ actor) => [...heroes().map(({ id, name }) => ({ id, name })), ...foesHere()].filter((p) => p.id !== actor.id);

/** Which person an effect is about. */
const personField = (/** @type {any} */ actor, on = false) => row("Effects.Form.Person", `<select name="person">${peopleFor(actor).map((p) => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join("")}</select>`, on);

/**
 * An effect for a single ability or against a single foe, named after it; two for different ones may be on at once.
 * @param {import("./effects.mjs").Ready} ready
 * @param {any} actor whose abilities were offered
 * @param {Record<string, any>} got the form's values: `of` the ability's key, `foe` the foe's id
 * @returns {import("./effects.mjs").Ready|null} null where it is against a foe and there is none
 */
export function forOne(ready, actor, got) {
  if (onFoe(ready.stat)) {
    const foe = foesHere().find((f) => f.id === got.foe);
    return foe ? { ...ready, id: `${ready.id}-${foe.id}`, of: foe.id, name: `${ready.name}: ${foe.name}` } : null;
  }
  if (onPerson(ready.stat)) {
    const person = peopleFor(actor).find((p) => p.id === got.person);
    return person ? { ...ready, id: `${ready.id}-${person.id}`, of: person.id, name: `${ready.name}: ${person.name}` } : null;
  }
  if (!onAbility(ready.stat)) return ready;
  const key = String(got.of);
  const name = [...actor.items].find((i) => abilityKey(i, MODULE_ID) === key)?.name ?? ability(key)?.name ?? key;
  return { ...ready, id: `${ready.id}-${key}`, of: key, name: `${ready.name}: ${name}` };
}

/**
 * A bond, named after the hero it is with.
 * @param {import("./effects.mjs").Ready} ready
 * @param {any} hero
 * @returns {import("./effects.mjs").Ready}
 */
export const bondedTo = (ready, hero) => ({ ...ready, name: game.i18n?.format("SOTS-EXTRAS.Bond.To", { name: hero.name }) ?? ready.name });

/**
 * The fields, as HTML. A bond asks for its hero, and a purchase of the spirit world puts on an effect with a row of its own, so neither is on offer here.
 * @param {any} actor whose abilities one of them may be for
 */
export function customFields(actor) {
  const { stat, how, lasts } = effectColumns();
  const select = (/** @type {string} */ name, /** @type {string[]} */ ids, /** @type {string} */ now) => `<select name="${name}">${ids.map((id) => `<option value="${id}" ${id === now ? "selected" : ""} ${id === "bond" || spiritSide(id) || (id === "boost" && actor.type !== "npc") ? "hidden" : ""}>${esc(t(`Rules.Choice.${id}`))}</option>`).join("")}</select>`;
  return row("Effects.Form.Name", `<input type="text" name="label" value="" placeholder="${esc(t("Pick.Custom"))}">`)
    + row("Effects.Form.Changes", select("stat", stat, "grit"))
    + ofField(actor)
    + foeField()
    + personField(actor)
    + row("Effects.Form.By", `${select("how", how, "least")}<input type="number" step="1" name="n" required aria-label="${esc(t("Effects.Form.Number"))}">`)
    + row("Effects.Form.Lasts", select("lasts", lasts, "scene"));
}

/**
 * The effect the fields say.
 * @param {Record<string, any>} got the form's values
 * @returns {import("./effects.mjs").Ready}
 */
export const readCustom = (got) => settled({
  id: foundry.utils.randomID(),
  name: String(got.label ?? "").trim() || t("Pick.Custom"),
  icon: "",
  stat: String(got.stat),
  how: String(got.how),
  n: counts(String(got.stat)) ? int(got.n) : null,
  lasts: String(got.lasts),
});

/** The banner of a window that asks about an effect. */
const head = (/** @type {string} */ name, /** @type {any} */ actor) => boardHead({ name, who: actor.name, icon: "icons/svg/clockwork.svg" });

/** What a sheet's + offers: the ready-made effects, a bond or a boost on a Non-Player Character alone, and Custom last. */
export const effectChoices = (/** @type {any} */ actor) => [...readyMades().filter((r) => !spiritSide(r.stat) && (!["bond", "boost"].includes(r.stat) || actor.type === "npc")).map((r) => ({ value: r.id, label: r.name })), { value: CUSTOM, label: t("Pick.Custom") }];

/**
 * Puts the effect picked from a sheet's + on its actor; Custom asks what it is first.
 * @param {any} actor
 * @param {string} pick
 */
export async function addEffect(actor, pick) {
  let ready = pick === CUSTOM ? null : readyOf(pick);
  if (pick === CUSTOM) {
    const got = await foundry.applications.api.DialogV2.input(/** @type {any} */ ({ classes: ["sots-extras", "sots-roll-dialog", "sots-board"], window: { title: t("InEffect.Add") }, content: head(t("InEffect.Add"), actor) + customFields(actor), ok: { label: t("Effects.Form.Put") } }));
    if (got) ready = forOne(readCustom(/** @type {any} */ (got)), actor, /** @type {any} */ (got));
  } else if (ready && (onAbility(ready.stat) || onFoe(ready.stat) || onPerson(ready.stat))) {
    let field = foeField(true);
    if (onAbility(ready.stat)) field = ofField(actor, true);
    else if (onPerson(ready.stat)) field = personField(actor, true);
    const got = /** @type {any} */ (await foundry.applications.api.DialogV2.input(/** @type {any} */ ({ classes: ["sots-extras", "sots-roll-dialog", "sots-board"], window: { title: ready.name }, content: head(ready.name, actor) + field, ok: { label: t("Effects.Form.Put") } })));
    ready = got ? forOne(ready, actor, got) : null;
  } else if (ready?.stat === "bond") {
    const here = partyHeroes();
    if (!here.length) {
      void ui.notifications?.info(t("Grants.NoParty"));
      return;
    }
    const got = /** @type {any} */ (await foundry.applications.api.DialogV2.input(/** @type {any} */ ({ classes: ["sots-extras", "sots-roll-dialog", "sots-board"], window: { title: ready.name }, content: head(ready.name, actor) + row("Bond.Hero", `<select name="hero">${here.map((/** @type {any} */ h) => `<option value="${esc(h.uuid)}">${esc(h.name)}</option>`).join("")}</select>`), ok: { label: t("Effects.Form.Put") } })));
    const hero = here.find((/** @type {any} */ h) => h.uuid === got?.hero);
    if (hero) await putOn(actor, bondedTo(ready, hero), { from: String(hero.uuid) });
    return;
  }
  if (ready) await putOn(actor, ready);
}

/**
 * Shows the fields what the effect changes has: its number, the ability it is for, or the foe it is against.
 * @param {HTMLFormElement} form
 */
export function followStat(form) {
  const field = (/** @type {string} */ name) => /** @type {HTMLInputElement|null} */ (form.elements.namedItem(name));
  const stat = field("stat")?.value ?? "";
  field("of")?.closest(".form-group")?.toggleAttribute("hidden", !onAbility(stat));
  field("foe")?.closest(".form-group")?.toggleAttribute("hidden", !onFoe(stat) && !(takesFoe(stat) && form.querySelector(".sots-buys")));
  field("person")?.closest(".form-group")?.toggleAttribute("hidden", !onPerson(stat));
  const n = field("n");
  n?.closest(".form-group")?.toggleAttribute("hidden", !counts(stat));
  // only where it shows: a hidden one left empty would keep the window from closing
  if (n) n.required = counts(stat) && (!form.querySelector(".sots-buys") || Boolean(form.querySelector(`[name=boost][value="${CUSTOM}"]:checked`)));
}
