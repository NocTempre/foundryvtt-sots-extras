/**
 * Corruption spent on a hit: more damage to its target, or damage to everyone
 * within a band of that target, friend and foe. What each does for the points
 * is the GM's table (corruption-math.mjs). One point more, of Corruption or
 * of Forgotten Lore, lets the sorcerer choose who there is spared. The area's
 * damage is a card of its own, applied like any other.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { spentHtml } from "../sheet/bought.mjs";
import { payerOf, wayTo } from "./ranks.mjs";
import { boardHead, whoField } from "../sheet/board-parts.mjs";
import { ask } from "../sheet/ask.mjs";
import { post } from "../sheet/roll-card.mjs";
import { AREAS, formulaOf, hurtFor } from "./corruption-math.mjs";
import { isCorruption } from "./corruption-cost.mjs";
import { pay } from "./curses.mjs";
import { spendPoints } from "./undo.mjs";
import { bandBetween } from "./fight-math.mjs";
import { fight } from "./field.mjs";
import { rulesValues } from "./rules.mjs";
import { hallNote, poolWith } from "./sanctum.mjs";
import { getTable } from "./table-store.mjs";
import { esc, words } from "../text.mjs";
import { whole } from "../numbers.mjs";

const t = words("Area");
const bandSays = (/** @type {number} */ band) => game.i18n?.localize(`SOTS-EXTRAS.Rules.Table.corruptionArea.${AREAS[band - 1]}`) ?? "";
const rows = () => getTable("corruptionArea");
const bonusOf = () => /** @type {number|undefined} */ (rulesValues().corruptionBonus);

/** @typedef {{points: number, band: number, spare: string}} Spend band: 0 the target alone; spare: "", or what pays to choose who is hit */
/** @typedef {{band: number, formula: string, spare: boolean}} Area */

/** A hero's Corruption, while it has points and the rules say what they do to damage. */
function corruptionOf(/** @type {any} */ actor) {
  if (typeof bonusOf() !== "number" && !rows().length) return null;
  return actor?.items?.find((/** @type {any} */ i) => isCorruption(i) && poolWith(i) > 0) ?? null;
}

const LORE = "forgotten-lore";
const loreOf = (/** @type {any} */ actor) => payerOf(actor, LORE);

/**
 * The dialog's fields for it, and a line that says what the points picked do.
 * @param {any} actor
 * @returns {string}
 */
export function corruptionFields(actor) {
  const item = corruptionOf(actor);
  if (!item) return "";
  const pool = poolWith(item);
  const bands = AREAS.map((_, i) => i + 1).filter((band) => Array.from({ length: pool }, (_, i) => hurtFor(rows(), undefined, i + 1, band)).some(Boolean));
  /** what every pick does, for the line under them: by band, then by points */
  const says = [0, ...bands].map((band) => [band, Array.from({ length: pool }, (_, i) => {
    const hurt = hurtFor(rows(), bonusOf(), i + 1, band);
    return hurt ? formulaOf(hurt) : "";
  })]);
  const lore = loreOf(actor);
  return `<div class="form-group"><label>${esc(t("Points"))}</label><input name="corruption" type="number" min="0" max="${pool}" step="1" value="0"></div>${hallNote(item)}
${bands.length ? `<div class="form-group"><label>${esc(t("On"))}</label><select name="corruptionOn"><option value="0">${esc(t("Target"))}</option>${bands.map((b) => `<option value="${b}">${esc(bandSays(b))}</option>`).join("")}</select></div>
<div class="form-group"><label>${esc(t("Spare"))}</label><select name="corruptionSpare"><option value="">${esc(t("SpareNone"))}</option><option value="corruption">${esc(t("SpareBy", { name: item.name }))}</option>${lore ? `<option value="lore">${esc(t("SpareBy", { name: lore.name }))}</option>` : ""}</select></div>` : ""}
<p class="sots-roll-corruption" data-says="${esc(JSON.stringify(Object.fromEntries(says)))}"></p>`;
}

/**
 * The dialog's answers.
 * @param {Record<string, any>} got
 * @returns {Spend}
 */
export const corruptionSpend = (got) => ({ points: whole(got.corruption), band: whole(got.corruptionOn), spare: String(got.corruptionSpare ?? "") });

/**
 * Spends what was picked, now that the attack hit, and says what it does.
 * Points that do nothing at that range stay in the pool.
 * @param {any} actor
 * @param {Spend} [spend]
 * @returns {Promise<{dice: number, flat: number, area: Area|null}>}
 */
export async function buyCorruption(actor, spend) {
  const none = { dice: 0, flat: 0, area: null };
  const item = spend?.points ? corruptionOf(actor) : null;
  if (!item || !spend) return none;
  const pool = poolWith(item);
  const points = Math.min(pool, spend.points);
  const hurt = hurtFor(rows(), bonusOf(), points, spend.band);
  if (!hurt) {
    ui.notifications?.warn(t("Nothing", { n: points }), { console: false });
    return none;
  }
  const lore = spend.band && spend.spare === "lore" ? loreOf(actor) : null;
  const more = spend.band && spend.spare === "corruption" && pool > points ? 1 : 0;
  if (lore) await spendPoints(lore, 1, { told: { text: t("SpareFor") }, ...(wayTo(lore, LORE).by ? { says: spentHtml(lore, 1, wayTo(lore, LORE)) } : {}) });
  await pay(item, points + more, [], [t(spend.band ? "Does" : "Adds", { formula: formulaOf(hurt) }), ...(more ? [t("SpareFor")] : [])].join("; "));
  return spend.band ? { ...none, area: { band: spend.band, formula: formulaOf(hurt), spare: Boolean(lore || more) } } : { ...hurt, area: null };
}

/**
 * Who may stand in the area: the fight's, or the tokens in view. `inside` is
 * null where nobody has said how far off they are.
 * @param {{uuid: string, name: string}|undefined} centre
 * @param {number} band
 * @returns {{uuid: string, name: string, inside: boolean|null}[]}
 */
function near(centre, band) {
  const combat = fight();
  const c = combat?.combatants.find((/** @type {any} */ x) => x.token?.uuid === centre?.uuid);
  if (c) {
    const ranges = combat.getFlag(MODULE_ID, "field")?.ranges;
    return combat.turns
      .filter((/** @type {any} */ x) => x.token && x.actor && x.visible && !x.isDefeated)
      .map((/** @type {any} */ x) => {
        const at = bandBetween(ranges, c.id, x.id);
        const isInside = () => {
          if (x.id === c.id) return true;
          return at ? at <= band : null;
        };
        return { uuid: String(x.token.uuid), name: String(x.name), inside: isInside() };
      })
      .filter((/** @type {any} */ x) => x.inside !== false);
  }
  const tokens = /** @type {any} */ (globalThis).canvas?.tokens?.placeables ?? [];
  return tokens.filter((/** @type {any} */ x) => x.visible && x.actor).map((/** @type {any} */ x) => ({ uuid: String(x.document.uuid), name: String(x.name), inside: x.document.uuid === centre?.uuid ? true : null }));
}

/**
 * Asks who is in the area and posts its damage.
 * @param {any} actor the sorcerer
 * @param {Area} area
 * @param {{uuid: string, name: string}|undefined} centre whom the attack hit
 * @param {("health"|"morale")[]} tracks what their Sorcery hurts
 */
export async function strikeArea(actor, area, centre, tracks) {
  const people = near(centre, area.band);
  const where = bandSays(area.band);
  const known = people.filter((p) => p.inside);
  const got = people.length
    ? await ask(
        t("Title", { where }),
        `${boardHead({ name: t("Title", { where }), who: actor?.name, category: "Sorcerer", attack: true, track: tracks[0] })}<p>${esc(t(area.spare ? "Choose" : "Everyone", { name: centre?.name ?? t("Target") }))}</p>${whoField(t("Who"), people.map((p) => ({ id: p.uuid, name: p.name, img: /** @type {any} */ (foundry.utils.fromUuidSync(p.uuid))?.texture?.src, on: p.inside === true })))}<div class="form-group"><label>${esc(t("Damage"))}</label><input type="text" name="formula" value="${esc(area.formula)}"></div>`,
        t("Strike"),
        {},
        { cls: "sots-area-dialog", many: ["who"] },
      )
    : null;
  // closed without an answer: the points are spent, so those known to be there are hit
  const { who, formula } = /** @type {any} */ (got) ?? {};
  const typed = String(formula ?? "").trim();
  const good = !typed || foundry.dice.Roll.validate(typed);
  if (!good) ui.notifications?.warn(t("NoFormula", { typed, formula: area.formula }), { console: false });
  const struck = who ? people.filter((p) => who.includes(p.uuid)) : known;
  await post(actor, good && typed ? typed : area.formula, t("Flavor", { where }), { kind: "damage", ability: "sorcery", tracks, targets: struck.map(({ uuid, name }) => ({ uuid, name })) });
}

export function registerArea() {
  // the line under the fields keeps step with the points and the range picked
  const follow = (/** @type {Event} */ event) => {
    const input = /** @type {HTMLInputElement|HTMLSelectElement} */ (event.target);
    if (!["corruption", "corruptionOn"].includes(input.name) || !input.closest(".sots-roll-dialog")) return;
    const line = /** @type {HTMLElement|null} */ (input.form?.querySelector(".sots-roll-corruption") ?? null);
    if (!line || !input.form) return;
    const { points, band } = corruptionSpend(Object.fromEntries(new FormData(input.form).entries()));
    const formula = JSON.parse(line.dataset.says ?? "{}")[band]?.[points - 1];
    const gives = () => {
      if (!points) return "";
      return formula ? t(band ? "Does" : "Adds", { formula }) : t("Nothing", { n: points });
    };
    line.textContent = gives();
  };
  document.addEventListener("input", follow);
  document.addEventListener("change", follow);
}
