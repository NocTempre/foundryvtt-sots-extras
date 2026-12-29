/**
 * What became of a hero past the last state of Health (SotS p. 79, 80): the
 * GM says it on a card. The dead can hand their Advancement points to a new
 * hero, or play on as a ghost (SotS p. 226): it parts from its body, giving up
 * General ranks for good, takes others whose ranks it has besides its own, and
 * is out of one once its Health or Morale falls below 0. Every number can be typed over.
 */
import { MODULE_ID } from "../sheet/pack.mjs";
import { advancement } from "../sheet/homes.mjs";
import { itemColor } from "../sheet/ability-groups.mjs";
import { boardHead, stackField } from "../sheet/board-parts.mjs";
import { ask } from "../sheet/ask.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { mark } from "./status-mark.mjs";
import { kindOf, onNow, putOn } from "./effects.mjs";
import { combatantOf } from "./field.mjs";
import { hostRank } from "./fate-math.mjs";
import { rulesValues } from "./rules.mjs";
import { paletteColor } from "./table-store.mjs";
import { change, tell } from "./undo.mjs";
import { messageOf, onCard, onPress, postCard } from "../chat.mjs";
import { esc, words } from "../text.mjs";
import { lockHtml } from "../locks.mjs";
import { int } from "../numbers.mjs";
import { generalsByName } from "../sheet/abilities.mjs";
import { mayHold } from "../find.mjs";
import { WIDTHS } from "../window-size.mjs";

const FATES = /** @type {const} */ (["dead", "unconscious", "captured", "other"]);
/** @typedef {typeof FATES[number]} Fate */
/** @typedef {{ranks: Record<string, {life: number, given: number}>, body: boolean, taken?: boolean}} Ghost the ranks a ghost died with and gave up, by ability, whether it is in a body, and whether it took one this scene */

const t = words("Fate");
const card = (/** @type {string} */ body) => `<div class="sots-extras sots-band-card">${body}</div>`;
const button = (/** @type {string} */ what, /** @type {string} */ label) => `<button type="button" data-sots-fate="${what}">${esc(label)}</button>`;
/** What the card asks the GM of a hero. */
const asked = (/** @type {any} */ actor) => `<p>${esc(t("Ask", { name: actor.name }))}</p>${FATES.map((k) => button(k, t(k))).join("")}`;
const ghostOf = (/** @type {any} */ actor) => /** @type {Ghost|undefined} */ (actor?.getFlag?.(MODULE_ID, "ghost"));
/** How many ranks a ghost gives up, and a body lends; none while the rules do not say. */
const ghostRanks = () => /** @type {unknown} */ (rulesValues().ghostRanks);

/** Whether the GM is offered to play this hero as a ghost, in its first body or its next. */
export const ghostOffered = (/** @type {any} */ actor) => Boolean(game.user?.isGM && typeof ghostRanks() === "number" && (Boolean(ghostOf(actor)) || actor?.statuses?.has(/** @type {any} */ (CONFIG).specialStatusEffects.DEFEATED)));

/**
 * How many ranks of an ability are a ghost's own: 0 for the living.
 * @param {any} item
 */
export const ghostRanksOf = (item) => {
  const r = ghostOf(item.actor)?.ranks[item.id];
  return r ? Math.max(0, r.life - r.given) : 0;
};

/** Whether a hero is a ghost in someone's body. */
export const inBody = (/** @type {any} */ actor) => Boolean(ghostOf(actor)?.body);

/**
 * Asks the GM what became of a hero.
 * @param {any} actor
 */
export async function askFate(actor) {
  // what was said of an earlier defeat says nothing of this one
  if (actor.getFlag(MODULE_ID, "fate")) await actor.unsetFlag(MODULE_ID, "fate");
  await postCard(actor, asked(actor), { flags: { fate: { actor: actor.uuid } } });
}

/**
 * The GM's word on it, on the card and as Foundry's own marks.
 * @param {any} message
 * @param {any} actor
 * @param {Fate} fate
 */
async function settle(message, actor, fate) {
  let says = fate === "other" ? "" : t(`Is.${fate}`, { name: actor.name });
  if (fate === "other") {
    const got = await ask(t("Title"), `${boardHead({ name: t("Title"), who: actor.name, track: "health", attack: true })}<div class="form-group"><label>${esc(t("What"))}</label><input name="what" type="text"></div>`, t("Say"));
    const what = got?.what?.trim();
    if (!what) return;
    says = `${actor.name}: ${what}`;
  }
  const dead = fate === "dead";
  await inTurn(actor, async () => {
    // the dead do not come round as the next scene starts
    await actor.setFlag(MODULE_ID, "fate", fate);
    // a fight's own mark for who is out of it stays the tracker's
    if (dead || !combatantOf(actor)?.defeated) await mark(actor, /** @type {any} */ (CONFIG).specialStatusEffects.DEFEATED, dead);
    await mark(actor, "unconscious", fate === "unconscious");
    if (dead) await mark(actor, "bleeding", false);
  });
  const next = dead ? `${button("heir", t("Heir"))}${typeof ghostRanks() === "number" ? button("ghost", t("Ghost")) : ""}` : "";
  await message.update({ content: card(`<p>${esc(says)}</p>${next}${button("again", t("Again"))}`) });
}

/**
 * A new hero takes a dead one's place, with the Advancement points it had
 * earned; its Wealth is not handed on.
 * @param {any} actor the dead hero
 */
async function handOn(actor) {
  const heroes = (game.actors?.filter((/** @type {any} */ a) => a.type === "pc" && a.id !== actor.id) ?? []).sort((/** @type {any} */ a, /** @type {any} */ b) => a.name.localeCompare(b.name));
  if (!heroes.length) {
    void ui.notifications?.info(t("NoHeir"));
    return;
  }
  const { earned } = advancement(actor.getFlag(MODULE_ID, "sheet"));
  const got = await ask(t("Heir"), `${boardHead({ name: t("Heir"), who: actor.name })}
<div class="form-group"><label>${esc(t("Who"))}</label><select name="heir">${heroes.map((/** @type {any} */ a) => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join("")}</select></div>
${stackField({ name: "points", label: t("Points"), value: earned, color: paletteColor("advance") })}<p class="hint">${esc(t("HeirHint"))}</p>`, t("Do"));
  const heir = /** @type {any} */ (got && game.actors?.get(String(got.heir)));
  if (!heir) return;
  const n = Math.max(0, int(got.points));
  const at = `flags.${MODULE_ID}.sheet.advanceEarned`;
  const changes = await inTurn(heir, () => change(heir, { [at]: advancement(heir.getFlag(MODULE_ID, "sheet")).earned + n }));
  await tell(heir, `<p>${esc(t("HeirDid", { name: heir.name, old: actor.name, n }))}</p>`, { changes });
}

/**
 * Writes a ghost's ranks and pools.
 * @param {any} actor
 * @param {Ghost} ghost
 * @param {Record<string, unknown>} lent the body's ranks, by ability
 */
async function writeRanks(actor, ghost, lent) {
  // first, so that an Undo that lowers the Health it brought finds no ghost to put out
  const changes = await change(actor, { [`flags.${MODULE_ID}.ghost`]: ghost });
  for (const item of generalsByName(actor)) {
    const kept = mayHold(ghost.ranks, item.id);
    if (!kept) continue;
    const { rating, pool } = hostRank({ ...kept, body: lent[item.id], pool: int(item.system.pool) });
    changes.push(...(await change(item, { "system.rating": rating, "system.pool": pool, ...(int(item.system.max) > 0 && int(item.system.max) < rating ? { "system.max": rating } : {}) })));
  }
  return changes;
}

/** What became of a rank, as the pip it shows: the ghost's have the ring, a lost one is faded fill. */
const SOULS = { ghost: "filled is-ringed is-ghost", spent: "spent is-ringed is-ghost", hollow: "is-lost is-ringed is-ghost", lost: "is-lost", body: "filled" };
const pips = (/** @type {number} */ n, /** @type {keyof typeof SOULS} */ kind) => `<i class="sots-pip ${SOULS[kind]}"></i>`.repeat(Math.max(0, n));
const legend = (/** @type {Record<string, keyof typeof SOULS>} */ parts) => `<p class="sots-soul-legend">${Object.entries(parts).map(([k, kind]) => `<span class="sots-soul-key">${pips(1, kind)} ${esc(t(k))}</span>`).join("")}</p>`;

/** A slider for how many ranks of an ability stay with the ghost; `there` of them hold a point, all but the hollow ones of Health. */
function staysLine(/** @type {any} */ item, /** @type {string} */ color, /** @type {number} */ there = int(item.system.rating), /** @type {keyof typeof SOULS} */ rest = "spent") {
  const life = int(item.system.rating);
  return `<div class="sots-soul" style="--sots-extras-of: ${Math.max(1, life)}; --sots-extras-dot: ${esc(color)}"><span>${esc(item.name)}</span><span class="sots-split-row"><span data-pips></span><input type="range" name="stays.${esc(item.id)}" min="0" max="${life}" step="1" value="${life}" data-there="${Math.min(life, Math.max(0, there))}" data-rest="${rest}" aria-label="${esc(t("staysOf", { name: item.name }))}"></span><output></output></div>`;
}

/**
 * The ranks that all stay with the ghost, whatever the players do, each locked:
 * the Investigative ones as one line, which opens into one for each ability.
 * @param {any[]} investigative
 * @param {any} morale
 * @param {any} health
 */
function stayingLines(investigative, morale, health) {
  const sum = (/** @type {"rating"|"pool"} */ field) => investigative.reduce((all, i) => all + Math.max(0, int(i.system[field])), 0);
  const [all, there] = [sum("rating"), Math.min(sum("rating"), sum("pool"))];
  const whole = `<div class="sots-soul is-sum" style="--sots-extras-of: ${Math.max(1, all)}; --sots-extras-dot: var(--sots-extras-ink)"><span>${esc(t("Investigative"))}</span><span class="sots-split-row"><span data-pips>${pips(there, "ghost") + pips(all - there, "spent")}</span></span><b>${all} / ${all}</b></div>`;
  const locked = (/** @type {string} */ html) => lockHtml(html, words("Lock.Why")("stays"));
  return [
    ...(investigative.length ? [locked(whole + investigative.map((i) => staysLine(i, itemColor(i), int(i.system.pool))).join(""))] : []),
    ...(morale ? [locked(staysLine(morale, paletteColor("morale"), int(morale.system.pool)))] : []),
    ...(health ? [locked(staysLine(health, paletteColor("health"), 0, "hollow"))] : []),
  ].join("");
}

/**
 * Parts a dead hero from its body: a slider for each General ability says how
 * many of its ranks stay with the ghost; the rules settle everything else. It
 * is a spirit from now on, for all to see until the GM says otherwise.
 * @param {any} actor
 */
async function partGhost(actor) {
  const items = generalsByName(actor);
  const having = items.filter((item) => int(item.system.rating) > 0);
  // a hero with fewer ranks than the rules take gives up all of them
  const n = Math.min(int(ghostRanks()), having.reduce((all, item) => all + int(item.system.rating), 0));
  const track = (/** @type {string} */ id) => actor.items.find((/** @type {any} */ i) => i.system?.linkToResource && i.system?.resourceId === id);
  const [health, morale] = [track("health"), track("morale")];
  const staying = [...[...actor.items].filter((i) => i.type === "investigativeAbility" && int(i.system.rating) > 0), morale, health].filter(Boolean);
  const rows = having.map((item) => staysLine(item, itemColor(item))).join("");
  const title = t("Ghost");
  const got = await ask(title, `${boardHead({ name: title, who: actor.name, color: "var(--sots-extras-ink)", icon: "icons/svg/mystery-man.svg" })}${legend({ GhostKeeps: "ghost", BodyKeeps: "lost" })}
<p class="sots-soul-count" aria-live="polite"></p>${rows}
<div class="sots-soul-locked">${stayingLines(staying.filter((i) => i !== morale && i !== health), morale, health)}</div>`, t("Part"), {}, {
    cls: "sots-ghost-board",
    width: WIDTHS.form,
    follow: (form) => {
      const count = () => {
        let gone = 0;
        for (const input of /** @type {NodeListOf<HTMLInputElement>} */ (form.querySelectorAll("input[type=range]"))) {
          const [stays, life] = [int(input.value), int(input.max)];
          // those the GM takes by hand are beyond the ranks the rules take
          if (!input.closest("[data-lock]")) gone += life - stays;
          const shown = input.parentElement?.querySelector("[data-pips]");
          const there = Math.min(stays, int(input.dataset.there));
          if (shown) shown.innerHTML = pips(there, "ghost") + pips(stays - there, /** @type {keyof typeof SOULS} */ (input.dataset.rest)) + pips(life - stays, "lost");
          const out = input.closest(".sots-soul")?.querySelector("output");
          if (out) out.value = `${stays} / ${life}`;
        }
        const says = form.querySelector(".sots-soul-count");
        const goneWord = () => {
          if (gone === n) return "GoneAll";
          return gone < n ? "GoneMore" : "GoneOver";
        };
        if (says) says.innerHTML = `<b>${gone} / ${n}</b> ${esc(t(goneWord(), { n: Math.abs(n - gone) }))}`;
      };
      form.addEventListener("input", count);
      count();
    },
  });
  if (!got) return;
  /** @type {Ghost} */
  const ghost = { body: false, ranks: Object.fromEntries(items.map((item) => {
    const life = int(item.system.rating);
    return [item.id, { life, given: Math.max(0, life - int(got[`stays.${item.id}`])) }];
  })) };
  const byHand = staying.map((item) => ({ item, stays: int(got[`stays.${item.id}`] ?? item.system.rating) })).filter(({ item, stays }) => stays < int(item.system.rating));
  const changes = await inTurn(actor, async () => {
    const made = await writeRanks(actor, ghost, {});
    for (const { item, stays } of byHand) made.push(...(await change(item, { "system.rating": stays, "system.pool": Math.min(int(item.system.pool), stays) })));
    for (const id of [/** @type {any} */ (CONFIG).specialStatusEffects.DEFEATED, "unconscious", "bleeding"]) await mark(actor, id, false);
    return made;
  });
  const spirit = onNow(actor, "aSpirit") ? null : kindOf("aSpirit");
  const made = spirit ? [String((await putOn(actor, spirit)).uuid)] : [];
  const said = byHand.map((x) => x.item.name).join(", ");
  await tell(actor, `<p>${esc(t("GhostDid", { name: actor.name }))}</p>${said ? `<p>${esc(words("Lock")("How", { what: said }))}</p>` : ""}${button("ghost", t("NextBody"))}`, { changes, made, flags: { fate: { actor: actor.uuid } } });
}

/**
 * The GM puts a ghost into a body: the ranks it lends, beside the ghost's own, and its Health.
 * @param {any} actor
 * @param {Ghost} was
 */
async function takeBody(actor, was) {
  const n = int(ghostRanks());
  const items = generalsByName(actor);
  const health = actor.items.find((/** @type {any} */ i) => i.system?.linkToResource && i.system?.resourceId === "health");
  const own = (/** @type {any} */ item) => {
    const r = mayHold(was.ranks, item.id);
    return r ? hostRank({ ...r, body: 0, pool: 0 }).rating : 0;
  };
  const step = (/** @type {number} */ by, /** @type {string} */ tip) => `<button type="button" class="sots-stack-step" data-stack="${by}" aria-label="${esc(tip)}">${by > 0 ? "+" : "−"}</button>`;
  const rows = items.map((item) => `<div class="sots-soul" data-own="${own(item)}" style="--sots-extras-dot: ${esc(itemColor(item))}"><span>${esc(item.name)}</span><span class="sots-split-row" data-bodies></span><span class="sots-stack has-box">${step(-1, t("LessOf", { name: item.name }))}<input class="sots-stack-n" name="body.${esc(item.id)}" type="number" min="0" step="1" value="0" aria-label="${esc(t("bodyOf", { name: item.name }))}">${step(1, t("MoreOf", { name: item.name }))}</span><output></output></div>`).join("");
  const title = t("NextBody");
  const got = await ask(title, `${boardHead({ name: title, who: actor.name, color: "var(--sots-extras-ink)", icon: "icons/svg/mystery-man.svg" })}${legend({ GhostOwn: "ghost", BodyLends: "body" })}${was.taken ? `<p class="sots-roll-missing">${esc(t("BodyTwice", { name: actor.name }))}</p>` : ""}
<p class="sots-soul-count" aria-live="polite"></p>${rows}
${stackField({ name: "health", label: t("BodyHealth"), value: Math.max(0, int(health?.system.rating)), color: paletteColor("health") })}<p class="hint">${esc(t("BodyHint"))}</p>`, t("Do"), {}, {
    cls: "sots-ghost-board",
    width: WIDTHS.form,
    follow: (form) => {
      const count = () => {
        let lent = 0;
        for (const row of /** @type {NodeListOf<HTMLElement>} */ (form.querySelectorAll(".sots-soul"))) {
          const [mine, theirs] = [int(row.dataset.own), Math.max(0, int(row.querySelector("input")?.value))];
          lent += theirs;
          const shown = row.querySelector("[data-bodies]");
          if (shown) shown.innerHTML = pips(mine, "ghost") + pips(theirs, "body");
          const out = row.querySelector("output");
          if (out) out.value = String(mine + theirs);
        }
        const says = form.querySelector(".sots-soul-count");
        const lentWord = () => {
          if (lent === n) return "LentAll";
          return lent < n ? "LentMore" : "LentOver";
        };
        if (says) says.innerHTML = `<b>${lent} / ${n}</b> ${esc(t(lentWord(), { n: Math.abs(n - lent) }))}`;
      };
      form.addEventListener("input", count);
      count();
    },
  });
  if (!got) return;
  const changes = await inTurn(actor, async () => {
    const made = await writeRanks(actor, { ...was, body: true, taken: true }, Object.fromEntries(items.map((item) => [item.id, got[`body.${item.id}`]])));
    if (health) made.push(...(await change(health, { "system.pool": int(got.health) })));
    return made;
  });
  await tell(actor, `<p>${esc(t("BodyDid", { name: actor.name }))}</p>`, { changes });
}

/**
 * Plays a dead hero on as a ghost: first it parts from its body, then it takes another.
 * @param {any} actor
 */
export function playGhost(actor) {
  const ghost = ghostOf(actor);
  return ghost ? takeBody(actor, ghost) : partGhost(actor);
}

/**
 * A ghost whose Health or Morale fell below 0 is out of the body, and has its own ranks alone.
 * @param {any} actor
 */
export async function leaveBody(actor) {
  const ghost = ghostOf(actor);
  if (!ghost) return;
  const changes = await inTurn(actor, () => writeRanks(actor, { ...ghost, body: false }, {}));
  await tell(actor, `<p>${esc(t("Out", { name: actor.name }))}</p>${button("ghost", t("NextBody"))}`, { changes, flags: { fate: { actor: actor.uuid } } });
}

/**
 * @param {HTMLButtonElement} clicked
 */
function onClick(clicked) {
  const pressed = /** @type {HTMLElement|null} */ (clicked.closest("[data-sots-fate]") ?? null);
  if (!pressed || !game.user?.isGM) return;
  const message = messageOf(pressed);
  const actor = /** @type {any} */ (foundry.utils.fromUuidSync(String(message?.getFlag(MODULE_ID, "fate")?.actor ?? "")));
  if (!actor) return;
  const what = pressed.dataset.sotsFate;
  if (what === "heir") {
    void handOn(actor);
    return;
  }
  if (what === "ghost") {
    void playGhost(actor);
    return;
  }
  if (what === "again") {
    void message.update({ content: card(asked(actor)) });
    return;
  }
  void settle(message, actor, /** @type {Fate} */ (what));
}

export function registerFate() {
  onPress("[data-sots-fate]", onClick);
  // a new scene, and a ghost may take a new body
  Hooks.on("updateScene", (/** @type {any} */ _scene, /** @type {any} */ changes) => {
    if (changes.active === true && game.users?.activeGM?.isSelf) for (const actor of game.actors.contents) if (ghostOf(actor)?.taken) void /** @type {any} */ (actor).update({ [`flags.${MODULE_ID}.ghost.taken`]: false });
  });
  // what became of a hero is the GM's to say
  onCard((message, html) => {
    if (message.getFlag(MODULE_ID, "fate") && !game.user?.isGM) for (const b of html.querySelectorAll("[data-sots-fate]")) b.remove();
  });
}
