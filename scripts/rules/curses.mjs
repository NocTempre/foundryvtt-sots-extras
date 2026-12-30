/**
 * What else Corruption is spent on: a curse laid on someone, and a glyph left
 * for later. Both are the system's own equipment items, so either is made,
 * changed and removed by hand as well. A curse's strength is the points and
 * what the GM's table adds or takes; the GM lays it on its victim. A glyph
 * stays with the sorcerer who drew it until it goes off, is undone, or the
 * adventure ends with no point of Lore holding it.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { limitLine } from "../sheet/told.mjs";
import { spentHtml } from "../sheet/bought.mjs";
import { payerOf, wayTo } from "./ranks.mjs";
import { addressCorruption, isCorruption } from "./corruption-cost.mjs";
import { hallFor, hallNote, hallPays, poolWith } from "./sanctum.mjs";
import { spendPoints } from "./undo.mjs";
import { mark, statusWas } from "./status-mark.mjs";
import { glyphTests } from "./name-math.mjs";
import { boardHead, pointsRow } from "../sheet/board-parts.mjs";
import { ask as board } from "../sheet/ask.mjs";
import { rulesValues } from "./rules.mjs";
import { getTable, paletteColor, paletteIcon } from "./table-store.mjs";
import { onCard, onPress, postCard } from "../chat.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";
import { signed } from "../sheet/how-math.mjs";
import { WIDTHS } from "../window-size.mjs";

const t = words("Curse");
/** The ability a point of which makes a glyph last. */
const LORE = "forgotten-lore";

/** Whether the rules have curses, and glyphs. */
export const cursesOffered = () => getTable("curse").length > 0;
export const glyphsOffered = () => int(rulesValues().glyphDisarm) > 0 || int(rulesValues().glyphBypass) > 0;

export const number = (/** @type {string} */ label, /** @type {string} */ name, /** @type {number} */ value, /** @type {number} */ min, /** @type {number|string} */ max = "") =>
  `<div class="form-group"><label>${esc(label)}</label><input type="number" name="${name}" min="${min}" ${max === "" ? "" : `max="${max}"`} step="1" value="${value}"></div>`;
export const wordsField = (/** @type {string} */ label, /** @type {string} */ name) => `<div class="form-group stacked"><label>${esc(label)}</label><textarea name="${name}" rows="2"></textarea></div>`;

/**
 * A board of words and numbers, with nothing to roll.
 * @param {string} title
 * @param {string} content
 * @param {string} ok
 * @param {(form: HTMLFormElement) => void} [follow] run as the form opens and changes; a field typed in is marked `data-typed`, for a worked-out value to leave alone
 * @param {string} [category] the ability group whose icon and colour its banner has; Corruption's own where none is named
 * @returns {Promise<Record<string, any>|null>}
 */
export const ask = (title, content, ok, follow = () => undefined, category = "") =>
  board(title, boardHead({ name: title, category, ...(category ? {} : { color: paletteColor("corruption"), icon: paletteIcon("corruption") }) }) + content, ok, {}, {
    width: WIDTHS.note,
    many: ["when"],
    follow: (form) => {
      follow(form);
      form.addEventListener("input", (event) => {
        const field = /** @type {HTMLInputElement} */ (event.target);
        if (field.value === "") delete field.dataset.typed;
        else field.dataset.typed = "true";
        follow(form);
      });
    },
  });

/**
 * Takes the points, and posts what must be done about them.
 * @param {any} item the hero's Corruption
 * @param {number} n
 * @param {string[]} [made] what they pay for, by uuid, which goes when they come back
 * @param {string} [text] what they do, where no other card says it
 * @param {import("./undo.mjs").Change[]} [more] what else changes with it
 */
export async function pay(item, n, made = [], text = "", more = []) {
  if (n < 1) return;
  const id = foundry.utils.randomID();
  // what the hero's own points are short of is the sanctum's
  const [lent, hall] = [Math.max(0, n - int(item.system.pool)), hallFor(item)];
  const changes = await hallPays(item.parent, hall, lent);
  await spendPoints(item, n, { told: { text }, lent, changes: [...changes, ...more], made: [...made, `ChatMessage.${id}`], ...(hall && lent ? { says: spentHtml(item, n, undefined, { n: lent, name: hall.name }) } : {}) });
  await addressCorruption(item.parent, n, {}, id);
}

/** The points of Corruption a board takes, as a stack. */
export const stack = (/** @type {number} */ value, /** @type {number} */ pool) => pointsRow({ name: "points", value, min: Math.min(1, pool), max: pool, category: "Sorcerer", color: paletteColor("corruption") });

/** The points a form says, within the pool. */
export const spent = (/** @type {number} */ pool, /** @type {unknown} */ said) => Math.min(pool, Math.max(1, int(said)));

/**
 * Whether a sorcerer may lay a death curse: hurt past 0 Health, still awake,
 * and the table has a line that costs the caster's life.
 * @param {any} actor
 */
export const dying = (actor) =>
  Number(actor?.system.resources?.health?.value) < 0 && ["unconscious", /** @type {any} */ (CONFIG).specialStatusEffects.DEFEATED].every((id) => !actor.statuses.has(id)) && getTable("curse").some((r) => r.dies);

/** What a curse comes to: the points, and what the table's lines that apply add or take. */
const powerOf = (/** @type {number} */ points, /** @type {unknown[]} */ when) => {
  const rows = getTable("curse");
  return Math.max(0, when.map((i) => int(rows[int(i)]?.points)).reduce((a, b) => a + b, points));
};

/** Those a caster can name: the tokens in view, whoever they target first. */
function victims() {
  const tokens = /** @type {any[]} */ (/** @type {any} */ (globalThis).canvas?.tokens?.placeables ?? []).filter((x) => x.visible && x.actor);
  return { tokens, aimed: /** @type {any} */ ([...(game.user?.targets ?? [])][0]) };
}

/**
 * Asks whom a curse is for, what it does and what ends it.
 * @param {any} item the hero's Corruption
 * @param {number} pool
 * @param {boolean} last whether it is a death curse
 * @param {ReturnType<typeof victims>} those
 */
function askCurse(item, pool, last, { tokens, aimed }) {
  const lines = getTable("curse").map((r, i) => (r.dies && !last ? "" : `<label class="checkbox"><input type="checkbox" name="when" value="${i}"> ${esc(String(r.name ?? ""))} <small>${signed(int(r.points))}</small></label>`));
  return ask(
    t("Title", { name: String(item.parent.name) }),
    `<div class="form-group"><label>${esc(t("Victim"))}</label><input type="text" name="victim" value="${esc(aimed?.name ?? "")}" list="sots-curse-victims"><datalist id="sots-curse-victims">${[...new Set(tokens.map((x) => String(x.name)))].map((n) => `<option value="${esc(n)}"></option>`).join("")}</datalist></div>
${stack(pool, pool)}${hallNote(item)}
<fieldset><legend>${esc(t("When"))}</legend>${lines.join("")}</fieldset>
<div class="form-group"><label>${esc(t("Strength"))}</label><input type="number" class="sots-curse-power" name="power" min="0" step="1"></div>${wordsField(t("Words"), "effect")}${limitLine("Curse", "effect", "escape")}${wordsField(t("Escape"), "escape")}`,
    t("Cast"),
    (form) => {
      const data = new FormData(form);
      const field = /** @type {HTMLInputElement|null} */ (form.querySelector(".sots-curse-power"));
      // worked out for the caster, who may type another
      if (field && !field.dataset.typed) field.value = String(powerOf(spent(pool, data.get("points")), data.getAll("when")));
    },
  );
}

/**
 * What a curse's card says.
 * @param {string} name who cast it
 * @param {{power: number, effect: string, escape: string}} curse
 * @param {string} victim
 * @param {boolean} dies whether it cost the caster's life
 */
const curseHtml = (name, curse, victim, dies) => [
  `<p><b>${esc(t("Says", { name, victim, n: curse.power }))}</b></p>`,
  dies ? `<p>${esc(t("Dies", { name }))}</p>` : "",
  curse.effect ? `<p>${esc(curse.effect)}</p>` : "",
  curse.escape ? `<p data-sots-escape><b>${esc(t("Escape"))}:</b> ${esc(curse.escape)}</p>` : "",
  `<button type="button" data-sots-curse>${esc(t("Lay", { victim }))}</button>`,
].join("");

/**
 * @param {any} item the hero's Corruption
 */
export async function castCurse(item) {
  const pool = poolWith(item);
  const last = dying(item?.parent);
  if (!isCorruption(item) || (pool < 1 && !last)) return;
  const those = victims();
  const got = await askCurse(item, pool, last, those);
  if (!got) return;
  const name = String(item.parent.name);
  const typed = (/** @type {string} */ key) => String(got[key] ?? "").trim();
  const points = spent(pool, got.points);
  const victim = typed("victim");
  const curse = { name: t("Name", { name }), power: got.power === "" ? powerOf(points, got.when) : Math.max(0, int(got.power)), effect: typed("effect"), escape: typed("escape") };
  const token = those.aimed?.name === victim ? those.aimed : those.tokens.find((x) => x.name === victim);
  const id = foundry.utils.randomID();
  const dies = last && got.when.some((/** @type {string} */ i) => getTable("curse")[int(i)]?.dies);
  const defeated = String(/** @type {any} */ (CONFIG).specialStatusEffects.DEFEATED);
  await pay(item, points, [`ChatMessage.${id}`], "", dies ? [statusWas(item.parent, defeated)] : []);
  if (dies) await mark(item.parent, defeated, true);
  await postCard(item.parent, curseHtml(name, curse, victim || t("Someone"), dies), { kind: "corruption", _id: id, flags: { curse: { ...curse, victim, uuid: String(token?.document?.uuid ?? "") } } });
}

/** What a glyph of this power comes to, in words: its effect's level and its Difficulties. */
const glyphSays = (/** @type {number} */ power) => glyphTests(power, rulesValues()).map(({ key, n }) => t(`Tests.${key}`, { n })).join(" · ");

/**
 * @param {any} item the hero's Corruption
 */
export async function drawGlyph(item) {
  const pool = poolWith(item);
  const actor = item?.parent;
  if (!isCorruption(item) || pool < 1) return;
  const lore = payerOf(actor, LORE);
  const got = await ask(
    t("GlyphTitle", { name: actor.name }),
    `<div class="form-group"><label>${esc(t("GlyphName"))}</label><input type="text" name="name" value="${esc(t("Glyph"))}"></div>${stack(1, pool)}${hallNote(item)}${wordsField(t("Trigger"), "trigger")}${wordsField(t("Does"), "effect")}${number(t("Attack"), "attack", 0, 0)}${lore ? `<label class="checkbox"><input type="checkbox" name="lasts" value="1"> ${esc(t("Lasts", { name: lore.name }))}</label>` : ""}<p class="sots-curse-power"></p>`,
    t("Draw"),
    (form) => {
      const line = form.querySelector(".sots-curse-power");
      if (line) line.textContent = glyphSays(spent(pool, new FormData(form).get("points")));
    },
  );
  if (!got) return;
  const power = spent(pool, got.points);
  const lasts = Boolean(got.lasts && lore);
  const [glyph] = await actor.createEmbeddedDocuments("Item", [{ name: String(got.name ?? "").trim() || t("Glyph"), type: "equipment", system: { categoryId: "glyph", fields: { trigger: String(got.trigger ?? ""), effect: String(got.effect ?? ""), power, attack: Math.max(0, int(got.attack)), lasts } } }]);
  if (lasts) await spendPoints(lore, 1, { told: { text: t("LastsFor", { name: glyph.name }) }, ...(wayTo(lore, LORE).by ? { says: spentHtml(lore, 1, wayTo(lore, LORE)) } : {}), changes: [{ uuid: String(glyph.uuid), path: "system.fields.lasts", was: false, now: true }] });
  await pay(item, power, [glyph.uuid], glyph.name);
}

const isGlyph = (/** @type {any} */ item) => item?.type === "equipment" && item.system?.categoryId === "glyph";

/**
 * A hero's glyphs, as the sheet lists them.
 * @param {any} actor
 */
export const glyphsOf = (actor) =>
  actor.items.filter(isGlyph).map((/** @type {any} */ i) => {
    const { trigger = "", effect = "", power = 0, attack = 0, lasts = false } = i.system.fields ?? {};
    const lines = [{ label: t("Trigger"), text: String(trigger) }, { label: t("Does"), text: String(effect) }].filter((l) => l.text);
    return { id: i.id, uuid: i.uuid, name: i.name, power: int(power), attack: int(attack), lasts: Boolean(lasts), tests: glyphSays(int(power)), lines };
  });

/** The glyphs that fade when an adventure ends. */
export const fading = (/** @type {any} */ actor) => actor.items.filter((/** @type {any} */ i) => isGlyph(i) && !i.system.fields?.lasts);

/**
 * @param {HTMLButtonElement} button
 * @param {any} message
 */
async function onClick(button, message) {
  if (!game.user?.isGM) return;
  const curse = message?.getFlag(MODULE_ID, "curse");
  if (!curse || curse.laid) return;
  const actor = /** @type {any} */ (curse.uuid ? foundry.utils.fromUuidSync(curse.uuid) : null)?.actor ?? game.actors.getName(curse.victim);
  if (!actor) {
    void ui.notifications?.warn(t("NoVictim", { name: curse.victim }), { console: false });
    return;
  }
  button.disabled = true;
  const [laid] = await actor.createEmbeddedDocuments("Item", [{ name: curse.name, type: "equipment", system: { categoryId: "curse", fields: { power: curse.power, effect: curse.effect, duration: "", escape: curse.escape, showsEscape: Boolean(curse.escape) && !message.author?.isGM } } }]);
  await message.setFlag(MODULE_ID, "curse", { laid: laid.uuid });
}

export function registerCurses() {
  onPress("[data-sots-curse]", onClick);
  onCard((message, html) => {
    const button = /** @type {HTMLButtonElement|null} */ (html.querySelector("[data-sots-curse]"));
    if (!game.user?.isGM) {
      button?.remove();
      // a player's own words the table has heard; what a foe says is the GM's to show
      if (message.author?.isGM) html.querySelector("[data-sots-escape]")?.remove();
    } else if (button) button.disabled = Boolean(message.getFlag(MODULE_ID, "curse")?.laid);
  });
}
