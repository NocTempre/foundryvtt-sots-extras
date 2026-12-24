/**
 * An origin dropped on a hero. A hero not begun yet, and any Profession, takes
 * it at once. An Ancestry dropped on a hero in play asks: whether the hero
 * begins with it, in the Profession's place, or turned into it in play. Then
 * the Profession stays, and Investigative ranks may move, all of them placed
 * again before it is given.
 */
import { boardHead } from "./board-parts.mjs";
import { abilityGroups, abilityOf, groupColor, groupOf } from "./ability-groups.mjs";
import { ability } from "./abilities.mjs";
import { professionOf, started } from "./hero-build.mjs";
import { iconHtml } from "./icons.mjs";
import { CIRCLES } from "./layout.mjs";
import { changeInto, giveOrigin, linkName } from "./origin.mjs";
import { MODULE_ID } from "./pack.mjs";
import { ask } from "./rolls.mjs";
import { stackHtml } from "./stack.mjs";
import { temporaryOf } from "./temporary.mjs";
import { paletteColor } from "../rules/table-store.mjs";
import { int } from "../numbers.mjs";
import { esc, words } from "../text.mjs";

const t = words("Give");
const RANK = "rank.";
/** The icon of an Ancestry, whose group the table of the groups does not have. */
const ICON = "pentacle";

/** The Investigative abilities ranks may move between: the Ancestry's own, which is new, then those it opens and those with ranks. */
function movable(/** @type {any} */ actor, /** @type {any} */ def) {
  const links = /** @type {string[]} */ (def.system.abilities);
  const opened = links.filter((x) => ability(x)).map((x) => abilityOf(actor, x)).filter(Boolean);
  const ranked = actor.items.filter((/** @type {any} */ i) => i.type === "investigativeAbility" && !temporaryOf(i) && i.system.rating > 0);
  const own = links.find((x) => !ability(x));
  const had = own && ranked.find((/** @type {any} */ i) => i.getFlag(MODULE_ID, "source") === own);
  const items = /** @type {any[]} */ ([...new Set([...(had ? [had] : []), ...opened, ...ranked])]);
  const never = new Set(def.system.forbidden);
  return [
    ...(own && !had ? [{ id: "", name: linkName(own), group: "Sorcerer", color: paletteColor("ancestry"), rating: 0, barred: false }] : []),
    ...items.map((i) => ({ id: String(i.id), name: String(i.name), group: groupOf(i), color: groupColor(groupOf(i)), rating: int(i.system.rating), barred: never.has(String(i.getFlag(MODULE_ID, "key") ?? "")) })),
  ];
}

/**
 * Gives a hero an origin dropped on the sheet.
 * @param {any} actor
 * @param {any} def
 */
export async function dropOrigin(actor, def) {
  if (def.system.kind !== "ancestry" || !started(actor)) {
    await giveOrigin(actor, def);
    return;
  }
  const rows = movable(actor, def);
  const all = rows.reduce((n, r) => n + r.rating, 0);
  const trade = professionOf(actor);
  const way = (/** @type {string} */ id, /** @type {string} */ says, on = false) => `<label class="sots-give-way"><input type="radio" name="way" value="${id}" ${on ? "checked" : ""}><span><b>${esc(t(`Way.${id}`))}</b> ${esc(says)}</span></label>`;
  const own = rows[0] && !rows[0].id ? rows[0].name : "";
  const row = (/** @type {typeof rows[number]} */ r) => `<div class="sots-give-row" style="--sots-extras-dot: ${esc(r.color)}">${iconHtml(abilityGroups().find((g) => g.name === r.group)?.icon ?? ICON)}<b>${esc(r.name)}</b>${r.barred ? `<small>${esc(t("Barred", { n: r.rating }))}</small>` : ""}${stackHtml({ name: r.name, label: t("Ranks", { name: r.name }), value: r.barred ? 0 : r.rating, max: r.barred ? 0 : CIRCLES.investigative, input: `name="${RANK}${esc(r.id)}"`, pile: "disabled" })}</div>`;
  const got = await ask(t("Title"), `${boardHead({ name: def.name, who: trade ? t("Who", { name: actor.name, trade }) : actor.name, icon: ICON, color: paletteColor("ancestry") })}
    <div style="--sots-extras-dot: ${esc(paletteColor("ancestry"))}">${way("begin", t("Begin"))}${way("play", t(trade ? "Play" : "PlayNone", { name: actor.name, trade, own }), true)}
    <fieldset class="sots-give-ranks"><legend>${esc(t("Move"))}</legend><p aria-live="polite" data-left></p>${rows.map(row).join("")}</fieldset></div>`, t("Give"), {}, {
    cls: "sots-give",
    follow: (form) => {
      const step = () => {
        const play = new FormData(form).get("way") === "play";
        const fields = /** @type {HTMLInputElement[]} */ ([...form.querySelectorAll(`[name^="${RANK}"]`)]);
        const left = all - fields.reduce((n, el) => n + int(el.value), 0);
        const [ranks, says, ok] = [form.querySelector("fieldset"), form.querySelector("[data-left]"), form.querySelector("button[data-action=ok]")];
        if (ranks) ranks.hidden = !play;
        if (says) says.textContent = left < 0 ? t("Over", { n: -left }) : t("Left", { n: left });
        // ranks move, and none is made or lost
        if (ok) /** @type {HTMLButtonElement} */ (ok).disabled = play && left !== 0;
      };
      form.addEventListener("input", step);
      form.addEventListener("change", step);
      step();
    },
  });
  if (!got) return;
  if (got.way === "begin") await giveOrigin(actor, def);
  else await changeInto(actor, def, Object.fromEntries(rows.map((r) => [r.id, int(got[`${RANK}${r.id}`])])));
}
