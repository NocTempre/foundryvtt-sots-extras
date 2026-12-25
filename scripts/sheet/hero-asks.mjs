/**
 * The two questions about what an ability is in the rules: which printed ability it stands for, and what it does.
 */
import { routeFrom } from "./layout.mjs";
import { abilityKey, defaultRole, keysFor, storedRole } from "./abilities.mjs";
import { MODULE_ID } from "./pack.mjs";
import { groupOf } from "./ability-groups.mjs";
import { boardHead } from "./board-parts.mjs";
import { esc, words } from "../text.mjs";
import { opensAt } from "../window-size.mjs";

const t = words("Sheet");

/**
 * Asks which printed ability this one stands for, and keeps the answer as
 * the item's key: the key, never the name, is what the rules read.
 * @param {any} item
 */
export async function pickRole(item) {
  const now = abilityKey(item, MODULE_ID);
  // a key another of this hero's abilities holds is not offered: one ability per part
  const others = /** @type {any[]} */ (item.parent?.items.contents ?? []).filter((i) => i.id !== item.id);
  const held = new Set(others.map((i) => abilityKey(i, MODULE_ID)));
  const options = [{ key: "", name: t("Role.None") }, ...keysFor(item.type).filter((a) => !held.has(a.key))].map((a) => `<option value="${esc(a.key)}" ${a.key === now ? "selected" : ""}>${esc(a.name)}</option>`).join("");
  const answer = await /** @type {any} */ (foundry.applications.api.DialogV2).input({
    window: { title: t("Role.Title", { name: item.name }) },
    classes: ["sots-extras", "sots-roll-dialog", "sots-board"],
    content: `${boardHead({ name: item.name, who: item.parent?.name ?? "", category: groupOf(item) })}<div class="form-group"><label for="sots-role">${esc(t("Role.Label"))}</label><div class="form-fields"><select id="sots-role" name="key">${options}</select></div><p class="hint">${esc(t("Role.Hint"))}</p></div>`,
  });
  if (!answer) return;
  const key = String(answer.key ?? "");
  // a new printed key brings what its ability does; keeping the key, or clearing it, keeps the role the GM set
  await item.update({ [`flags.${MODULE_ID}.key`]: key, ...(key && key !== now ? { [`flags.${MODULE_ID}.role`]: defaultRole(key) } : {}) });
}

/** @typedef {ReturnType<typeof import("./abilities.mjs").storedRole>} Role */

/** What an Investigative ability alone may do, each a box to tick, with its label. */
const INVESTIGATIVE_DOES = /** @type {const} */ ([["corruption", "Corruption"], ["languages", "Languages"], ["opens", "Opens"], ["lives", "Lives"], ["wracks", "Wracks"]]);

/**
 * A box to tick.
 * @param {string} name
 * @param {boolean} on
 */
const check = (name, on) => `<label class="checkbox"><input type="checkbox" name="${name}" ${on ? "checked" : ""}> ${esc(t("Does.Yes"))}</label>`;

/**
 * A pick of one.
 * @param {string} name
 * @param {string} now
 * @param {string[]} values
 */
const select = (name, now, values) => `<select name="${name}">${values.map((v) => `<option value="${v}" ${v === now ? "selected" : ""}>${esc(t(`Does.${name}.${v || "none"}`))}</option>`).join("")}</select>`;

/**
 * A labelled row.
 * @param {string} label the label's text key
 * @param {string} fields
 */
const row = (label, fields) => `<div class="form-group"><label>${esc(t(`Does.${label}`))}</label><div class="form-fields">${fields}</div></div>`;

/**
 * The questions about an ability; any may attack (a dragon's lore beside its breath), healing and Talents are General, Corruption Investigative.
 * @param {Role} role
 * @param {boolean} general
 */
function doesForm(role, general) {
  const hurts = role.hurts.length > 1 ? "either" : (role.hurts[0] ?? "health");
  const own = general
    ? [row("HealsLabel", select("heals", role.heals, ["", "health", "morale"])), row("TalentLabel", select("talentUse", role.talentUse, ["", "dodge", "heal", "pocket"]))]
    : INVESTIGATIVE_DOES.map(([name, label]) => row(label, check(name, Boolean(role[name]))));
  const track = `<div class="form-group" data-track-pick ${role.choose || role.wracks ? "" : "hidden"}><label>${esc(t("Does.TrackLabel"))}</label><div class="form-fields">${select("track", role.track, ["", "health", "morale"])}</div></div>`;
  return [
    row("Attacks", check("attacks", role.hurts.length > 0)),
    row("Hurts", select("hurts", hurts, ["health", "morale", "either"])),
    row("Dodgeable", check("dodgeable", role.dodgeable)),
    ...own,
    role.choose || !general ? track : "",
    row("Drain", `<input type="text" name="drain" value="${esc(role.drain.join(", "))}" placeholder="highest-general">`),
    row("Tags", `<input type="text" name="tags" value="${esc(role.tags.join(", "))}">`),
  ].join("");
}

/**
 * The role an answered form gives.
 * @param {Role} role
 * @param {boolean} general
 * @param {any} answer
 */
function roleSaid(role, general, answer) {
  const hurts = answer.attacks ? ["health", "morale"].filter((k) => answer.hurts === k || answer.hurts === "either") : [];
  const attack = { hurts, dodgeable: Boolean(answer.dodgeable), track: answer.track ?? role.track, ...routeFrom(answer) };
  const own = general ? { heals: answer.heals, talentUse: answer.talentUse } : Object.fromEntries(INVESTIGATIVE_DOES.map(([name]) => [name, Boolean(answer[name])]));
  return { ...role, ...attack, ...own };
}

/**
 * Asks what an ability does in the rules: the tracks its attacks hurt, the
 * track it heals, whether its hits can be dodged, what its Talent does or
 * whether its pool is the hero's Corruption. Kept as the item's role; any
 * ability, printed or the hero's own, plays the part it is given here.
 * @param {any} item
 */
export async function editRole(item) {
  const role = storedRole(item, MODULE_ID);
  const general = item.type === "generalAbility";
  const head = boardHead({ name: item.name, who: item.parent?.name ?? "", category: groupOf(item) });
  const answer = await /** @type {any} */ (foundry.applications.api.DialogV2).input({
    window: { title: t("Does.Title", { name: item.name }) },
    classes: ["sots-extras", "sots-roll-dialog", "sots-board"],
    position: opensAt("form"),
    content: `${head}${doesForm(role, general)}<p class="hint">${esc(t("Does.Hint"))}</p>`,
    render: (/** @type {Event} */ _event, /** @type {any} */ dialog) => {
      // the track is asked for once its points wear one down
      const wracks = dialog.element.querySelector("[name=wracks]");
      wracks?.addEventListener("change", () => {
        dialog.element.querySelector("[data-track-pick]").hidden = !role.choose && !wracks.checked;
      });
    },
  });
  if (answer) await item.update({ [`flags.${MODULE_ID}.role`]: roleSaid(role, general, answer) });
}
