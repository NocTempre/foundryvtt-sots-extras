/**
 * A foe spends its own points the way a hero spends an Investigative Ability:
 * one at once, or as the same window says, where the GM picks what they buy.
 * What a point is worth comes from the rules values.
 */
import { malusGives, malusOf, malusUsed, spendMalus } from "../rules/malus.mjs";
import { playersSee } from "../rules/sees.mjs";
import { paletteColor, paletteIcon } from "../rules/table-store.mjs";
import { tell } from "../rules/undo.mjs";
import { boardAsked } from "./board.mjs";
import { boardHead, pointsRow } from "./board-parts.mjs";
import { ask } from "./rolls.mjs";
import { esc, words } from "../text.mjs";

/** What the points may be spent as; an attack's own window has the bonus on its roll. */
const KINDS = /** @type {const} */ (["general", "investigative"]);

const t = words("MalusSpend");
/**
 * What some points come to, in words.
 * @param {typeof KINDS[number]} kind
 * @param {number} n
 */
const gives = (kind, n) => {
  const made = malusGives(n, kind);
  return t(`${kind}${made === 1 ? "One" : ""}`, { n: made });
};

/** Keeps what each choice comes to in step with the points. */
const follow = (/** @type {HTMLFormElement} */ form) => {
  const spend = /** @type {HTMLInputElement} */ (form.elements.namedItem("spend"));
  const show = () => {
    for (const kind of KINDS) {
      const name = form.querySelector(`[name=buys][value=${kind}] + .sots-buys-name`);
      if (name) name.textContent = gives(kind, Number(spend.value));
    }
  };
  spend.addEventListener("input", show);
  show();
};

/** @param {any} actor a foe this user plays */
export async function spendFoePoints(actor) {
  const pool = malusOf(actor);
  if (!pool) return;
  if (pool.value < 1) {
    void ui.notifications?.warn(game.i18n?.format("SOTS-EXTRAS.Roll.NoPoints", { name: pool.name }) ?? pool.name, { console: false });
    return;
  }
  const color = paletteColor("foe");
  const chip = (/** @type {typeof KINDS[number]} */ kind) => `<label><input type="radio" name="buys" value="${kind}" ${kind === "general" ? "checked" : ""}><span class="sots-buys-name">${esc(gives(kind, 1))}</span></label>`;
  const got = await ask(
    game.i18n?.format("SOTS-EXTRAS.Roll.SpendTitle", { name: pool.name }) ?? pool.name,
    `${boardHead({ name: pool.name, who: actor.name, color, icon: paletteIcon("foe") || "icons/svg/skull.svg" })
    + pointsRow({ name: "spend", value: 1, min: 0, max: pool.value, color })
    }<fieldset class="sots-sum sots-buys" style="--sots-extras-dot: ${esc(color)}"><legend>${esc(game.i18n?.localize("SOTS-EXTRAS.Buy.Title"))}</legend><div class="sots-buys-list">${KINDS.map(chip).join("")}</div></fieldset>`,
    game.i18n?.localize("SOTS-EXTRAS.Roll.SpendOk") ?? "",
    {},
    { board: boardAsked(), follow },
  );
  if (!got) return;
  const kind = got.buys === "investigative" ? "investigative" : "general";
  // what buys nothing stays in the pool
  const used = malusUsed(Math.min(pool.value, Number(got.spend)), kind);
  if (!used) {
    if (Number(got.spend) > 0) ui.notifications?.warn(t("TooFew", { n: got.spend, pool: pool.name }), { console: false });
    return;
  }
  const { spent, changes } = await spendMalus(actor, used);
  if (!spent) return;
  // players who may not see the points are not told of them
  await tell(actor, `<p>${t("Line", { who: `<b>${esc(actor.name)}</b>`, n: String(spent), pool: `<b>${esc(pool.name)}</b>`, gives: esc(gives(kind, spent)) })}</p>`, { changes, gm: playersSee("malus") ? "" : String(actor.name) });
}
