/** Weaving a ward. */
import { words, esc } from "../text.mjs";
import { int } from "../numbers.mjs";
import { rulesValues } from "./rules.mjs";
import { getTable } from "./table-store.mjs";
import { MODULE_ID } from "../sheet/pack.mjs";
import { combatantOf, fight, bandNames } from "./field.mjs";
import { payerOf } from "./ranks.mjs";
import { faceOf, boardHead, whoField } from "../sheet/board-parts.mjs";
import { bandBetween } from "./fight-math.mjs";
import { heroesHere } from "../party.mjs";
import { peopleIn } from "../adventure/who.mjs";
import { gmHere, relay } from "../relay.mjs";
import { ask } from "../sheet/ask.mjs";
import { holdControl, isOpen } from "../locks.mjs";
import { sync, change as noteChange, tell } from "./undo.mjs";
import { spentHtml } from "../sheet/bought.mjs";

/** @typedef {import("./wards.mjs").Near} Near */
/** @typedef {import("./wards.mjs").Ward} Ward */
/** @typedef {import("./wards.mjs").Weave} Weave */

const t = words("Ward");

const locks = words("Lock.Why");

/** The ability whose points weave a ward. */
const LORE = "forgotten-lore";

export const FLAG = "wards";

/** @returns {Weave[]} */
const weaves = () =>
  int(rulesValues().wardDivisor) > 1 ? getTable("wards").map((r, i) => ({ points: i + 1, uses: int(r.uses), band: int(r.band), most: int(r.most) })).filter((w) => w.uses > 0) : [];

/** @returns {Partial<Record<string, Ward>>} */
export const kept = (/** @type {any} */ actor) => actor?.getFlag(MODULE_ID, FLAG) ?? {};

/** Everyone who has woven a ward that may still stand: in the world, on its active scene, or in the fight. */
export const wovers = () => {
  const { actors, scenes, combat } = /** @type {any} */ (game);
  const all = [...(actors?.contents ?? []), ...(scenes?.active?.tokens.contents ?? []).map((/** @type {any} */ x) => x.actor), ...(combat?.combatants.contents ?? []).map((/** @type {any} */ c) => c.actor)];
  return new Set(/** @type {any[]} */ (all.filter((a) => a && Object.keys(kept(a)).length > 0)));
};

/** What someone goes by at the table now: their name in the fight, or their own. */
export const nameNow = (/** @type {any} */ actor) => String(combatantOf(actor)?.name ?? actor?.name ?? "");

/** A hero's ability that weaves wards, while it has points and the rules have wards. */
export const loreOf = (/** @type {any} */ actor) => (weaves().length ? payerOf(actor, LORE) : null);

/**
 * Everyone a ward could be woven over, whoever weaves it first: those in the
 * fight as far off as its ranges say, or with no fight on those in the scene.
 * @param {any} actor who weaves it
 * @returns {Near[]}
 */
function near(actor) {
  const c = combatantOf(actor);
  const face = (/** @type {any} */ who, /** @type {any} */ a, at = 0) => ({ ...faceOf(who), id: String(a.uuid), at, ours: a.type === "pc" });
  const ranges = c && fight().getFlag(MODULE_ID, "field")?.ranges;
  const all = c
    ? fight().turns.filter((/** @type {any} */ x) => x.actor && x.visible && !x.isDefeated).map((/** @type {any} */ x) => face(x, x.actor, x.id === c.id ? 0 : int(bandBetween(ranges, c.id, x.id))))
    : [actor, ...heroesHere()].map((a) => face(a, a)).concat(peopleIn(game.scenes?.active, Boolean(game.user?.isGM)).flatMap((p) => p.tokens.filter((x) => x.actor).map((x) => face(x, x.actor))));
  return [...new Map(/** @type {Near[]} */ (all).map((p) => [p.id, p])).values()];
}

/**
 * Asks how many points a hero weaves a ward with, and over whom.
 * @param {any} actor the hero
 * @param {number} [points] how many the window opens on, as far as the hero has them
 */
export async function weaveWard(actor, points = 0) {
  const lore = loreOf(actor);
  if (!lore) return;
  if (!game.user?.isGM && !gmHere()) {
    void ui.notifications?.warn(game.i18n?.localize("SOTS-EXTRAS.Relay.NoGM") ?? "", { console: false });
    return;
  }
  const offered = weaves().filter((w) => w.points <= int(lore.system.pool));
  if (!offered.length) return;
  const open = offered.findLast((w) => w.points <= points);
  const names = bandNames();
  const people = near(actor).map((p) => ({ ...p, note: p.at ? names[p.at - 1] ?? "" : "", data: `data-at="${p.at}" data-ours="${p.ours ? 1 : ""}"` }));
  const says = (/** @type {Weave} */ w) => t(w.most === 1 ? "One" : "All", { points: w.points, uses: w.uses, range: names[w.band - 1] ? ` (${names[w.band - 1]})` : "" });
  const answers = /** @type {any} */ (await ask(
    t("Title", { name: nameNow(actor) }),
    `${boardHead({ name: t("Title", { name: nameNow(actor) }), category: lore.system.categoryId })}<div class="form-group"><label>${esc(t("Points", { name: lore.name }))}</label><select name="points">${offered.map((w) => `<option value="${w.points}" data-band="${w.band}" data-most="${w.most}">${esc(says(w))}</option>`).join("")}</select></div>${people.some((p) => p.at) ? "" : `<p class="hint">${esc(t("NoRanges"))}</p>`}${whoField(t("Who"), people)}`,
    t("Weave"),
    {},
    { cls: "sots-ward-dialog", many: ["who"], follow: reach, typed: open ? { points: String(open.points) } : {} },
  ));
  const got = answers && { points: int(answers.points), who: answers.who };
  if (!got?.who.length || int(lore.system.pool) < got.points) return;
  // the GM's client takes the points as it weaves the ward: one line, one Undo
  await change({ kind: "weave", by: String(actor.uuid), points: got.points, who: got.who, ...(game.user?.isGM ? { far: got.who.filter((/** @type {string} */ id) => !inReach(people.find((p) => p.id === id), weaves().find((w) => w.points === got.points))) } : {}) });
}

/** Whether a ward of these points reaches someone. */
const inReach = (/** @type {{at: number}|undefined} */ person, /** @type {Weave|undefined} */ weave) => Boolean(person && weave) && (!weave?.band || int(person?.at) <= weave.band);

/**
 * Keeps the dialog's boxes to those the points reach, and to as many as they cover.
 * @param {HTMLElement} element
 */
function reach(element) {
  const points = /** @type {HTMLSelectElement|null} */ (element.querySelector("[name=points]"));
  const boxes = /** @type {HTMLInputElement[]} */ ([...element.querySelectorAll("[name=who]")]);
  const fit = (/** @type {HTMLInputElement|null} */ last, /** @type {boolean} */ fresh) => {
    const { band, most } = points?.selectedOptions.item(0)?.dataset ?? {};
    for (const box of boxes) {
      const far = int(band) > 0 && int(box.dataset.at) > int(band);
      const label = /** @type {HTMLElement} */ (box.closest("label"));
      holdControl(label, far ? locks("far") : "");
      if (fresh) box.checked = Boolean(box.dataset.ours);
      if (far && !isOpen(label.closest("[data-lock]"))) box.checked = false;
    }
    // too many for the points: the one just ticked stays, then the first
    const on = boxes.filter((b) => b.checked).sort((a, b) => Number(b === last) - Number(a === last));
    if (int(most)) for (const box of on.slice(int(most))) box.checked = false;
  };
  points?.addEventListener("change", () => {
    fit(null, true);
  });
  for (const box of boxes) {
    box.addEventListener("change", () => {
      fit(box, false);
    });
  }
  fit(null, true);
}

/**
 * Weaves a ward or sets the uses one has left, here or on the GM's client.
 * @param {{kind: "weave", by: string, points: number, who: string[], far?: string[]}|{kind: "left", id: string, n: number}} data
 */
export async function change(data) {
  if (game.user?.isGM) await write(data);
  else await relay("ward", data);
}

/**
 * @param {any} data
 */
export async function write(data) {
  if (data.kind === "left") {
    const holder = [...wovers()].find((a) => kept(a)[data.id]);
    await holder?.update({ [`flags.${MODULE_ID}.${FLAG}.${data.id}.left`]: Math.max(0, int(data.n)) });
    return;
  }
  const weave = weaves().find((w) => w.points === int(data.points));
  const actor = sync(String(data.by));
  const lore = loreOf(actor);
  if (!weave || !lore || int(lore.system.pool) < weave.points) return;
  const asked = new Set(Array.isArray(data.who) ? data.who.map(String) : []);
  // out of reach, and chosen by the GM's own hand
  const far = new Set(data.far ?? []);
  const over = near(actor).filter((p) => asked.has(p.id) && (inReach(p, weave) || far.has(p.id))).slice(0, weave.most || undefined);
  const byHand = over.filter((p) => far.has(p.id)).map((p) => p.name).join(", ");
  if (!over.length) return;
  const ward = { by: nameNow(actor), left: weave.uses, who: over.map((p) => p.id) };
  const changes = [
    ...(await noteChange(lore, { "system.pool": int(lore.system.pool) - weave.points })),
    ...(await noteChange(actor, { [`flags.${MODULE_ID}.${FLAG}.${foundry.utils.randomID()}`]: ward })),
  ];
  await tell(actor, `<p>${esc(t("Woven", { name: nameNow(actor), who: over.map((p) => p.name).join(", "), uses: weave.uses }))}</p>${byHand ? `<p>${esc(words("Lock")("How", { what: byHand }))}</p>` : ""}${spentHtml(lore, weave.points)}`, { changes, whole: true });
}
