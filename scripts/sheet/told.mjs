/**
 * What the table says rather than the rules: a blank on a board for what a
 * point does, which its chat card then shows, and a number the book leaves to
 * the GM, which the player types or sends to the GM's screen to be filled in.
 */
import { MODULE_ID } from "./pack.mjs";
import { boardHead } from "./board-parts.mjs";
import { ABILITIES, abilityKey } from "./abilities.mjs";
import { keyOf } from "./layout.mjs";
import { askGm, gmHere, onAskGm } from "../relay.mjs";
import { tell } from "../rules/undo.mjs";
import { getTable, TABLES } from "../rules/table-store.mjs";
import { addButton, onCard } from "../chat.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";
import { closestTo, mayHold } from "../find.mjs";

const t = words("Told");

/** The limits the book sets on what the table may say, each by the page it is on. */
const LIMITS = Object.freeze({ Maneuver: "SotS p. 74", Mind: "SotS p. 73", Sorcery: "SotS p. 103", Spend: "SotS p. 205", Curse: "SotS p. 123", Trap: "SotS p. 94", Badge: "SotS p. 134" });

/**
 * A short reminder of a limit, shown once something is typed; it stops nothing.
 * @param {keyof typeof LIMITS} limit
 * @param {string} name the field it is about
 * @param {string} [unless] a pick that puts one of the book's own there, which needs no reminder
 */
export const limitLine = (limit, name, unless = "") => `<p class="sots-limit" data-limits="${name}" data-unless="${unless}" hidden>${esc(t(`Limit.${limit}`))} ${LIMITS[limit]}</p>`;

/** The same reminder on a roll with no field it hangs on: it stands there from the start. */
export const limitNote = (/** @type {keyof typeof LIMITS} */ limit) => `<p class="sots-limit">${esc(t(`Limit.${limit}`))} ${LIMITS[limit]}</p>`;

/**
 * The blank for what a spend or a roll does, in the player's words; a board reads it as `told`.
 * @param {{hint?: string, limit?: keyof typeof LIMITS}} [what] hint: an example in the empty field; limit: a limit the book sets on it
 */
export const toldField = ({ hint = t("Hint"), limit } = {}) => `${limit ? limitLine(limit, "told") : ""}<div class="form-group sots-told-field"><label>${esc(t("Does"))}</label><input type="text" name="told" value="" placeholder="${esc(hint)}"></div>`;

/** What was typed there; empty for nothing. */
export const toldOf = (/** @type {Record<string, any>|null} */ got) => String(got?.told ?? "").trim();

/** The line of a chat card that says it, with the page the ability is on. */
export const toldHtml = (/** @type {string} */ told, page = "") => (told ? `<p class="sots-told">${esc(told)}${page ? ` <small>${esc(page)}</small>` : ""}</p>` : "");

/**
 * The page an ability is described on, as page-links.mjs reads one; empty where the list of abilities has none.
 * @param {string} key
 */
export function abilityPage(key) {
  const row = getTable("investigativeList").find((r) => keyOf(String(r.name ?? "")) === key);
  return row?.page && ABILITIES.some((a) => a.key === key) ? (mayHold(TABLES, "investigativeList")?.page ?? "").replace(/\d+$/u, String(row.page)) : "";
}

/** @typedef {{label: string, name: string, value?: number|string, low?: number|null, high?: number|null, what?: string}} Blank low and high: the book's range, a hint; what: what the number is for, as the GM is asked it */

/**
 * The button that puts a field on the GM's screen; nothing for the GM, or while none is here.
 * @param {string} name the field
 * @param {string} what what the number is for
 */
export const askButton = (name, what) => (!game.user?.isGM && gmHere() ? `<button type="button" class="sots-ask-gm" data-sots-ask-gm="${esc(name)}" data-what="${esc(what)}">${esc(t("Ask"))}</button>` : "");

/**
 * A number the book leaves to the GM: a field to fill in and, for a player, a
 * button that puts it on the GM's screen. A number outside the book's range
 * is marked and still goes.
 * @param {Blank} blank
 */
export function gmBlank({ label, name, value = "", low = null, high = null, what = label }) {
  const range = [low, high].filter((x) => x !== null).join("–");
  return `<div class="form-group"><label>${esc(label)}</label><div class="form-fields"><input type="number" step="1" min="0" name="${esc(name)}" value="${esc(value)}" ${range ? `placeholder="${esc(range)}" data-tooltip="${esc(t("Range", { range }))}"` : ""} ${low === null ? "" : `data-low="${low}"`} ${high === null ? "" : `data-high="${high}"`}>${askButton(name, what)}</div></div>`;
}

/** Marks a number outside the book's range. */
function mark(/** @type {HTMLInputElement} */ input) {
  const { low, high } = input.dataset;
  const n = Number(input.value);
  input.toggleAttribute("data-outside", input.value !== "" && ((low !== undefined && n < Number(low)) || (high !== undefined && n > Number(high))));
}

/** Sends a blank to the GM's screen, and fills in what comes back. */
async function send(/** @type {HTMLButtonElement} */ button) {
  const input = /** @type {HTMLInputElement|null} */ (button.form?.elements.namedItem(String(button.dataset.sotsAskGm)) ?? null);
  if (!input) return;
  const label = button.textContent;
  button.disabled = true;
  button.textContent = t("Asked");
  const { low = null, high = null } = input.dataset;
  const title = button.closest(".application")?.querySelector(".window-title")?.textContent ?? "";
  const n = await askGm("number", { what: String(button.dataset.what), title, value: input.value, low, high });
  // the window may have closed while the GM thought
  if (!button.isConnected) return;
  button.disabled = false;
  button.textContent = label;
  if (typeof n !== "number") {
    void ui.notifications?.info(t("NoAnswer"));
    return;
  }
  input.value = String(n);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

/** The question on the GM's screen, with what the player typed; null when the GM leaves it to them. */
async function answer(/** @type {any} */ data, /** @type {string} */ userId) {
  const user = game.users?.get(userId);
  const whole = (/** @type {unknown} */ v) => (v === null || v === undefined || v === "" ? null : int(v));
  const [low, high] = [whole(data?.low), whole(data?.high)];
  const { ask } = await import("./rolls.mjs");
  const who = (user?.character?.name ?? user?.name ?? "");
  const got = await ask(
    t("AskTitle", { name: who }),
    boardHead({ name: String(data?.title ?? ""), who }) + gmBlank({ label: String(data?.what ?? ""), name: "n", value: whole(data?.value) ?? "", low, high }),
    t("Answer"),
    {},
    { cls: "sots-gm-asked" },
  );
  return got?.n ? Math.max(0, int(got.n)) : null;
}

/**
 * A blank on a card already posted, for its author; filled in, everyone reads it.
 * @param {any} message
 */
export function toldBlank(message) {
  const input = document.createElement("input");
  Object.assign(input, { type: "text", placeholder: t("Hint"), ariaLabel: t("Does") });
  input.addEventListener("change", () => {
    if (input.value.trim()) void message.setFlag(MODULE_ID, "told.text", input.value.trim());
  });
  return input;
}

/** A Preparedness test that came off has a button on its card: what was at hand goes into the hero's Gear (core p. 38). */
function toGear(/** @type {any} */ message, /** @type {HTMLElement} */ html) {
  if (message.type !== "abilityTest" || !message.rolls?.length || message.getFlag(MODULE_ID, "inGear")) return;
  const ability = /** @type {any} */ (foundry.utils.fromUuidSync(String(message.system?.abilityUuid ?? ""), { strict: false }));
  const base = message.system?.difficulty?.base;
  if (!ability?.isOwner || ability.parent?.type !== "pc" || abilityKey(ability, MODULE_ID) !== "preparedness" || typeof base !== "number" || Number(message.rolls[0].total) < base) return;
  const button = document.createElement("button");
  button.type = "button";
  button.dataset.sotsToGear = "";
  button.textContent = t("ToGear");
  const put = async () => {
    let name = String(message.getFlag(MODULE_ID, "told")?.text ?? "");
    if (!name) {
      const { ask } = await import("./rolls.mjs");
      name = ((await ask(t("ToGear"), `${boardHead({ name: t("ToGear"), who: ability.parent.name })}<div class="form-group"><label>${esc(t("ToGearName"))}</label><input type="text" name="name" autofocus></div>`, t("ToGear")))?.name ?? "").trim();
    }
    if (!name) return;
    button.disabled = true;
    const [item] = await ability.parent.createEmbeddedDocuments("Item", [{ name, type: "equipment", system: { categoryId: "general" } }]);
    if (message.canUserModify(game.user, "update")) await message.setFlag(MODULE_ID, "inGear", item.id);
    await tell(ability.parent, `<p>${esc(t("InGear", { name: ability.parent.name, item: name }))}</p>`, { made: [item.uuid] });
  };
  button.addEventListener("click", () => {
    void put();
  });
  addButton(html, button);
}

/** @type {Map<string, string>} what the tests about to be posted do, by ability */
const pending = new Map();

/** Keeps what a test does for the card the system is about to post. */
export function pendTold(/** @type {string} */ uuid, /** @type {string} */ text) {
  if (text) pending.set(uuid, text);
  else pending.delete(uuid);
}

export function registerTold() {
  Hooks.on("preCreateChatMessage", (/** @type {any} */ message) => {
    const uuid = String(message.system?.abilityUuid ?? "");
    const text = message.type === "abilityTest" ? pending.get(uuid) : "";
    if (!text) return;
    pending.delete(uuid);
    message.updateSource({ [`flags.${MODULE_ID}.told`]: { text } });
  });
  onAskGm("number", answer);
  onCard(toGear);
  document.addEventListener("input", (event) => {
    const input = /** @type {HTMLInputElement} */ (event.target);
    for (const line of /** @type {NodeListOf<HTMLElement>} */ (input.form?.querySelectorAll("[data-limits]") ?? [])) {
      const field = (/** @type {string|undefined} */ name) => /** @type {HTMLInputElement|null} */ (name ? (input.form?.elements.namedItem(name) ?? null) : null)?.value.trim();
      line.hidden = !field(line.dataset.limits) || Boolean(field(line.dataset.unless));
    }
    if (input.dataset.low !== undefined || input.dataset.high !== undefined) mark(input);
  });
  document.addEventListener("click", (event) => {
    const button = closestTo(event.target, "[data-sots-ask-gm]");
    if (button instanceof HTMLButtonElement && !button.disabled) void send(button);
  });
}
