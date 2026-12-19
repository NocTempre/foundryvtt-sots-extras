/**
 * Protective wards: points of Forgotten Lore weave one over whoever the hero
 * chooses, near enough for the points spent, with a number of uses they
 * share. A use divides one hit, after Armor or Grit; the hurt one draws on it
 * from the damage's own card, once they have seen what it does. Kept on the
 * combat, so a ward ends with the fight. Offered once the wards table and the
 * divisor are set.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { abilityKey } from "../sheet/abilities.mjs";
import { gmHere, onRelay, relay } from "../relay.mjs";
import { bandBetween } from "./fight-math.mjs";
import { bandNames, combatantOf, fight } from "./field.mjs";
import { rulesValues } from "./rules.mjs";
import { getTable } from "./table-store.mjs";

const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Ward.${key}`, data) ?? key;
const esc = (/** @type {string} */ s) => foundry.utils.escapeHTML(String(s));
const int = (/** @type {unknown} */ v) => Math.trunc(Number(v) || 0);
/** The ability whose points weave a ward. */
const LORE = "forgotten-lore";
export const FLAG = "wards";

/** @typedef {{by: string, left: number, who: string[]}} Ward by: the name of who wove it; who: the combatants it covers */
/** @typedef {{points: number, uses: number, band: number, most: number}} Weave what so many points give: the farthest band, 0 for any, and the most people, 0 for everyone */

/** @returns {Weave[]} */
const weaves = () =>
  int(rulesValues().wardDivisor) > 1 ? getTable("wards").map((r, i) => ({ points: i + 1, uses: int(r.uses), band: int(r.band), most: int(r.most) })).filter((w) => w.uses > 0) : [];

/** @returns {Record<string, Ward>} */
const kept = (/** @type {any} */ combat) => combat?.getFlag(MODULE_ID, FLAG) ?? {};

/**
 * The ward a target may draw on now, or null.
 * @param {any} actor
 * @returns {(Ward & {id: string})|null}
 */
export function wardOver(actor) {
  const c = combatantOf(actor);
  return c && int(rulesValues().wardDivisor) > 1 ? (wardsOf(fight(), c)[0] ?? null) : null;
}

/**
 * The wards with uses left that cover a combatant.
 * @param {any} combat
 * @param {any} c
 * @returns {(Ward & {id: string})[]}
 */
export const wardsOf = (combat, c) =>
  Object.entries(kept(combat))
    .filter(([, w]) => int(w?.left) > 0 && w.who?.includes(c.id))
    .map(([id, w]) => ({ id, ...w }));

/** What a ward leaves of a hit that already went through Armor or Grit. */
export const warded = (/** @type {number} */ n) => Math.floor(n / Math.max(1, int(rulesValues().wardDivisor)));

/** A hero's ability that weaves wards, while it has points and the rules have wards. */
export const loreOf = (/** @type {any} */ actor) => (weaves().length ? (actor?.items?.find((/** @type {any} */ i) => i.type === "investigativeAbility" && abilityKey(i, MODULE_ID) === LORE && int(i.system.pool) > 0) ?? null) : null);

/**
 * Asks how many points a hero weaves a ward with, and over whom.
 * @param {any} c the hero's combatant
 */
export async function weaveWard(c) {
  const combat = fight();
  const lore = loreOf(c?.actor);
  if (!combat || !lore) return;
  if (!game.user?.isGM && !gmHere()) return void ui.notifications?.warn(game.i18n?.localize("SOTS-EXTRAS.Relay.NoGM") ?? "");
  const offered = weaves().filter((w) => w.points <= int(lore.system.pool));
  if (!offered.length) return;
  const names = bandNames();
  const people = combat.turns.filter((/** @type {any} */ x) => x.visible && !x.isDefeated).map((/** @type {any} */ x) => ({ id: String(x.id), name: String(x.name), at: x.id === c.id ? 0 : bandBetween(combat.getFlag(MODULE_ID, "field")?.ranges, c.id, x.id), on: x.actor?.type === "pc" }));
  const says = (/** @type {Weave} */ w) => t(w.most === 1 ? "One" : "All", { points: w.points, uses: w.uses, range: names[w.band - 1] ?? "" });
  const got = /** @type {any} */ (await foundry.applications.api.DialogV2.prompt(/** @type {any} */ ({
    window: { title: t("Title", { name: c.name }) },
    classes: ["sots-extras", "sots-roll-dialog", "sots-ward-dialog"],
    content: `<div class="form-group"><label>${esc(t("Points", { name: lore.name }))}</label><select name="points">${offered.map((w) => `<option value="${w.points}" data-band="${w.band}" data-most="${w.most}">${esc(says(w))}</option>`).join("")}</select></div>
<fieldset><legend>${esc(t("Who"))}</legend>${people.map((/** @type {any} */ p) => `<label class="checkbox"><input type="checkbox" name="who" value="${esc(p.id)}" data-at="${p.at}" data-ours="${p.on ? 1 : ""}"> ${esc(p.name)}${p.at ? ` <small>${esc(names[p.at - 1] ?? "")}</small>` : ""}</label>`).join("")}</fieldset>`,
    render: (/** @type {Event} */ _event, /** @type {any} */ dialog) => reach(dialog.element),
    ok: { label: t("Weave"), callback: (/** @type {any} */ _e, /** @type {any} */ button) => ({ points: int(button.form.elements.points.value), who: new FormData(button.form).getAll("who").map(String) }) },
    rejectClose: false,
  })));
  if (!got?.who.length || int(lore.system.pool) < got.points) return;
  await lore.system.spendAbility(got.points);
  await change({ kind: "weave", by: String(c.id), points: got.points, who: got.who });
}

/**
 * Keeps the dialog's boxes to those the points reach, and to as many as they cover.
 * @param {HTMLElement} element
 */
function reach(element) {
  const points = /** @type {HTMLSelectElement|null} */ (element.querySelector("[name=points]"));
  const boxes = /** @type {HTMLInputElement[]} */ ([...element.querySelectorAll("[name=who]")]);
  const fit = (/** @type {HTMLInputElement|null} */ last, /** @type {boolean} */ fresh) => {
    const { band, most } = points?.selectedOptions[0]?.dataset ?? {};
    for (const box of boxes) {
      box.disabled = int(band) > 0 && int(box.dataset.at) > int(band);
      if (fresh) box.checked = Boolean(box.dataset.ours);
      if (box.disabled) box.checked = false;
    }
    // too many for the points: the one just ticked stays, then the first
    const on = boxes.filter((b) => b.checked).sort((a, b) => Number(b === last) - Number(a === last));
    if (int(most)) for (const box of on.slice(int(most))) box.checked = false;
  };
  points?.addEventListener("change", () => fit(null, true));
  for (const box of boxes) box.addEventListener("change", () => fit(box, false));
  fit(null, true);
}

/**
 * Weaves a ward or sets the uses one has left, here or on the GM's client.
 * @param {{kind: "weave", by: string, points: number, who: string[]}|{kind: "left", id: string, n: number}} data
 */
export async function change(data) {
  const combat = fight();
  if (!combat) return;
  if (game.user?.isGM) return write(combat, data);
  await relay("ward", { ...data, combat: combat.id });
}

/**
 * @param {any} combat
 * @param {any} data
 */
async function write(combat, data) {
  if (data.kind === "left") {
    if (kept(combat)[data.id]) await combat.setFlag(MODULE_ID, FLAG, { [data.id]: { left: Math.max(0, int(data.n)) } });
    return;
  }
  const weave = weaves().find((w) => w.points === int(data.points));
  const by = combat.combatants.get(String(data.by));
  const ranges = combat.getFlag(MODULE_ID, "field")?.ranges;
  const who = (Array.isArray(data.who) ? data.who.map(String) : []).filter((/** @type {string} */ id) => combat.combatants.has(id) && (!weave?.band || bandBetween(ranges, by?.id, id) <= weave.band)).slice(0, weave?.most || undefined);
  if (!weave || !by || !who.length) return;
  await combat.setFlag(MODULE_ID, FLAG, { [foundry.utils.randomID()]: { by: String(by.name), left: weave.uses, who } });
  await foundry.documents.ChatMessage.create(/** @type {any} */ ({
    speaker: foundry.documents.ChatMessage.getSpeaker({ actor: by.actor }),
    content: `<div class="sots-extras sots-special-card"><p>${esc(t("Woven", { name: by.name, who: who.map((/** @type {string} */ id) => combat.combatants.get(id).name).join(", "), uses: weave.uses }))}</p></div>`,
  }));
}

/**
 * Draws on a ward once, or gives a use back; on the GM's client.
 * @param {string} id
 * @param {number} by how many uses it gains, -1 for one drawn
 */
export async function drawOn(id, by) {
  const combat = fight();
  const ward = kept(combat)[id];
  if (ward) await write(combat, { kind: "left", id, n: int(ward.left) + by });
}

export function registerWards() {
  onRelay("ward", (/** @type {any} */ data, /** @type {string} */ userId) => {
    const combat = fight();
    const user = game.users?.get(userId);
    const actor = combat?.id === data?.combat ? combat?.combatants.get(String(data?.by))?.actor : null;
    // a player weaves with their own hero; the uses left are the GM's to set
    if (!user || data?.kind !== "weave" || !actor?.testUserPermission(user, "OWNER")) return;
    return write(combat, data);
  });
}
