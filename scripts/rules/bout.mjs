/**
 * A friendly bout: a fight the GM ticks as one, over the tracker. Nobody in it
 * is marked defeated and no foe gives Refresh tokens. As it ends, a window
 * lists the General points each hero spent in it, for the GM to give back once
 * (PBoS p. 138). What each hero had as it began is kept on the fight.
 */
import { boardHead } from "../sheet/board-parts.mjs";
import { itemColor } from "../sheet/ability-groups.mjs";
import { ask } from "../sheet/ask.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { pipsHtml } from "../sheet/pips.mjs";
import { stackHtml } from "../sheet/stack.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { WIDTHS } from "../window-size.mjs";
import { int } from "../numbers.mjs";
import { esc, listOf, words } from "../text.mjs";
import { paletteColor, paletteIcon } from "./table-store.mjs";
import { change, sync, tell } from "./undo.mjs";

/** @typedef {{item: string, pool: number}} Had an ability by uuid, and the points it had */

/** The fight's flags: whether it is friendly, and what the heroes had. */
const FRIENDLY = "friendly";
const HAD = "had";

const t = words("Bout");

/** Whether a fight is a friendly bout. */
export const isBout = (/** @type {any} */ combat) => combat?.getFlag(MODULE_ID, FRIENDLY) === true;

/** A hero's General abilities, without Health and Morale. */
const generalOf = (/** @type {any} */ actor) => actor.items.filter((/** @type {any} */ i) => i.type === "generalAbility" && !i.system.linkToResource);

/** Notes what the heroes in it have, those noted already left as they were. */
const note = (/** @type {any} */ combat) => inTurn(combat, async () => {
  if (!game.combats?.has(combat.id) || !isBout(combat) || !combat.started) return;
  const had = /** @type {Had[]} */ (combat.getFlag(MODULE_ID, HAD) ?? []);
  const known = new Set(had.map((x) => x.item));
  const heroes = new Set(combat.combatants.map((/** @type {any} */ c) => c.actor).filter((/** @type {any} */ a) => a?.type === "pc"));
  const more = [...heroes].flatMap((a) => generalOf(a).map((/** @type {any} */ i) => ({ item: String(i.uuid), pool: int(i.system.pool) }))).filter((x) => !known.has(x.item));
  if (more.length) await combat.setFlag(MODULE_ID, HAD, [...had, ...more]);
});

/** Ticks a fight as friendly, or takes the tick off with what was noted for it. */
async function setBout(/** @type {any} */ combat, /** @type {boolean} */ on) {
  await combat.update({ [`flags.${MODULE_ID}`]: { [FRIENDLY]: on, ...(on ? {} : { [HAD]: [] }) } });
  if (on) await note(combat);
}

/** The fight's setup over the tracker takes the tick. */
function field(/** @type {any} */ app, /** @type {HTMLElement} */ element) {
  element.querySelector(".sots-fight-bout")?.remove();
  const combat = app.viewed;
  if (!game.user?.isGM || !combat) return;
  const label = document.createElement("label");
  label.className = "sots-extras sots-fight-range sots-fight-bout";
  label.innerHTML = `<input type="checkbox" ${isBout(combat) ? "checked" : ""}> ${esc(t("Field"))}`;
  label.querySelector("input")?.addEventListener("change", (event) => {
    void setBout(combat, /** @type {HTMLInputElement} */ (event.target).checked);
  });
  const head = element.querySelector(".sots-extras-fight-head");
  if (head) head.after(label);
  else element.prepend(label);
}

const giveSays = (/** @type {number} */ n) => t(n === 1 ? "GiveOne" : "Give", { n });

/** The bout is over: the points spent in it are the GM's to give back. */
async function settle(/** @type {any} */ combat) {
  const rows = /** @type {Had[]} */ (combat.getFlag(MODULE_ID, HAD) ?? [])
    .map((x) => ({ ...x, on: sync(x.item) }))
    .map((x) => ({ ...x, spent: x.pool - int(x.on?.system.pool) }))
    .filter((x) => x.on && x.spent > 0);
  if (!rows.length) return;
  const all = rows.reduce((sum, x) => sum + x.spent, 0);
  const line = (/** @type {typeof rows[number]} */ { on, spent }, /** @type {number} */ i) => {
    const [pool, rating] = [int(on.system.pool), int(on.system.rating)];
    const left = t("Left", { n: pool, of: rating });
    return `<tr><th scope="row">${esc(on.parent.name)}</th><td><b>${esc(on.name)}</b> ${pipsHtml({ rating, pool, color: itemColor(on), label: left })} <small>${esc(left)}</small></td><td style="--sots-extras-dot: ${esc(itemColor(on) || "var(--sots-extras-ink)")}">${stackHtml({ name: `${on.parent.name}, ${on.name}`, value: spent, max: spent, input: `name="n${i}"`, pile: "disabled" })}</td></tr>`;
  };
  const got = await ask(
    t("Over"),
    `${boardHead({ name: t("Over"), who: String(combat.name || ""), color: paletteColor("refresh"), icon: paletteIcon("refresh") })}<table class="sots-per-hero"><thead><tr><th>${esc(t("Hero"))}</th><th>${esc(t("Spent"))}</th><th>${esc(t("Back"))}</th></tr></thead><tbody>${rows.map(line).join("")}</tbody></table>`,
    giveSays(all),
    { leave: t("Leave") },
    { width: WIDTHS.note, follow: (form) => {
      form.addEventListener("input", () => {
        const ok = form.querySelector("button[data-action=ok]");
        const n = rows.reduce((sum, _x, i) => sum + int(new FormData(form).get(`n${i}`)), 0);
        if (ok) ok.textContent = giveSays(n);
      });
    } },
  );
  if (!got || got.leave) return;
  const changes = [];
  const said = [];
  for (const [i, { on, spent }] of rows.entries()) {
    const n = Math.min(spent, Math.max(0, int(got[`n${i}`])));
    if (!n || !sync(String(on.uuid))) continue;
    changes.push(...(await change(on, { "system.pool": int(on.system.pool) + n })));
    said.push(t("Row", { name: on.parent.name, ability: on.name, n }));
  }
  if (said.length) await tell(null, `<p>${esc(t("Did", { what: listOf(said) }))}</p>`, { changes });
}

export function registerBout() {
  Hooks.on("renderCombatTracker", field);
  // everyone Begin brings is there, or a hero comes later
  Hooks.on("updateCombat", (/** @type {any} */ combat, /** @type {any} */ changes) => {
    if (changes.flags?.[MODULE_ID]?.begun && game.users?.activeGM?.isSelf) void note(combat);
  });
  Hooks.on("createCombatant", (/** @type {any} */ c) => {
    if (game.users?.activeGM?.isSelf) void note(c.parent);
  });
  Hooks.on("deleteCombat", (/** @type {any} */ combat) => {
    if (isBout(combat) && game.users?.activeGM?.isSelf) void settle(combat);
  });
}
