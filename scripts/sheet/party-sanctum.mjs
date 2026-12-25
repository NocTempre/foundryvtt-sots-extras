/**
 * The Party sheet's Sanctum tab, an online article's optional rule: the place
 * the party holds, its points, who is in it, and the abilities put into it
 * with the room or person each rank is kept in. The Party keeps it all
 * (scripts/rules/sanctum.mjs); whoever owns the party may change it.
 */
import { putSoFar, weigh } from "../rules/sanctum-math.mjs";
import { askSanctum, entryColor, gain, richLife, rulesNow, sanctumKey, sanctumOf } from "../rules/sanctum.mjs";
import { paletteColor, paletteIcon } from "../rules/table-store.mjs";
import { esc, listOf, words } from "../text.mjs";
import { whole } from "../numbers.mjs";
import { abilityGroups, groupOf, placeOf } from "./ability-groups.mjs";
import { boardHead, stackField } from "./board-parts.mjs";
import { factionsFor } from "./factions.mjs";
import { sheetOf } from "./homes.mjs";
import { TRACKS } from "./layout.mjs";
import { read } from "./lists.mjs";
import { pipsHtml } from "./pips.mjs";
import { ask } from "./rolls.mjs";

/** @typedef {import("../rules/sanctum-math.mjs").Kind} Kind */
/** @typedef {{key: string, name: string, kind: Kind, uuid: string, group: string}} Choice an ability points can go into */

const t = words("Sanctum");
/** As many General ranks as the board steps to; the rule's own limit is said under them. */
const MANY = 99;

/**
 * Everything points can go into: the table's abilities in its order, any
 * other the heroes have, and the Allegiances of the land and the heroes.
 * @param {any[]} heroes
 * @returns {Choice[]}
 */
function choices(heroes) {
  const tracks = new Set(TRACKS.map((x) => x.key));
  const all = [...abilityGroups("investigative"), ...abilityGroups("general")].flatMap((g) => g.abilities.filter((a) => a.key && !tracks.has(a.key)).map((a) => ({ key: a.key, name: a.name || a.key, kind: /** @type {Kind} */ (g.kind === "general" ? "general" : "investigative"), uuid: "", group: g.name })));
  const add = (/** @type {Choice} */ c) => {
    if (!all.some((x) => x.key === c.key)) all.push(c);
  };
  for (const item of heroes.flatMap((h) => h.items.filter((/** @type {any} */ i) => i.type.endsWith("Ability") && !i.system.linkToResource))) add({ key: sanctumKey(item), name: item.name, kind: item.type === "generalAbility" ? "general" : "investigative", uuid: "", group: groupOf(item) });
  const allies = heroes.flatMap((h) => read("allegiances", sheetOf(h).allegiances).filter((a) => a.side === "for" && a.name.trim()));
  for (const f of [...heroes.flatMap((h) => factionsFor(sheetOf(h).land)), ...allies]) add({ key: `ally:${f.name.trim().toLowerCase()}`, name: f.name.trim(), kind: "ally", uuid: f.uuid, group: t("Allies") });
  return all;
}

/** Who among the heroes can pay for a move, in words; nothing while the rules values ask for no Lifestyle. */
function movers(/** @type {string[]} */ rich) {
  if (!rulesNow().wealth) return "";
  return `${rich.length ? t("MayMove", { names: listOf(rich), life: richLife() }) : t("NoMove", { life: richLife() })} `;
}

/**
 * What the tab shows; null while the rule is off.
 * @param {any} party
 * @param {any[]} heroes
 * @param {boolean} shapes whether this seat may change it
 */
export function sanctumContext(party, heroes, shapes) {
  const s = sanctumOf(party);
  if (!s) return { shapes };
  const slate = paletteColor("sanctum");
  const all = choices(heroes);
  const groups = [...new Set([...all.map((c) => c.group), ...s.abilities.map(() => t("Other"))])].map((name) => {
    const own = s.abilities.filter((e) => (all.find((c) => c.key === e.key)?.group ?? t("Other")) === name);
    const rows = own.map((e) => ({
      ...e,
      color: entryColor(e),
      general: e.kind === "general",
      spheres: e.places.map((p) => p.sphere).filter(Boolean).join(", "),
      pips: pipsHtml({ rating: e.ranks, pool: e.pool, color: entryColor(e), label: t("Left", { ability: e.name, n: e.pool, of: e.ranks }) }),
    }));
    const ally = own.at(0)?.kind === "ally";
    return { name, ally, color: abilityGroups().find((g) => !ally && g.name === name)?.color ?? rows.at(0)?.color, rows };
  });
  const guests = s.guests.map((id) => game.actors?.get(id)).filter(Boolean);
  const { rich } = gain(heroes);
  return {
    ...s,
    shapes,
    slate,
    gm: game.user?.isGM,
    pips: pipsHtml({ rating: s.points, pool: s.points, color: slate, label: t("Points", { n: s.points }) }),
    people: [...heroes, ...guests].map((/** @type {any} */ a) => ({ id: a.id, name: a.name, on: s.here.includes(a.id), guest: guests.includes(a) })),
    groups: groups.filter((g) => g.rows.length),
    move: `${movers(rich)}${t("Back", { n: putSoFar(s) })}`,
    mayMove: rich.length > 0 || !rulesNow().wealth || game.user?.isGM,
  };
}

/** The board's fields for a place's name and what each hero pays. */
const claimFields = () => `<div class="form-group"><label>${esc(t("Called"))}</label><input type="text" name="name" required></div><div class="form-group"><label>${esc(t("Wealth"))}</label><input type="number" name="wealth" min="0" step="1" value="0"></div><p class="hint">${esc(t("WealthHint"))}</p>`;

/** Claims the first sanctum, as the tab's own fields say. */
export async function claimSanctum(/** @type {any} */ party, /** @type {HTMLElement} */ from) {
  const field = (/** @type {string} */ key) => /** @type {HTMLInputElement|null} */ (from.closest(".sots-claim")?.querySelector(`[data-claim="${key}"]`));
  const name = field("name")?.value.trim() ?? "";
  if (!name) {
    field("name")?.focus();
    return;
  }
  await askSanctum(party, "claim", { name, wealth: whole(field("wealth")?.value) });
}

/** Moves the party to a new sanctum, once it has a name. */
export async function moveSanctum(/** @type {any} */ party) {
  const s = sanctumOf(party);
  if (!s) return;
  const got = await ask(t("Move"), `${boardHead({ name: s.name, who: t("Back", { n: putSoFar(s) }), color: paletteColor("sanctum"), icon: paletteIcon("sanctum") })}${claimFields()}`, t("MoveOk"), { cancel: t("Cancel") });
  const name = got?.name?.trim();
  if (got && !got.cancel && name) await askSanctum(party, "claim", { name, wealth: whole(got.wealth) });
}

/** Takes a room or a person away, once whoever asks is sure. */
export async function dropPlace(/** @type {any} */ party, /** @type {string} */ id) {
  const e = sanctumOf(party)?.abilities.find((x) => x.places.some((p) => p.id === id));
  const place = e?.places.find((p) => p.id === id);
  if (!e || !place) return;
  const title = t("Drop", { name: place.name, ability: e.name });
  const group = placeOf(e.key)?.group;
  const other = paletteIcon(e.kind === "ally" ? "ally" : "sanctum");
  const sure = await foundry.applications.api.DialogV2.confirm(/** @type {any} */ ({ classes: ["sots-extras", "sots-roll-dialog", "sots-board"], window: { title }, content: `${boardHead({ name: place.name, who: e.name, category: group, color: entryColor(e), icon: group ? "" : other })}<p>${esc(t("Sure", { name: place.name, ability: e.name }))}</p>`, rejectClose: false }));
  if (sure) await askSanctum(party, "drop", { place: id });
}

/** Opens the scene that is the floor plan; with none yet, or on a right-click, asks which it is. */
export async function floorPlan(/** @type {any} */ party, /** @type {boolean} */ pick, /** @type {boolean} */ shapes) {
  const s = sanctumOf(party);
  const scene = /** @type {any} */ (s?.scene ? foundry.utils.fromUuidSync(s.scene, { strict: false }) : null);
  if (scene && !(pick && shapes)) {
    await scene.view();
    return;
  }
  if (!s || !shapes) return;
  const scenes = /** @type {any[]} */ (game.scenes?.contents ?? []).filter((x) => x.visible);
  const got = await ask(t("Plan"), `${boardHead({ name: s.name, who: t("Plan"), color: paletteColor("sanctum"), icon: paletteIcon("sanctum") })}<div class="form-group"><label>${esc(t("PlanScene"))}</label><select name="scene"><option value="">${esc(t("NoPlan"))}</option>${scenes.map((x) => `<option value="${esc(x.uuid)}" ${x.uuid === s.scene ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></div>`, t("Keep"));
  if (got) await askSanctum(party, "set", { set: { scene: got.scene } });
}

/** A Supporting Character the players let into the sanctum, or out of it again. */
export const setGuest = (/** @type {any} */ party, /** @type {string} */ id, /** @type {boolean} */ on) => {
  const s = sanctumOf(party);
  const list = (/** @type {string[]} */ ids) => [...ids.filter((x) => x !== id), ...(on ? [id] : [])];
  return s ? askSanctum(party, "set", { set: { guests: list(s.guests), here: list(s.here) } }) : undefined;
};

/** Who is in the sanctum now. */
export const setHere = (/** @type {any} */ party, /** @type {string} */ id, /** @type {boolean} */ on) => {
  const s = sanctumOf(party);
  return s ? askSanctum(party, "set", { set: { here: [...s.here.filter((x) => x !== id), ...(on ? [id] : [])] } }) : undefined;
};

/** The sanctum points given or taken by the GM's own hand, one at a time. */
export const stepPoints = (/** @type {any} */ party, /** @type {number} */ by) => {
  const s = sanctumOf(party);
  return s && game.user?.isGM ? askSanctum(party, "set", { set: { points: Math.max(0, s.points + by) } }) : undefined;
};

/** What the board's fields say. */
function putOf(/** @type {Choice[]} */ all, /** @type {Record<string, any>} */ got) {
  const c = all[whole(got.ability)];
  const general = c.kind === "general";
  return { ...c, ranks: general ? Math.max(1, whole(got.ranks)) : 1, place: general ? "" : String(got.place ?? "").trim(), person: got.kept === "person", sphere: c.key === "corruption" ? String(got.sphere ?? "").trim() : "" };
}

/**
 * Asks what the party puts its points into. The limits are the article's; the GM may go past them.
 * @param {any} party
 * @param {any[]} heroes
 */
export async function putPoints(party, heroes) {
  const s = sanctumOf(party);
  const all = choices(heroes);
  if (!s || !all.length) return;
  const rules = rulesNow();
  const gm = Boolean(game.user?.isGM);
  const slate = paletteColor("sanctum");
  const ranks = (/** @type {Choice} */ c) => s.abilities.find((e) => e.key === c.key)?.ranks ?? 0;
  const options = [...new Set(all.map((c) => c.group))].map((g) => `<optgroup label="${esc(g)}">${all.map((c, i) => (c.group === g ? `<option value="${i}">${esc(ranks(c) ? t("WithRank", { ability: c.name, n: ranks(c) }) : c.name)}</option>` : "")).join("")}</optgroup>`).join("");
  const kept = ["room", "person"].map((k) => `<label class="checkbox"><input type="radio" name="kept" value="${k}" ${k === "room" ? "checked" : ""}> ${esc(t(`Kept.${k}`))}</label>`).join("");
  const content = `${boardHead({ name: s.name, who: t("Points", { n: s.points }), color: slate, icon: paletteIcon("sanctum") })}
<div class="form-group"><label>${esc(t("Ability"))}</label><select name="ability">${options}</select></div>
${stackField({ name: "ranks", label: t("Ranks"), value: 1, min: 1, color: slate })}
<div class="form-group" data-placed><label>${esc(t("KeptIn"))}</label><div class="form-fields sots-kept">${kept}</div></div>
<div class="form-group" data-placed><label data-which></label><input type="text" name="place"></div>
<div class="form-group" data-sphere><label>${esc(t("Sphere"))}</label><input type="text" name="sphere"></div>
<div class="sots-hall-cost" aria-live="polite"></div><ul class="sots-hall-limits"></ul>`;
  const got = await ask(t("PutIn"), content, t("PutOk"), { cancel: t("Cancel") }, { cls: "sots-put", follow: (form) => {
    const draw = () => {
      const said = putOf(all, Object.fromEntries(new FormData(form).entries()));
      const w = weigh(s, said, rules);
      const general = said.kind === "general";
      const input = /** @type {HTMLInputElement} */ (form.elements.namedItem("ranks"));
      input.closest(".sots-points")?.setAttribute("style", `--sots-extras-dot: ${entryColor(said)}`);
      // an Investigative rank has a place of its own, so they go in one at a time
      const most = general ? MANY : 1;
      if (Number(input.max) !== most) {
        input.max = String(most);
        input.value = "1";
        input.dispatchEvent(new Event("input", { bubbles: true }));
      }
      for (const el of /** @type {NodeListOf<HTMLElement>} */ (form.querySelectorAll("[data-placed]"))) el.hidden = general;
      /** @type {HTMLElement} */ (form.querySelector("[data-sphere]")).hidden = said.key !== "corruption";
      /** @type {HTMLElement} */ (form.querySelector("[data-which]")).textContent = t(said.person ? "WhichPerson" : "WhichRoom");
      const cost = /** @type {HTMLElement} */ (form.querySelector(".sots-hall-cost"));
      cost.innerHTML = `<b>${esc(t("Costs", { n: w.cost }))}</b>${pipsHtml({ rating: s.points, pool: s.points, picked: w.cost, color: slate, label: "" })}<b>${esc(t("After", { n: Math.max(0, s.points - w.cost) }))}</b>`;
      const raised = w.raised ? "Raised" : "NotRaised";
      const lines = [
        { text: t(w.most ? "Becomes" : "BecomesOnly", { from: w.from, to: w.to, most: w.most }), past: w.over },
        ...(general || !rules.raise ? [] : [{ text: t(w.free ? "Free" : raised, { n: w.raised, most: rules.raise }), past: w.fast }]),
        ...(w.short ? [{ text: t("Short", { n: w.cost - s.points }), past: true }] : []),
      ];
      /** @type {HTMLElement} */ (form.querySelector(".sots-hall-limits")).innerHTML = lines.map((l) => `<li ${l.past ? 'class="is-past"' : ""}>${esc(l.text)}${l.past && gm ? ` ${esc(t("GMMay"))}` : ""}</li>`).join("");
      const ok = /** @type {HTMLButtonElement|null} */ (form.querySelector("button[data-action=ok]"));
      if (ok) ok.disabled = (!general && !said.place) || (!gm && lines.some((l) => l.past));
    };
    form.addEventListener("input", draw);
    form.addEventListener("change", draw);
    draw();
  } });
  if (got && !got.cancel) await askSanctum(party, "put", putOf(all, got));
}
