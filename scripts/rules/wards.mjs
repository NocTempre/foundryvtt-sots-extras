/**
 * Protective wards: points of Forgotten Lore weave one over whoever the hero
 * chooses, near enough for the points spent, with a number of uses they
 * share. A use divides one hit, after Armor or Grit; the hurt one draws on it
 * from the damage's own card, once they have seen what it does. Where no ward
 * covers them, a hero with the Flashback Talent, or one Prophecy point for it,
 * may test Preparedness to have had one woven before. Kept on the combat, so a
 * ward ends with the fight. Offered once the wards table and the divisor are
 * set.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { abilityKey } from "../sheet/abilities.mjs";
import { gmHere, onRelay, relay } from "../relay.mjs";
import { bandBetween } from "./fight-math.mjs";
import { askedFor, bandNames, combatantOf, fight } from "./field.mjs";
import { boardHead, faceOf, whoField } from "../sheet/board-parts.mjs";
import { ask, spendInvestigative } from "../sheet/rolls.mjs";
import { spentHtml } from "../sheet/buy.mjs";
import { putOn } from "./effects.mjs";
import { followTest, onFollowed } from "./follow.mjs";
import { change as noteChange, tell } from "./undo.mjs";
import { rulesValues } from "./rules.mjs";
import { getTable } from "./table-store.mjs";
import { onCard, onPress } from "../chat.mjs";
import { esc, words } from "../text.mjs";
import { int } from "../numbers.mjs";
import { abilityOf } from "../sheet/ability-groups.mjs";

const t = words("Ward");
/** The ability whose points weave a ward. */
const LORE = "forgotten-lore";
export const FLAG = "wards";
/** The effect a point of Prophecy puts on: the Talent, for a scene. */
const FLASHBACK = "flashback";

/** @typedef {{by: string, left: number, who: string[]}} Ward by: the name of who wove it; who: the combatants it covers */
/** @typedef {{points: number, uses: number, band: number, most: number}} Weave what so many points give: the farthest band, 0 for any, and the most people, 0 for everyone */

/** @returns {Weave[]} */
const weaves = () =>
  int(rulesValues().wardDivisor) > 1 ? getTable("wards").map((r, i) => ({ points: i + 1, uses: int(r.uses), band: int(r.band), most: int(r.most) })).filter((w) => w.uses > 0) : [];

/** @returns {Record<string, Ward>} */
const kept = (/** @type {any} */ combat) => combat?.getFlag(MODULE_ID, FLAG) ?? {};

/**
 * The ward a target may draw on now, or null.
 * @param {any} actor
 * @returns {(Ward & {id: string})|null}
 */
export function wardOver(actor) {
  const c = combatantOf(actor);
  return c && int(rulesValues().wardDivisor) > 1 ? (wardsOf(fight(), c)[0] ?? null) : null;
}

/**
 * The wards with uses left that cover a combatant.
 * @param {any} combat
 * @param {any} c
 * @returns {(Ward & {id: string})[]}
 */
export const wardsOf = (combat, c) =>
  Object.entries(kept(combat))
    .filter(([, w]) => int(w?.left) > 0 && w.who?.includes(c.id))
    .map(([id, w]) => ({ id, ...w }));

/** Whether a hero has the Flashback Talent: by rank, or for a scene. */
export const hasFlashback = (/** @type {any} */ actor) => {
  const rank = rulesValues().talentRank;
  return (typeof rank === "number" && int(abilityOf(actor, "preparedness")?.system.rating) >= rank) || Boolean(actor?.statuses.has(`sots-${FLASHBACK}`));
};
/** The heroes in the fight who could weave a ward now. */
const weavers = () => /** @type {any[]} */ (fight()?.combatants.filter((/** @type {any} */ c) => c.actor?.type === "pc" && loreOf(c.actor)) ?? []);

/**
 * The heroes this seat plays who can say a ward was up already: by their
 * Talent, by a point spent for it this scene, or for a point of Prophecy.
 * @returns {{c: any, test: any, pays: any}[]} pays: the ability whose point it takes, null for none
 */
function foreseers() {
  if (typeof rulesValues().talentRank !== "number" || !weavers().length) return [];
  return fight().combatants.filter((/** @type {any} */ c) => c.actor?.type === "pc" && c.actor.isOwner && !c.isDefeated).map((/** @type {any} */ c) => {
    const test = abilityOf(c.actor, "preparedness");
    const has = hasFlashback(c.actor);
    const prophecy = abilityOf(c.actor, "prophecy");
    return { c, test, pays: has ? null : prophecy, may: Boolean(test) && (has || int(prophecy?.system.pool) > 0) };
  }).filter((/** @type {any} */ x) => x.may);
}

/** The button on a hit that no ward covers, for a seat that could have had one woven. */
export const flashbackButton = () => (gmHere() && foreseers().length ? ` <button type="button" data-sots-foresaw data-board>${esc(t("Foresaw"))}</button>` : "");

/** Asks who saw it coming and who wove the ward, and rolls the Preparedness test. */
async function foresee() {
  const who = foreseers();
  const lore = weavers();
  if (!who.length || !lore.length) return;
  const pick = (/** @type {string} */ label, /** @type {string} */ name, /** @type {{id: string, label: string}[]} */ all) => `<div class="form-group"><label>${esc(label)}</label><select name="${name}">${all.map((o) => `<option value="${esc(o.id)}">${esc(o.label)}</option>`).join("")}</select></div>`;
  const got = await ask(t("Foresaw"), `${boardHead({ name: t("Foresaw") })}${pick(t("ForesawBy"), "by", who.map(({ c, pays }) => ({ id: String(c.id), label: pays ? t("ForPoint", { name: c.name, ability: pays.name }) : String(c.name) })))}${pick(t("WovenBy"), "lore", lore.map((c) => ({ id: String(c.id), label: String(c.name) })))}<div class="form-group"><label>${esc(t("Difficulty"))}</label><input type="number" name="n" min="0" step="1" required></div><p class="hint">${esc(t("DifficultyHint"))}</p>`, t("ForesawTest"));
  const by = who.find(({ c }) => c.id === got?.by);
  if (!got || !by || got.n === "") return;
  if (by.pays) {
    const had = int(by.pays.system.pool);
    await spendInvestigative(by.pays, { board: false });
    if (int(by.pays.system.pool) >= had) return;
    await putOn(by.c.actor, { id: FLASHBACK, name: t("Flashback"), icon: "icons/svg/clockwork.svg", stat: "note", how: "add", n: null, lasts: "scene" }, { ability: "prophecy" });
  }
  await followTest(by.test, int(got.n), { kind: "foresaw", lore: got.lore, by: by.c.id });
}

/** What a ward leaves of a hit that already went through Armor or Grit. */
export const warded = (/** @type {number} */ n) => Math.floor(n / Math.max(1, int(rulesValues().wardDivisor)));

/** A hero's ability that weaves wards, while it has points and the rules have wards. */
export const loreOf = (/** @type {any} */ actor) => (weaves().length ? (actor?.items?.find((/** @type {any} */ i) => i.type === "investigativeAbility" && abilityKey(i, MODULE_ID) === LORE && int(i.system.pool) > 0) ?? null) : null);

/**
 * Asks how many points a hero weaves a ward with, and over whom.
 * @param {any} c the hero's combatant
 */
export async function weaveWard(c) {
  const combat = fight();
  const lore = loreOf(c?.actor);
  if (!combat || !lore) return;
  if (!game.user?.isGM && !gmHere()) return void ui.notifications?.warn(game.i18n?.localize("SOTS-EXTRAS.Relay.NoGM") ?? "");
  const offered = weaves().filter((w) => w.points <= int(lore.system.pool));
  if (!offered.length) return;
  const names = bandNames();
  const people = combat.turns.filter((/** @type {any} */ x) => x.visible && !x.isDefeated).map((/** @type {any} */ x) => ({ ...faceOf(x), at: x.id === c.id ? 0 : int(bandBetween(combat.getFlag(MODULE_ID, "field")?.ranges, c.id, x.id)), ours: x.actor?.type === "pc" })).map((/** @type {any} */ p) => ({ ...p, note: p.at ? names[p.at - 1] ?? "" : "", data: `data-at="${p.at}" data-ours="${p.ours ? 1 : ""}"` }));
  const says = (/** @type {Weave} */ w) => t(w.most === 1 ? "One" : "All", { points: w.points, uses: w.uses, range: names[w.band - 1] ?? "" });
  const answers = /** @type {any} */ (await ask(
    t("Title", { name: c.name }),
    `${boardHead({ name: t("Title", { name: c.name }), category: lore.system.categoryId })}<div class="form-group"><label>${esc(t("Points", { name: lore.name }))}</label><select name="points">${offered.map((w) => `<option value="${w.points}" data-band="${w.band}" data-most="${w.most}">${esc(says(w))}</option>`).join("")}</select></div>${whoField(t("Who"), people)}`,
    t("Weave"),
    {},
    { cls: "sots-ward-dialog", many: ["who"], follow: reach },
  ));
  const got = answers && { points: int(answers.points), who: answers.who };
  if (!got?.who.length || int(lore.system.pool) < got.points) return;
  // the GM's client takes the points as it weaves the ward: one line, one Undo
  await change({ kind: "weave", by: String(c.id), points: got.points, who: got.who });
}

/**
 * Keeps the dialog's boxes to those the points reach, and to as many as they cover.
 * @param {HTMLElement} element
 */
function reach(element) {
  const points = /** @type {HTMLSelectElement|null} */ (element.querySelector("[name=points]"));
  const boxes = /** @type {HTMLInputElement[]} */ ([...element.querySelectorAll("[name=who]")]);
  const fit = (/** @type {HTMLInputElement|null} */ last, /** @type {boolean} */ fresh) => {
    const { band, most } = points?.selectedOptions[0]?.dataset ?? {};
    for (const box of boxes) {
      box.disabled = int(band) > 0 && int(box.dataset.at) > int(band);
      if (fresh) box.checked = Boolean(box.dataset.ours);
      if (box.disabled) box.checked = false;
    }
    // too many for the points: the one just ticked stays, then the first
    const on = boxes.filter((b) => b.checked).sort((a, b) => Number(b === last) - Number(a === last));
    if (int(most)) for (const box of on.slice(int(most))) box.checked = false;
  };
  points?.addEventListener("change", () => fit(null, true));
  for (const box of boxes) box.addEventListener("change", () => fit(box, false));
  fit(null, true);
}

/**
 * Weaves a ward or sets the uses one has left, here or on the GM's client.
 * @param {{kind: "weave", by: string, points: number, who: string[]}|{kind: "left", id: string, n: number}} data
 */
export async function change(data) {
  const combat = fight();
  if (!combat) return;
  if (game.user?.isGM) return write(combat, data);
  await relay("ward", { ...data, combat: combat.id });
}

/**
 * @param {any} combat
 * @param {any} data
 */
async function write(combat, data) {
  if (data.kind === "left") {
    if (kept(combat)[data.id]) await combat.setFlag(MODULE_ID, FLAG, { [data.id]: { left: Math.max(0, int(data.n)) } });
    return;
  }
  const weave = weaves().find((w) => w.points === int(data.points));
  const by = combat.combatants.get(String(data.by));
  const ranges = combat.getFlag(MODULE_ID, "field")?.ranges;
  const who = (Array.isArray(data.who) ? data.who.map(String) : []).filter((/** @type {string} */ id) => combat.combatants.has(id) && (!weave?.band || bandBetween(ranges, by?.id, id) <= weave.band)).slice(0, weave?.most || undefined);
  if (!weave || !by || !who.length) return;
  const lore = loreOf(by.actor);
  if (!lore || int(lore.system.pool) < weave.points) return;
  const ward = { by: String(by.name), left: weave.uses, who };
  const changes = [
    ...(await noteChange(lore, { "system.pool": int(lore.system.pool) - weave.points })),
    ...(await noteChange(combat, { [`flags.${MODULE_ID}.${FLAG}.${foundry.utils.randomID()}`]: ward })),
  ];
  await tell(by.actor, `<p>${esc(t("Woven", { name: by.name, who: who.map((/** @type {string} */ id) => combat.combatants.get(id).name).join(", "), uses: weave.uses }))}</p>${spentHtml(lore, weave.points)}`, { changes, whole: true });
}

/**
 * Draws on a ward once, or gives a use back; on the GM's client.
 * @param {string} id
 * @param {number} by how many uses it gains, -1 for one drawn
 */
export async function drawOn(id, by) {
  const combat = fight();
  const ward = kept(combat)[id];
  if (ward) await write(combat, { kind: "left", id, n: int(ward.left) + by });
}

export function registerWards() {
  // the ward is whoever's Forgotten Lore pays for it to weave, who may be another player's hero
  onFollowed("foresaw", ({ lore, by }, { passed }) => {
    const c = fight()?.combatants.get(String(lore));
    const seer = fight()?.combatants.get(String(by));
    if (!passed || !c) return;
    return tell(seer?.actor, `<p>${esc(t("Was", { seer: seer?.name ?? "", name: c.name }))}</p>`, { flags: { foresaw: { lore: c.id } } });
  });
  onCard((message, html) => {
    const c = fight()?.combatants.get(String(message.getFlag(MODULE_ID, "foresaw")?.lore));
    if (c?.isOwner) html.querySelector(".sots-band-card")?.insertAdjacentHTML("beforeend", `<button type="button" data-sots-weave="${esc(c.id)}" data-board>${esc(t("Button"))}</button>`);
  });
  onPress("[data-sots-foresaw], [data-sots-weave]", (pressed) => {
    const button = /** @type {HTMLElement|null} */ (pressed.closest("[data-sots-foresaw], [data-sots-weave]"));
    if (!button) return;
    if (button.dataset.sotsWeave) void weaveWard(fight()?.combatants.get(button.dataset.sotsWeave));
    else void foresee();
  });
  onRelay("ward", (/** @type {any} */ data, /** @type {string} */ userId) => {
    // a player weaves with their own hero; the uses left are the GM's to set
    const combat = askedFor(data, String(data?.by), userId);
    if (!combat || data?.kind !== "weave") return;
    return write(combat, data);
  });
}
