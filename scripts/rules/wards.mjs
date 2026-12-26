/**
 * Protective wards: points of Forgotten Lore weave one over whoever the hero
 * chooses, near enough for the points spent, with a number of uses they
 * share. A use divides one hit, after Armor or Grit; the hurt one draws on it
 * from the damage's own card, once they have seen what it does. Where no ward
 * covers them, a hero with the Flashback Talent, or one Prophecy point for it,
 * may test Preparedness to have had one woven before. A ward lasts until its
 * uses run out or the scene ends (core p. 76), in a fight or out of one, so it
 * is kept on whoever wove it. Offered once the wards table and the divisor are
 * set.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { payerOf } from "./ranks.mjs";
import { gmHere, onRelay, relay } from "../relay.mjs";
import { bandBetween } from "./fight-math.mjs";
import { bandNames, combatantOf, fight } from "./field.mjs";
import { boardHead, faceOf, whoField } from "../sheet/board-parts.mjs";
import { ask, spendInvestigative } from "../sheet/rolls.mjs";
import { spentHtml } from "../sheet/buy.mjs";
import { OVER, putOn } from "./effects.mjs";
import { heroesHere } from "../party.mjs";
import { peopleIn } from "../adventure/who.mjs";
import { followTest, onFollowed } from "./follow.mjs";
import { inTurn, removal } from "../sheet/writes.mjs";
import { change as noteChange, sync, tell } from "./undo.mjs";
import { rulesValues } from "./rules.mjs";
import { getTable } from "./table-store.mjs";
import { onCard, onPress, redrawCards } from "../chat.mjs";
import { esc, words } from "../text.mjs";
import { holdControl, isOpen } from "../locks.mjs";
import { int } from "../numbers.mjs";
import { abilityOf } from "../sheet/ability-groups.mjs";

const t = words("Ward");
const locks = words("Lock.Why");
/** The ability whose points weave a ward. */
const LORE = "forgotten-lore";
const FLAG = "wards";
/** The effect a point of Prophecy puts on: the Talent, for a scene. */
const FLASHBACK = "flashback";

/** @typedef {{by: string, left: number, who?: string[]}} Ward by: the name of who wove it; who: the uuids of the actors it covers */
/** @typedef {{points: number, uses: number, band: number, most: number}} Weave what so many points give: the farthest band, 0 for any, and the most people, 0 for everyone */

/** @returns {Weave[]} */
const weaves = () =>
  int(rulesValues().wardDivisor) > 1 ? getTable("wards").map((r, i) => ({ points: i + 1, uses: int(r.uses), band: int(r.band), most: int(r.most) })).filter((w) => w.uses > 0) : [];

/** @returns {Partial<Record<string, Ward>>} */
const kept = (/** @type {any} */ actor) => actor?.getFlag(MODULE_ID, FLAG) ?? {};

/** Everyone who has woven a ward that may still stand: in the world, on its active scene, or in the fight. */
const wovers = () => {
  const { actors, scenes, combat } = /** @type {any} */ (game);
  const all = [...(actors?.contents ?? []), ...(scenes?.active?.tokens.contents ?? []).map((/** @type {any} */ x) => x.actor), ...(combat?.combatants.contents ?? []).map((/** @type {any} */ c) => c.actor)];
  return new Set(/** @type {any[]} */ (all.filter((a) => a && Object.keys(kept(a)).length > 0)));
};

/**
 * The wards with uses left that cover someone.
 * @param {any} actor
 * @returns {(Ward & {id: string})[]}
 */
export const wardsOf = (actor) =>
  [...wovers()].flatMap((by) => Object.entries(kept(by)).flatMap(([id, w]) => (w && int(w.left) > 0 && w.who?.includes(String(actor?.uuid)) ? [{ id, ...w }] : [])));

/** The wards a target may draw on now. */
export const wardsOver = (/** @type {any} */ actor) => (int(rulesValues().wardDivisor) > 1 ? wardsOf(actor) : []);

/** Whether a hero has the Flashback Talent: by rank, or for a scene. */
export const hasFlashback = (/** @type {any} */ actor) => {
  const rank = rulesValues().talentRank;
  return (typeof rank === "number" && int(abilityOf(actor, "preparedness")?.system.rating) >= rank) || Boolean(actor?.statuses.has(`sots-${FLASHBACK}`));
};

/** What someone goes by at the table now: their name in the fight, or their own. */
const nameNow = (/** @type {any} */ actor) => String(combatantOf(actor)?.name ?? actor?.name ?? "");

/** The heroes who are here: in the fight that is on, or else in the scene. */
const heroesNow = () => /** @type {any[]} */ (fight() ? fight().combatants.filter((/** @type {any} */ c) => c.actor?.type === "pc" && !c.isDefeated).map((/** @type {any} */ c) => c.actor) : heroesHere());

/** The heroes here who could weave a ward now. */
const weavers = () => heroesNow().filter((a) => loreOf(a));

/**
 * The heroes this seat plays who can say a ward was up already: by their
 * Talent, by a point spent for it this scene, or for a point of Prophecy.
 * @returns {{actor: any, test: any, pays: any}[]} pays: the ability whose point it takes, null for none
 */
function foreseers() {
  if (typeof rulesValues().talentRank !== "number" || !weavers().length) return [];
  return heroesNow().filter((a) => a.isOwner).map((actor) => {
    const test = abilityOf(actor, "preparedness");
    const has = hasFlashback(actor);
    const prophecy = payerOf(actor, "prophecy");
    return { actor, test, pays: has ? null : prophecy, may: Boolean(test) && (has || int(prophecy?.system.pool) > 0) };
  }).filter((x) => x.may);
}

/** The button on a hit that no ward covers, for a seat that could have had one woven. */
export const flashbackButton = () => (gmHere() && foreseers().length ? ` <button type="button" data-sots-foresaw data-board>${esc(t("Foresaw"))}</button>` : "");

/** Asks who saw it coming and who wove the ward, and rolls the Preparedness test. */
async function foresee() {
  const who = foreseers();
  const lore = weavers();
  if (!who.length || !lore.length) return;
  const pick = (/** @type {string} */ label, /** @type {string} */ name, /** @type {{id: string, label: string}[]} */ all) => `<div class="form-group"><label>${esc(label)}</label><select name="${name}">${all.map((o) => `<option value="${esc(o.id)}">${esc(o.label)}</option>`).join("")}</select></div>`;
  const got = await ask(t("Foresaw"), `${boardHead({ name: t("Foresaw") })}${pick(t("ForesawBy"), "by", who.map(({ actor, pays }) => ({ id: String(actor.uuid), label: pays ? t("ForPoint", { name: nameNow(actor), ability: pays.name }) : nameNow(actor) })))}${pick(t("WovenBy"), "lore", lore.map((a) => ({ id: String(a.uuid), label: nameNow(a) })))}<div class="form-group"><label>${esc(t("Difficulty"))}</label><input type="number" name="n" min="0" step="1" required></div><p class="hint">${esc(t("DifficultyHint"))}</p>`, t("ForesawTest"));
  const by = who.find(({ actor }) => actor.uuid === got?.by);
  if (!got || !by || got.n === "") return;
  if (by.pays) {
    const had = int(by.pays.system.pool);
    await spendInvestigative(by.pays, { board: false, as: "prophecy", does: t("Flashback") });
    if (int(by.pays.system.pool) >= had) return;
    await putOn(by.actor, { id: FLASHBACK, name: t("Flashback"), icon: "icons/svg/clockwork.svg", stat: "note", how: "add", n: null, lasts: "scene" }, { ability: "prophecy" });
  }
  await followTest(by.test, int(got.n), { kind: "foresaw", lore: got.lore, by: by.actor.uuid });
}

/** What a ward leaves of a hit that already went through Armor or Grit. */
export const warded = (/** @type {number} */ n) => Math.floor(n / Math.max(1, int(rulesValues().wardDivisor)));

/** A hero's ability that weaves wards, while it has points and the rules have wards. */
export const loreOf = (/** @type {any} */ actor) => (weaves().length ? payerOf(actor, LORE) : null);

/** @typedef {{id: string, name: string, img: string, at: number, ours: boolean}} Near someone a ward could cover: id: their actor's uuid; at: the band they stand in from who weaves it, 0 where nobody set one */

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
async function write(data) {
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

/**
 * Draws on a ward once, or gives a use back; on the GM's client.
 * @param {string} id
 * @param {number} by how many uses it gains, -1 for one drawn
 * @returns {Promise<boolean>} whether it had one to give
 */
export async function drawOn(id, by) {
  const holder = [...wovers()].find((a) => kept(a)[id]);
  if (!holder) return false;
  // two hits at once draw one after the other
  return inTurn(holder, async () => {
    const left = int(kept(holder)[id]?.left) + by;
    if (left < 0) return false;
    await write({ kind: "left", id, n: left });
    return true;
  });
}

/** The scene is over, and every ward with it; on the GM's client. */
async function endWards() {
  for (const actor of wovers()) await actor.update({ [`flags.${MODULE_ID}.${FLAG}`]: removal() });
}

/** A ward was woven, drawn on or ended: the hits still to apply offer it or no longer do, and the open sheets say so. */
function wardsChanged(/** @type {any} */ _doc, /** @type {any} */ changes) {
  const flags = changes.flags?.[MODULE_ID];
  if (!flags || !Object.keys(flags).some((k) => k.replace(/^-=/u, "") === FLAG)) return;
  redrawCards();
  for (const app of /** @type {any} */ (foundry).applications.instances.values()) if (["pc", "npc"].includes(app.document?.type)) void app.render();
}

export function registerWards() {
  Hooks.on(/** @type {any} */ (OVER), (/** @type {string[]} */ lasts) => {
    if (lasts.includes("scene")) void endWards();
  });
  for (const hook of /** @type {any[]} */ (["updateActor", "updateActorDelta"])) Hooks.on(hook, wardsChanged);
  // the ward is whoever's Forgotten Lore pays for it to weave, who may be another player's hero
  onFollowed("foresaw", ({ lore, by }, { passed }) => {
    const [weaver, seer] = [sync(String(lore)), sync(String(by))];
    if (!passed || !weaver) return undefined;
    return tell(seer, `<p>${esc(t("Was", { seer: nameNow(seer), name: nameNow(weaver) }))}</p>`, { flags: { foresaw: { lore: weaver.uuid } } });
  });
  onCard((message, html) => {
    const weaver = sync(String(message.getFlag(MODULE_ID, "foresaw")?.lore ?? ""));
    if (weaver?.isOwner) html.querySelector(".sots-band-card")?.insertAdjacentHTML("beforeend", `<button type="button" data-sots-weave="${esc(weaver.uuid)}" data-board>${esc(t("Button"))}</button>`);
  });
  onPress("[data-sots-foresaw], [data-sots-weave]", (pressed) => {
    const button = /** @type {HTMLElement|null} */ (pressed.closest("[data-sots-foresaw], [data-sots-weave]"));
    if (!button) return;
    if (button.dataset.sotsWeave) void weaveWard(sync(button.dataset.sotsWeave));
    else void foresee();
  });
  onRelay("ward", (/** @type {any} */ data, /** @type {string} */ userId) => {
    // a player weaves with their own hero; the uses left are the GM's to set
    const user = game.users?.get(userId);
    if (!user || data?.kind !== "weave" || !sync(String(data.by))?.testUserPermission(user, "OWNER")) return undefined;
    return write({ ...data, far: [] });
  });
}
