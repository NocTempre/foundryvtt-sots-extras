/**
 * What a maneuver leaves its target with: the board picks one of the ready-made
 * effects a maneuver may put on, and how long it lasts; the card carries it, and
 * accepting the maneuver puts it on. One that a test ends keeps the maneuver's
 * own Difficulty, and the target's card asks for that test.
 */
import { boughtFor, effectColumns, effectsOn, putOn } from "../rules/effects.mjs";
import { followTest, onFollowed } from "../rules/follow.mjs";
import { getTable } from "../rules/table-store.mjs";
import { limitLine } from "./told.mjs";
import { ability, abilityKey } from "./abilities.mjs";
import { MODULE_ID } from "./pack.mjs";
import { onRelay, relay } from "../relay.mjs";
import { tell } from "../rules/undo.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";
import { seenName } from "../rules/sides.mjs";

/** @typedef {import("../rules/effects.mjs").Ready} Ready */

const t = words("Maneuver");
const word = (/** @type {string} */ key) => esc(game.i18n?.localize(`SOTS-EXTRAS.${key}`) ?? key);

/** Who a maneuver's effects are bought by, in the table's column for it. */
const BY = "maneuver";

/** What the book says no maneuver does, then the pick of what this one leaves and how long that lasts; the pick only where the table has some. */
export function putsFields(/** @type {string} */ row) {
  const list = boughtFor(BY);
  const limits = limitLine("Maneuver", "maneuver", "puts") + limitLine("Mind", "maneuver", "puts") + (row === "sorcery" ? limitLine("Sorcery", "maneuver") : "");
  if (!list.length) return limits;
  return `${limits}<div class="form-group sots-under"><label>${esc(t("Puts"))}</label><select name="puts"><option value="">${word("Pick.Off")}</option>${list.map((r) => `<option value="${esc(r.id)}" data-lasts="${r.lasts}" data-n="${r.n ?? ""}">${esc(r.name)}</option>`).join("")}</select></div>
<div class="form-group sots-under" hidden><label>${esc(t("By"))}</label><input type="number" name="putsBy" step="1" value=""></div>
<div class="form-group sots-under" hidden><label>${word("Effects.Form.Lasts")}</label><select name="putsLasts">${effectColumns().lasts.map((id) => `<option value="${id}">${word(`Rules.Choice.${id}`)}</option>`).join("")}</select></div>`;
}

/**
 * The effect the board says a maneuver puts on, as its card keeps it.
 * @param {Record<string, any>} got
 * @returns {{puts?: Ready}}
 */
export function readPuts(got) {
  const row = got.puts ? boughtFor(BY).find((r) => r.id === got.puts) : null;
  if (!row || !String(got.maneuver ?? "").trim()) return {};
  return { puts: { ...row, n: row.n === null ? null : int(got.putsBy), lasts: String(got.putsLasts || row.lasts) } };
}

/**
 * Puts a maneuver's effect on whoever accepted it.
 * @param {any} actor
 * @param {Ready} puts
 * @param {any} from who made the maneuver
 * @param {number} difficulty the maneuver's own
 */
export const putManeuver = (actor, puts, from, difficulty) => putOn(actor, puts, { ...(from ? { by: String(from.uuid) } : {}), difficulty });

/** The key of the ability whose test ends an effect; empty for none. */
const endedBy = (/** @type {string} */ id) => String(getTable("effects").find((r) => (String(r.key ?? "").trim() || r.name) === id)?.ends ?? "").trim();

/**
 * What a test may free someone from now.
 * @param {any} actor
 * @returns {{id: string, name: string, difficulty: number, key: string, ability: string}[]}
 */
export const bindsOn = (actor) => effectsOn(actor).flatMap((e) => {
  const [difficulty, key] = [Number(e.getFlag(MODULE_ID, "difficulty")) || 0, String(e.getFlag(MODULE_ID, "ends") ?? "") || endedBy(e.getFlag(MODULE_ID, "effect"))];
  return difficulty && key ? [{ id: String(e.id), name: String(e.name), difficulty, key, ability: ability(key)?.name ?? key }] : [];
});

/**
 * The buttons that free someone, for the line of a card about them.
 * @param {any} actor
 * @param {string} uuid the token's
 */
export const freeButtons = (actor, uuid) => bindsOn(actor).map((b) => `<button type="button" data-sots-free="${esc(b.id)}" data-uuid="${esc(uuid)}" data-board ${actor.isOwner ? "" : "disabled"}>${esc(t("Free", { name: b.name, ability: b.ability, n: b.difficulty }))}</button>`).join("");

/**
 * The test that frees someone: a hero's own ability, a foe's by a die.
 * @param {any} actor
 * @param {string} id the effect's
 */
export async function breakFree(actor, id) {
  const bind = bindsOn(actor).find((b) => b.id === id);
  if (!bind || !actor.isOwner) return;
  const item = actor.items.find((/** @type {any} */ i) => i.type === "generalAbility" && abilityKey(i, MODULE_ID) === bind.key);
  if (actor.type === "pc" && item) {
    await followTest(item, bind.difficulty, { kind: "free", actor: actor.uuid, id });
    return;
  }
  const { rollFoeTest } = await import("./rolls.mjs");
  const total = await rollFoeTest({ actor, name: bind.ability, ability: bind.key, difficulty: bind.difficulty });
  if (total !== null && total >= bind.difficulty) await freed(actor, id);
}

/** Ends an effect someone broke free of, and says so. */
async function freed(/** @type {any} */ actor, /** @type {string} */ id) {
  const effect = actor.effects.get(id);
  if (!effect) return;
  const ended = [{ on: String(actor.uuid), data: effect.toObject() }];
  await effect.delete();
  await tell(actor, `<p>${esc(t("Freed", { name: seenName(actor), what: effect.name }))}</p>`, { ended });
}

/**
 * A hold on the throat ends once whoever keeps it is hurt; on the GM's client.
 * @param {any} holder
 */
async function letGo(holder) {
  const all = new Set([...(game.combat?.combatants ?? []), .../** @type {any} */ (game.scenes?.active?.tokens ?? [])].map((/** @type {any} */ x) => x.actor).filter(Boolean));
  for (const actor of all) {
    for (const e of effectsOn(actor).filter((x) => x.getFlag(MODULE_ID, "by") === holder.uuid && x.getFlag(MODULE_ID, "effect") === "strangled")) await freed(actor, e.id);
  }
}

/** Tells the GM's client that someone was hurt. */
export const wasHurt = (/** @type {any} */ actor) => relay("letGo", { actor: String(actor.uuid) });

/** How an effect a card put on reads: its name and how long it lasts. */
export const putsSays = (/** @type {Ready} */ puts) => `${puts.name}${puts.n === null ? "" : ` ${puts.how === "add" && puts.n > 0 ? "+" : ""}${puts.n}`}, ${game.i18n?.localize(`SOTS-EXTRAS.Effects.Lasts.${puts.lasts}`)}`;

export function registerManeuvers() {
  onFollowed("free", async ({ actor, id }, { passed }) => {
    const who = /** @type {any} */ (foundry.utils.fromUuidSync(actor));
    if (passed && who) await freed(who, id);
  });
  onRelay("letGo", (/** @type {any} */ data) => {
    const holder = /** @type {any} */ (foundry.utils.fromUuidSync(String(data?.actor ?? ""), { strict: false }));
    if (holder) return letGo(holder);

    return undefined;
  });
  // a pick brings its own number and length, and its name where nothing says what the maneuver is
  document.addEventListener("change", (event) => {
    const pick = /** @type {HTMLSelectElement} */ (event.target);
    if (pick.name !== "puts" || !pick.closest(".sots-roll-dialog") || !pick.form) return;
    const field = (/** @type {string} */ name) => /** @type {HTMLInputElement} */ (pick.form?.elements.namedItem(name));
    const { lasts = "", n = "" } = pick.selectedOptions.item(0)?.dataset ?? {};
    [field("putsLasts").value, field("putsBy").value] = [lasts, n];
    field("putsLasts").closest(".form-group")?.toggleAttribute("hidden", !pick.value);
    field("putsBy").closest(".form-group")?.toggleAttribute("hidden", n === "");
    const says = /** @type {HTMLInputElement|null} */ (pick.form.elements.namedItem("maneuver"));
    const names = [...pick.options].map((o) => o.text);
    if (says && (!says.value.trim() || names.includes(says.value))) {
      says.value = pick.value ? pick.selectedOptions[0].text : "";
      says.dispatchEvent(new Event("input", { bubbles: true }));
    }
  });
}
