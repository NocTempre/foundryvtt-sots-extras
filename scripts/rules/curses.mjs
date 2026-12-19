/**
 * What else Corruption is spent on: a curse laid on someone, and a glyph left
 * for later. Both are the system's own equipment items, so either is made,
 * changed and removed by hand as well. A curse's strength is the points and
 * what the GM's table adds or takes; the GM lays it on its victim. A glyph
 * stays with the sorcerer who drew it until it goes off, is undone, or the
 * adventure ends with no point of Lore holding it.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { abilityKey } from "../sheet/abilities.mjs";
import { addressCorruption, isCorruption } from "./corruption.mjs";
import { glyphTests } from "./name-math.mjs";
import { rulesValues } from "./rules.mjs";
import { getTable } from "./table-store.mjs";

const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Curse.${key}`, data) ?? key;
const esc = (/** @type {string} */ s) => foundry.utils.escapeHTML(String(s));
const int = (/** @type {unknown} */ v) => Math.trunc(Number(v) || 0);
const signed = (/** @type {number} */ n) => (n < 0 ? `−${-n}` : `+${n}`);

/** Whether the rules have curses, and glyphs. */
export const cursesOffered = () => getTable("curse").length > 0;
export const glyphsOffered = () => int(rulesValues().glyphDisarm) > 0 || int(rulesValues().glyphBypass) > 0;

const number = (/** @type {string} */ label, /** @type {string} */ name, /** @type {number} */ value, /** @type {number} */ min, /** @type {number|string} */ max = "") =>
  `<div class="form-group"><label>${esc(label)}</label><input type="number" name="${name}" min="${min}" ${max === "" ? "" : `max="${max}"`} step="1" value="${value}"></div>`;
const words = (/** @type {string} */ label, /** @type {string} */ name) => `<div class="form-group stacked"><label>${esc(label)}</label><textarea name="${name}" rows="2"></textarea></div>`;

/**
 * @param {string} title
 * @param {string} content
 * @param {string} ok
 * @param {(form: HTMLFormElement) => void} follow run as the form opens and changes
 * @returns {Promise<Record<string, any>|null>}
 */
async function ask(title, content, ok, follow) {
  return /** @type {any} */ (await foundry.applications.api.DialogV2.prompt(/** @type {any} */ ({
    window: { title },
    position: { width: 480 },
    classes: ["sots-extras", "sots-roll-dialog", "sots-curse-dialog"],
    content,
    render: (/** @type {Event} */ _event, /** @type {any} */ dialog) => {
      const form = /** @type {HTMLFormElement} */ (dialog.element.querySelector("form"));
      follow(form);
      form.addEventListener("input", () => follow(form));
    },
    ok: { label: ok, callback: (/** @type {any} */ _e, /** @type {any} */ button) => ({ ...Object.fromEntries(new FormData(button.form).entries()), when: new FormData(button.form).getAll("when") }) },
    rejectClose: false,
  })));
}

/**
 * Takes the points, and posts what must be done about them.
 * @param {any} item the hero's Corruption
 * @param {number} n
 */
async function pay(item, n) {
  await item.system.spendAbility(n);
  await addressCorruption(item.parent, n);
}

/** The points a form says, within the pool. */
const spent = (/** @type {number} */ pool, /** @type {unknown} */ said) => Math.min(pool, Math.max(1, int(said)));

/**
 * @param {any} item the hero's Corruption
 */
export async function castCurse(item) {
  const pool = int(item?.system.pool);
  if (!isCorruption(item) || pool < 1) return;
  const rows = getTable("curse");
  // those a caster can name: the tokens in view, whoever they target first
  const tokens = /** @type {any[]} */ (/** @type {any} */ (globalThis).canvas?.tokens?.placeables ?? []).filter((x) => x.visible && x.actor);
  const aimed = /** @type {any} */ ([...(game.user?.targets ?? [])][0]);
  const power = (/** @type {number} */ n, /** @type {unknown[]} */ when) => Math.max(0, when.map((i) => int(rows[int(i)]?.points)).reduce((a, b) => a + b, n));
  const name = String(item.parent.name);
  const got = await ask(
    t("Title", { name }),
    `<div class="form-group"><label>${esc(t("Victim"))}</label><input type="text" name="victim" value="${esc(aimed?.name ?? "")}" list="sots-curse-victims"><datalist id="sots-curse-victims">${[...new Set(tokens.map((x) => String(x.name)))].map((n) => `<option value="${esc(n)}"></option>`).join("")}</datalist></div>
${number(t("Points"), "points", pool, 1, pool)}
<fieldset><legend>${esc(t("When"))}</legend>${rows.map((r, i) => `<label class="checkbox"><input type="checkbox" name="when" value="${i}"> ${esc(String(r.name ?? ""))} <small>${signed(int(r.points))}</small></label>`).join("")}</fieldset>
<p class="sots-curse-power"></p>${words(t("Words"), "effect")}${words(t("Escape"), "escape")}`,
    t("Cast"),
    (form) => {
      const data = new FormData(form);
      const line = form.querySelector(".sots-curse-power");
      if (line) line.textContent = t("Power", { n: power(spent(pool, data.get("points")), data.getAll("when")) });
    },
  );
  if (!got) return;
  const points = spent(pool, got.points);
  const victim = String(got.victim ?? "").trim();
  const curse = { name: t("Name", { name }), power: power(points, got.when), effect: String(got.effect ?? "").trim(), escape: String(got.escape ?? "").trim() };
  const token = aimed?.name === victim ? aimed : tokens.find((x) => x.name === victim);
  const who = victim || t("Someone");
  await pay(item, points);
  await foundry.documents.ChatMessage.create(/** @type {any} */ ({
    speaker: foundry.documents.ChatMessage.getSpeaker({ actor: item.parent }),
    content: `<div class="sots-extras sots-corruption-card"><p><b>${esc(t("Says", { name, victim: who, n: curse.power }))}</b></p>${curse.effect ? `<p>${esc(curse.effect)}</p>` : ""}${curse.escape ? `<p><b>${esc(t("Escape"))}:</b> ${esc(curse.escape)}</p>` : ""}<button type="button" data-sots-curse>${esc(t("Lay", { victim: who }))}</button></div>`,
    flags: { [MODULE_ID]: { curse: { ...curse, victim, uuid: String(token?.document?.uuid ?? "") } } },
  }));
}

/** The Difficulties a glyph of this power has, in words. */
const glyphSays = (/** @type {number} */ power) => glyphTests(power, rulesValues()).map(({ key, n }) => t(`Tests.${key}`, { n })).join(" · ");

/**
 * @param {any} item the hero's Corruption
 */
export async function drawGlyph(item) {
  const pool = int(item?.system.pool);
  const actor = item?.parent;
  if (!isCorruption(item) || pool < 1) return;
  const lore = actor.items.find((/** @type {any} */ i) => i.type === "investigativeAbility" && abilityKey(i, MODULE_ID) === "forgotten-lore" && int(i.system.pool) > 0);
  const got = await ask(
    t("GlyphTitle", { name: actor.name }),
    `<div class="form-group"><label>${esc(t("GlyphName"))}</label><input type="text" name="name" value="${esc(t("Glyph"))}"></div>${number(t("Points"), "points", 1, 1, pool)}${words(t("Trigger"), "trigger")}${words(t("Does"), "effect")}${number(t("Attack"), "attack", 0, 0)}${lore ? `<label class="checkbox"><input type="checkbox" name="lasts" value="1"> ${esc(t("Lasts", { name: lore.name }))}</label>` : ""}<p class="sots-curse-power"></p>`,
    t("Draw"),
    (form) => {
      const line = form.querySelector(".sots-curse-power");
      if (line) line.textContent = glyphSays(spent(pool, new FormData(form).get("points")));
    },
  );
  if (!got) return;
  const power = spent(pool, got.points);
  const lasts = Boolean(got.lasts && lore);
  if (lasts) await lore.system.spendAbility(1);
  await actor.createEmbeddedDocuments("Item", [{ name: String(got.name ?? "").trim() || t("Glyph"), type: "equipment", system: { categoryId: "glyph", fields: { trigger: String(got.trigger ?? ""), effect: String(got.effect ?? ""), power, attack: Math.max(0, int(got.attack)), lasts } } }]);
  await pay(item, power);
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

/** @param {MouseEvent} event */
async function onClick(event) {
  const button = /** @type {HTMLElement} */ (event.target)?.closest?.("[data-sots-curse]");
  if (!(button instanceof HTMLButtonElement) || button.disabled || !game.user?.isGM) return;
  const message = /** @type {any} */ (game.messages?.get(String(button.closest("[data-message-id]")?.getAttribute("data-message-id"))));
  const curse = message?.getFlag(MODULE_ID, "curse");
  if (!curse || curse.laid) return;
  const actor = /** @type {any} */ (curse.uuid ? foundry.utils.fromUuidSync(curse.uuid) : null)?.actor ?? game.actors?.getName(curse.victim);
  if (!actor) return void ui.notifications?.warn(t("NoVictim", { name: curse.victim }));
  button.disabled = true;
  await actor.createEmbeddedDocuments("Item", [{ name: curse.name, type: "equipment", system: { categoryId: "curse", fields: { power: curse.power, effect: curse.effect, duration: "", escape: curse.escape } } }]);
  await message.setFlag(MODULE_ID, "curse", { laid: true });
}

export function registerCurses() {
  Hooks.once("ready", () => document.body.addEventListener("click", (event) => void onClick(event)));
  Hooks.on("renderChatMessageHTML", (/** @type {any} */ message, /** @type {HTMLElement} */ html) => {
    const button = /** @type {HTMLButtonElement|null} */ (html.querySelector("[data-sots-curse]"));
    if (!game.user?.isGM) button?.remove();
    else if (button) button.disabled = Boolean(message.getFlag(MODULE_ID, "curse")?.laid);
  });
}
