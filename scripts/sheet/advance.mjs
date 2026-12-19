/**
 * Spending Advancement points: the hero's sheet offers every rise the rules
 * price and the hero can afford, makes it, and writes the spend on the list.
 * A price the rules do not hold is not offered; the list stays typed by hand.
 */
import { MODULE_ID } from "./pack.mjs";
import { thresholdFor } from "./foe-build.mjs";
import { advancement } from "./homes.mjs";
import { add, read, update } from "./lists.mjs";
import { inTurn } from "./writes.mjs";
import { rulesValues } from "../rules/rules.mjs";

const t = (/** @type {string} */ key, data = {}) => game.i18n?.format(`SOTS-EXTRAS.Homes.Advance.${key}`, data) ?? key;
const esc = (/** @type {string} */ s) => foundry.utils.escapeHTML(String(s));
const int = (/** @type {unknown} */ v) => Math.trunc(Number(v) || 0);

const PRICES = { general: "advanceGeneral", track: "advanceTrack", investigative: "advanceInvestigative", ally: "advanceAlly", enemy: "advanceEnemy" };
/** @typedef {keyof typeof PRICES} Rise */

/** Whether the rules price any rise. */
export const spendsOffered = () => Object.values(PRICES).some((k) => int(rulesValues()[k]) > 0);

/**
 * What a hero could buy, by kind: an item's id, an Allegiance's, or none for a new Ally.
 * @param {any} actor
 * @returns {Record<Rise, {id: string, label: string}[]>}
 */
function risesOf(actor) {
  const items = [...actor.items].sort((a, b) => a.name.localeCompare(b.name));
  const of = (/** @type {(i: any) => boolean} */ keep) => items.filter(keep).map((i) => ({ id: i.id, label: `${i.name} ${int(i.system.rating)} → ${int(i.system.rating) + 1}` }));
  const allies = read("allegiances", actor.getFlag(MODULE_ID, "sheet")?.allegiances).filter((a) => a.name);
  return {
    general: of((i) => i.type === "generalAbility" && !i.system.linkToResource),
    track: of((i) => i.type === "generalAbility" && i.system.linkToResource),
    investigative: of((i) => i.type === "investigativeAbility"),
    ally: [...allies.filter((a) => a.side === "for").map((a) => ({ id: a.id, label: `${a.name} ${a.rating} → ${a.rating + 1}` })), { id: "new", label: t("NewAlly") }],
    enemy: allies.filter((a) => a.side === "against" && a.rating > 0).map((a) => ({ id: a.id, label: `${a.name} ${a.rating} → ${a.rating - 1}` })),
  };
}

/** @param {any} actor the hero */
export async function spendAdvance(actor) {
  const rules = rulesValues();
  const { left } = advancement(actor.getFlag(MODULE_ID, "sheet"));
  const rises = risesOf(actor);
  const groups = /** @type {Rise[]} */ (Object.keys(PRICES)).flatMap((kind) => {
    const cost = int(rules[PRICES[kind]]);
    return cost > 0 && cost <= left && rises[kind].length ? [`<optgroup label="${esc(t(`Rises.${kind}`, { n: cost }))}">${rises[kind].map((x) => `<option value="${kind}:${esc(x.id)}">${esc(x.label)}</option>`).join("")}</optgroup>`] : [];
  });
  if (!groups.length) return void ui.notifications?.info(t("TooFew", { n: left }));
  const picked = String((await foundry.applications.api.DialogV2.prompt(/** @type {any} */ ({
    window: { title: t("SpendTitle", { name: actor.name }) },
    classes: ["sots-extras", "sots-roll-dialog"],
    content: `<p>${esc(t("LeftSays", { n: left }))}</p><div class="form-group"><label>${esc(t("Rise"))}</label><select name="rise">${groups.join("")}</select></div>`,
    ok: { label: t("Spend"), callback: (/** @type {any} */ _e, /** @type {any} */ button) => button.form.elements.rise.value },
    rejectClose: false,
  }))) ?? "");
  const [kind, id] = /** @type {[Rise, string]} */ (picked.split(":"));
  const label = rises[kind]?.find((x) => x.id === id)?.label;
  if (!label) return;
  const item = actor.items.get(id);
  if (item) {
    const [rating, pool] = [int(item.system.rating), int(item.system.pool)];
    await item.update({ "system.rating": rating + 1, "system.pool": pool + 1, ...(int(item.system.max) > 0 && int(item.system.max) <= rating ? { "system.max": rating + 1 } : {}) });
    // a track that reaches the next Threshold brings it, unless the hero's is already another
    if (kind === "track") {
      const [was, now] = [thresholdFor(rating, rules), thresholdFor(rating + 1, rules)];
      const stat = item.system.resourceId === "morale" ? "moraleThreshold" : "hitThreshold";
      const at = actor.system.stats?.[stat];
      if (was !== null && now !== null && now !== was && int(at?.value ?? at) === was) await actor.update({ [`system.stats.${stat}`]: now });
    }
  }
  await inTurn(actor, () => {
    const sheet = actor.getFlag(MODULE_ID, "sheet") ?? {};
    let allies = sheet.allegiances;
    if (kind === "ally" && id === "new") allies = add("allegiances", allies, foundry.utils.randomID(), { name: t("NewAllyName"), side: "for", rating: 1, pool: 1 });
    else if (kind === "ally" || kind === "enemy") {
      const step = kind === "ally" ? 1 : -1;
      const now = read("allegiances", allies).find((a) => a.id === id);
      if (now) allies = update("allegiances", allies, id, { rating: now.rating + step, pool: Math.max(0, now.pool + step) });
    }
    return actor.setFlag(MODULE_ID, "sheet", { ...(kind === "ally" || kind === "enemy" ? { allegiances: allies } : {}), advances: add("advances", sheet.advances, foundry.utils.randomID(), { text: label, cost: int(rules[PRICES[kind]]) }) });
  });
}
