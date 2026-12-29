/**
 * The Party sheet's Sanctum tab, an online article's optional rule: the places
 * the party holds, one open at a time, its points, who is in it, and the abilities put into it
 * with the room or person each rank is kept in. The Party keeps it all
 * (scripts/rules/sanctum.mjs); whoever owns the party may change it.
 */
import { putSoFar, takenOut, weigh } from "../rules/sanctum-math.mjs";
import { holdOf } from "../rules/halls.mjs";
import { askSanctum, claimLimits, entryColor, gain, richLife, rulesNow, sanctumKey, sanctumOf } from "../rules/sanctum.mjs";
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
/** @typedef {import("../rules/sanctum-math.mjs").Sanctum} Sanctum */
/** @typedef {{key: string, name: string, kind: Kind, uuid: string, group: string}} Choice an ability points can go into */

const t = words("Sanctum");
/** What a sanctum dragged to another place in their row says it is. */
export const SANCTUM_DRAG = "sotsSanctum";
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
 * @param {string} open the sanctum shown, by id
 */
export function sanctumContext(party, heroes, shapes, open) {
  const { sites, points } = holdOf(party);
  const s = sanctumOf(party, open);
  if (!s) return { shapes, points };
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
  const elsewhere = (/** @type {string} */ id) => sites.find((x) => x.id !== s.id && x.here.includes(id))?.name ?? "";
  const gm = Boolean(game.user?.isGM);
  const mayMove = gm || !claimLimits(0, putSoFar(s)).poor;
  return {
    ...s,
    several: sites.length > 1,
    sites: sites.map((x) => ({ id: x.id, name: x.name, open: x.id === s.id })),
    shapes,
    slate,
    gm,
    pips: pipsHtml({ rating: s.points, pool: s.points, color: slate, label: t("Points", { n: s.points }) }),
    people: [...heroes, ...guests].map((/** @type {any} */ a) => ({ id: a.id, name: a.name, on: s.here.includes(a.id), guest: guests.includes(a), elsewhere: elsewhere(a.id) })),
    groups: groups.filter((g) => g.rows.length),
    move: `${movers(rich)}${t("Back", { n: putSoFar(s) })}`,
    mayMove,
    mayClaim: mayMove || !claimLimits(sites.length + 1, 0).many,
  };
}

/** The board's fields for a place's name and what each hero pays. */
const claimFields = () => `<div class="form-group"><label>${esc(t("Called"))}</label><input type="text" name="name" required></div><div class="form-group"><label>${esc(t("Wealth"))}</label><input type="number" name="wealth" min="0" step="1" value="0"></div><p class="hint">${esc(t("WealthHint"))}</p>`;

/**
 * Claims the first sanctum, as the tab's own fields say.
 * @param {any} party
 * @param {HTMLElement} from
 */
export async function claimSanctum(party, from) {
  const field = (/** @type {string} */ key) => /** @type {HTMLInputElement|null} */ (from.closest(".sots-claim")?.querySelector(`[data-claim="${key}"]`));
  const name = field("name")?.value.trim() ?? "";
  if (!name) {
    field("name")?.focus();
    return;
  }
  await askSanctum(party, "claim", { made: foundry.utils.randomID(), name, wealth: whole(field("wealth")?.value) });
}

/** The board's fields for what is taken out, by the entry's id after it. */
const RANKS = "ranks.";

/** What may be taken out of a sanctum that stays: ranks of a General ability by number, a room or a person by a tick. */
const outFields = (/** @type {Sanctum} */ s) => s.abilities.map((e) => (e.kind === "general"
  ? `<span>${esc(e.name)}</span><span class="sots-out-ranks" style="--sots-extras-dot: ${entryColor(e)}"><button type="button" class="sots-step" data-out="-1" aria-label="${esc(t("OutLess", { ability: e.name }))}"><i class="fa-solid fa-minus" inert></i></button><input type="number" name="${RANKS}${e.id}" min="0" max="${e.ranks}" step="1" value="0" aria-label="${esc(t("OutRanks", { ability: e.name }))}"><button type="button" class="sots-step" data-out="1" aria-label="${esc(t("OutMore", { ability: e.name }))}"><i class="fa-solid fa-plus" inert></i></button> ${esc(t("OutOf", { n: e.ranks }))}</span>`
  : e.places.map((p) => `<span>${esc(`${e.name}, ${p.name}`)}</span><label class="checkbox"><input type="checkbox" name="places" value="${p.id}"> ${esc(t("OutPoints", { n: p.paid }))}</label>`).join(""))).join("");

/** What the board of a new sanctum says is taken out of the open one. */
const outSaid = (/** @type {Record<string, any>} */ got) => ({ ranks: Object.fromEntries(Object.entries(got).filter(([k]) => k.startsWith(RANKS)).map(([k, v]) => [k.slice(RANKS.length), whole(v)])), places: [got.places ?? []].flat().map(String) });

/** The limits a new sanctum meets, in words. */
function limitLines(/** @type {ReturnType<typeof claimLimits>} */ { count, most, rich, many, poor }) {
  const back = rich.length ? t("MayMove", { names: listOf(rich), life: richLife() }) : t("NoMove", { life: richLife() });
  return [
    ...(rulesNow().wealth ? [{ text: back, past: poor }] : []),
    ...(most ? [{ text: t("Many", { n: count, most }), past: many }] : []),
  ];
}

const limitsHtml = (/** @type {{text: string, past: boolean}[]} */ lines) => lines.map((l) => `<li ${l.past ? 'class="is-past"' : ""}>${esc(l.text)}${l.past && game.user?.isGM ? ` ${esc(t("GMMay"))}` : ""}</li>`).join("");

/**
 * Keeps the board of a new sanctum in step: what may be taken out, the points that come back and the limits.
 * @param {HTMLFormElement} form
 * @param {Sanctum} s
 * @param {number} count the sanctums there are
 */
function followNew(form, s, count) {
  const draw = () => {
    const data = new FormData(form);
    const keep = data.get("open") === "keep";
    const back = keep ? takenOut(s, outSaid({ ...Object.fromEntries(data.entries()), places: data.getAll("places") })).back : putSoFar(s);
    /** @type {HTMLElement} */ (form.querySelector(".sots-out")).hidden = !keep;
    /** @type {HTMLElement} */ (form.querySelector(".sots-hall-cost")).innerHTML = `<b>${esc(t("Back", { n: back }))}</b>${back ? pipsHtml({ rating: back, pool: back, color: paletteColor("sanctum"), label: "" }) : ""}`;
    const lines = limitLines(claimLimits(count + Number(keep), back));
    /** @type {HTMLElement} */ (form.querySelector(".sots-hall-limits")).innerHTML = limitsHtml(lines);
    const ok = /** @type {HTMLButtonElement|null} */ (form.querySelector("button[data-action=ok]"));
    if (ok) ok.disabled = !game.user?.isGM && lines.some((l) => l.past);
  };
  form.addEventListener("click", (event) => {
    const step = /** @type {HTMLElement} */ (event.target).closest("[data-out]");
    const input = step?.parentElement?.querySelector("input");
    if (!step || !input) return;
    input.value = String(Math.max(0, Math.min(Number(input.max), whole(input.value) + Number(step.getAttribute("data-out")))));
    draw();
  });
  form.addEventListener("input", draw);
  form.addEventListener("change", draw);
  draw();
}

/**
 * Claims a new sanctum, in place of the open one or beside it.
 * @param {any} party
 * @param {string} id the open one
 * @returns {Promise<string>} the new one's id, or none
 */
export async function moveSanctum(party, id) {
  const s = sanctumOf(party, id);
  if (!s) return "";
  const open = (/** @type {string} */ value, /** @type {string} */ label) => `<label class="checkbox"><input type="radio" name="open" value="${value}" ${value === "leave" ? "checked" : ""}> ${esc(label)}</label>`;
  const content = `${boardHead({ name: t("Move"), who: t("Points", { n: s.points }), color: paletteColor("sanctum"), icon: paletteIcon("sanctum") })}${claimFields()}
<fieldset class="sots-hall-open"><legend>${esc(s.name)}</legend>${open("leave", t("Leave", { n: putSoFar(s) }))}${open("keep", t(s.abilities.length ? "KeepOut" : "KeepToo"))}<div class="sots-out" data-endless>${outFields(s)}</div></fieldset>
<div class="sots-hall-cost" aria-live="polite"></div><ul class="sots-hall-limits"></ul>`;
  const got = await ask(t("Move"), content, t("Claim"), { cancel: t("Cancel") }, { cls: "sots-put", many: ["places"], follow: (form) => {
    followNew(form, s, holdOf(party).sites.length);
  } });
  const name = got?.cancel ? "" : (got?.name?.trim() ?? "");
  if (!got || !name) return "";
  const made = foundry.utils.randomID();
  await askSanctum(party, "claim", { id: s.id, made, name, wealth: whole(got.wealth), keep: got.open === "keep", out: outSaid(got) });
  return made;
}

/**
 * Asks before something goes.
 * @param {string} title
 * @param {Parameters<typeof boardHead>[0]} head
 * @param {string} says
 */
const sureOf = (title, head, says) => foundry.applications.api.DialogV2.confirm(/** @type {any} */ ({ classes: ["sots-extras", "sots-roll-dialog", "sots-board"], window: { title }, content: `${boardHead(head)}<p>${esc(says)}</p>`, rejectClose: false }));

/** Gives a sanctum up, once whoever asks is sure. */
export async function giveUpSanctum(/** @type {any} */ party, /** @type {string} */ id) {
  const s = sanctumOf(party, id);
  if (!s) return;
  const past = claimLimits(0, putSoFar(s)).poor ? ` ${t("NoMove", { life: richLife() })} ${t("GMMay")}` : "";
  const sure = await sureOf(t("GiveUp"), { name: s.name, who: t("GiveUp"), color: paletteColor("sanctum"), icon: paletteIcon("sanctum") }, `${t("SureUp", { name: s.name })} ${t("Back", { n: putSoFar(s) })}${past}`);
  if (sure) await askSanctum(party, "giveUp", { id: s.id });
}

/** Takes a room or a person away, once whoever asks is sure. */
export async function dropPlace(/** @type {any} */ party, /** @type {string} */ id) {
  const e = holdOf(party).abilities.find((x) => x.places.some((p) => p.id === id));
  const place = e?.places.find((p) => p.id === id);
  if (!e || !place) return;
  const group = placeOf(e.key)?.group;
  const other = paletteIcon(e.kind === "ally" ? "ally" : "sanctum");
  const sure = await sureOf(t("Drop", { name: place.name, ability: e.name }), { name: place.name, who: e.name, category: group, color: entryColor(e), icon: group ? "" : other }, t("Sure", { name: place.name, ability: e.name }));
  if (sure) await askSanctum(party, "drop", { place: id });
}

/** Opens the scene that is the floor plan; with none yet, or on a right-click, asks which it is. */
export async function floorPlan(/** @type {any} */ party, /** @type {string} */ id, /** @type {{pick: boolean, shapes: boolean}} */ { pick, shapes }) {
  const s = sanctumOf(party, id);
  const scene = /** @type {any} */ (s?.scene ? foundry.utils.fromUuidSync(s.scene, { strict: false }) : null);
  if (scene && !(pick && shapes)) {
    await scene.view();
    return;
  }
  if (!s || !shapes) return;
  const scenes = /** @type {any[]} */ (game.scenes?.contents ?? []).filter((x) => x.visible);
  const got = await ask(t("Plan"), `${boardHead({ name: s.name, who: t("Plan"), color: paletteColor("sanctum"), icon: paletteIcon("sanctum") })}<div class="form-group"><label>${esc(t("PlanScene"))}</label><select name="scene"><option value="">${esc(t("NoPlan"))}</option>${scenes.map((x) => `<option value="${esc(x.uuid)}" ${x.uuid === s.scene ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></div>`, t("Keep"));
  if (got) await askSanctum(party, "set", { id: s.id, set: { scene: got.scene } });
}

/**
 * Changes who is on one of a sanctum's lists.
 * @param {any} party
 * @param {string} sanctum its id
 * @param {{id: string, on: boolean, lists: ("guests"|"here")[]}} who
 */
const setPeople = (party, sanctum, { id, on, lists }) => {
  const s = sanctumOf(party, sanctum);
  return s ? askSanctum(party, "set", { id: s.id, set: Object.fromEntries(lists.map((k) => [k, [...s[k].filter((x) => x !== id), ...(on ? [id] : [])]])) }) : undefined;
};

/** A Supporting Character the players let into the sanctum, or out of it again. */
export const setGuest = (/** @type {any} */ party, /** @type {string} */ sanctum, /** @type {string} */ id, /** @type {boolean} */ on) => setPeople(party, sanctum, { id, on, lists: ["guests", "here"] });

/** Who is in the sanctum now; they leave any other. */
export const setHere = (/** @type {any} */ party, /** @type {string} */ sanctum, /** @type {string} */ id, /** @type {boolean} */ on) => setPeople(party, sanctum, { id, on, lists: ["here"] });

/** The party's sanctum points given or taken by the GM's own hand, one at a time. */
export const stepPoints = (/** @type {any} */ party, /** @type {number} */ by) => {
  const s = sanctumOf(party);
  return s && game.user?.isGM ? askSanctum(party, "set", { id: s.id, set: { points: Math.max(0, s.points + by) } }) : undefined;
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
 * @param {string} id the sanctum they go into
 * @param {any[]} heroes
 */
export async function putPoints(party, id, heroes) {
  const s = sanctumOf(party, id);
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
      /** @type {HTMLElement} */ (form.querySelector(".sots-hall-limits")).innerHTML = limitsHtml(lines);
      const ok = /** @type {HTMLButtonElement|null} */ (form.querySelector("button[data-action=ok]"));
      if (ok) ok.disabled = (!general && !said.place) || (!gm && lines.some((l) => l.past));
    };
    form.addEventListener("input", draw);
    form.addEventListener("change", draw);
    draw();
  } });
  if (got && !got.cancel) await askSanctum(party, "put", { ...putOf(all, got), id: s.id });
}
