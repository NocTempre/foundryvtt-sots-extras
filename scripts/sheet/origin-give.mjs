/**
 * An origin dropped on a hero. A hero not begun yet, and any Profession, takes
 * it at once. An Ancestry dropped on a hero in play asks: whether the hero
 * begins with it, in the Profession's place, or turned into it in play. Then
 * the Profession stays, and Investigative ranks may move, all of them placed
 * again before it is given. That is the GM's to allow: a player gives an own
 * hero an Ancestry only while the hero is made.
 */
import { boardHead } from "./board-parts.mjs";
import { abilityGroups, abilityOf, groupColor, groupOf, placeOf } from "./ability-groups.mjs";
import { ability } from "./abilities.mjs";
import { advanced, professionOf, started } from "./hero-build.mjs";
import { iconHtml } from "./icons.mjs";
import { CIRCLES } from "./layout.mjs";
import { changeInto, giveOrigin, linkName, originOf } from "./origin.mjs";
import { MODULE_ID } from "./pack.mjs";
import { ask } from "./rolls.mjs";
import { stackHtml } from "./stack.mjs";
import { temporaryOf } from "./temporary.mjs";
import { paletteColor, paletteIcon } from "../rules/table-store.mjs";
import { int } from "../numbers.mjs";
import { esc, words } from "../text.mjs";

const t = words("Give");
const RANK = "rank.";

/** Where an ability stands on the sheet; one the table does not name comes last. */
const sheetPlace = (/** @type {any} */ i) => placeOf(String(i.getFlag(MODULE_ID, "key") ?? ""))?.sort ?? Infinity;

/** The Investigative abilities ranks may move between: the Ancestry's own, which is new, then those with ranks and those it opens. */
function movable(/** @type {any} */ actor, /** @type {any} */ def) {
  const links = /** @type {string[]} */ (def.system.abilities);
  const opened = links.filter((x) => ability(x)).map((x) => abilityOf(actor, x)).filter(Boolean);
  const ranked = actor.items.filter((/** @type {any} */ i) => i.type === "investigativeAbility" && !temporaryOf(i) && i.system.rating > 0).sort((/** @type {any} */ a, /** @type {any} */ b) => sheetPlace(a) - sheetPlace(b));
  const own = links.find((x) => !ability(x));
  const had = own && ranked.find((/** @type {any} */ i) => i.getFlag(MODULE_ID, "source") === own);
  const never = new Set(def.system.forbidden);
  const barred = (/** @type {any} */ i) => never.has(String(i.getFlag(MODULE_ID, "key") ?? ""));
  // what has to go stands first, then what may
  const items = /** @type {any[]} */ ([...new Set([...(had ? [had] : []), ...ranked.filter(barred), ...ranked, ...opened])]);
  return [
    ...(own && !had ? [{ id: "", name: linkName(own), group: "Sorcerer", color: paletteColor("ancestry"), rating: 0, barred: false }] : []),
    ...items.map((i) => ({ id: String(i.id), name: String(i.name), group: groupOf(i), color: groupColor(groupOf(i)), rating: int(i.system.rating), barred: barred(i) })),
  ];
}

/**
 * Gives a hero an origin dropped on the sheet.
 * @param {any} actor
 * @param {any} def
 */
export async function dropOrigin(actor, def) {
  if (def.system.kind !== "ancestry" || !started(actor)) {
    await giveOrigin(actor, def, { fresh: !advanced(actor) });
    return;
  }
  const gm = Boolean(game.user?.isGM);
  if (!gm && advanced(actor)) {
    ui.notifications?.warn(t("AskGm", { name: String(actor.name) }), { console: false });
    return;
  }
  const rows = movable(actor, def);
  const all = rows.reduce((n, r) => n + r.rating, 0);
  const trade = professionOf(actor);
  const way = (/** @type {string} */ id, /** @type {string} */ says, on = false) => `<label class="sots-give-way"><input type="radio" name="way" value="${id}" ${on ? "checked" : ""}><span><b>${esc(t(`Way.${id}`))}</b> ${esc(says)}</span></label>`;
  const own = linkName(def.system.abilities.find((/** @type {string} */ x) => !ability(x)) ?? def.uuid);
  const beside = trade ? "Play" : "PlayNone";
  const plays = originOf(actor)?.system.kind === "ancestry" ? "PlayInstead" : beside;
  const row = (/** @type {typeof rows[number]} */ r) => `<div class="sots-give-row" style="--sots-extras-dot: ${esc(r.color)}">${iconHtml(abilityGroups().find((g) => g.name === r.group)?.icon ?? paletteIcon("ancestry"))}<b>${esc(r.name)}</b>${r.barred ? `<small>${esc(t("Barred", { n: r.rating }))}</small>` : ""}${stackHtml({ name: r.name, label: t("Ranks", { name: r.name }), value: r.barred ? 0 : r.rating, max: r.barred ? 0 : CIRCLES.investigative, input: `name="${RANK}${esc(r.id)}"`, pile: "disabled" })}</div>`;
  const got = await ask(t("Title"), `${boardHead({ name: def.name, who: trade ? t("Who", { name: actor.name, trade }) : actor.name, icon: paletteIcon("ancestry"), color: paletteColor("ancestry") })}
    <div style="--sots-extras-dot: ${esc(paletteColor("ancestry"))}">${way("begin", t("Begin"), !gm)}${gm ? `${way("play", t(plays, { name: actor.name, trade, own }), true)}
    <fieldset class="sots-give-ranks" data-endless><legend>${esc(t("Move"))}</legend><p aria-live="polite" data-left></p>${rows.map(row).join("")}</fieldset>` : ""}</div>`, t("Give"), {}, {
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
  if (got.way === "begin") await giveOrigin(actor, def, { fresh: !advanced(actor) });
  else await changeInto(actor, def, Object.fromEntries(rows.map((r) => [r.id, int(got[`${RANK}${r.id}`])])));
}
