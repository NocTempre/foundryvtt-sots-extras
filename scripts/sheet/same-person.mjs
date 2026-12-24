/**
 * Actors who are one person: a hero years younger, a ghost and the body it
 * left, someone in another shape. Each keeps the same id in its own flag, and
 * what it is to the others; the sheets show the rest from that. It is a link
 * and nothing more: no points and no ranks pass between them.
 */
import { boardHead } from "./board-parts.mjs";
import { MODULE_ID } from "./pack.mjs";
import { ask } from "./rolls.mjs";
import { esc, words } from "../text.mjs";
import { WIDTHS } from "../window-size.mjs";

/** The flag on each of them: whose person it is, and as what. */
const SELF = "self";
/** What an actor can be to the others. */
const KINDS = ["now", "younger", "older", "ghost", "body", "form"];
const t = words("Same");
const selfOf = (/** @type {any} */ actor) => /** @type {{id?: string, as?: string}} */ (actor?.getFlag(MODULE_ID, SELF) ?? {});
const kindOf = (/** @type {any} */ actor) => {
  const as = (selfOf(actor).as ?? "");
  return KINDS.includes(as) ? as : "now";
};

/**
 * The other actors who are the same person, whoever may see them.
 * @param {any} actor
 * @returns {any[]}
 */
function others(actor) {
  const { id } = selfOf(actor);
  if (!id) return [];
  return (game.actors?.filter((/** @type {any} */ a) => a.id !== actor.id && selfOf(a).id === id) ?? []).sort((/** @type {any} */ a, /** @type {any} */ b) => a.name.localeCompare(b.name));
}

/**
 * The line under a name; null for one who is nobody else. A player reads only of those they may see.
 * @param {any} actor
 */
export function sameView(actor) {
  const who = others(actor).filter((a) => a.testUserPermission(game.user, "LIMITED")).map((a) => ({ id: a.id, name: a.name, as: t(`Kind.${kindOf(a)}`) }));
  return who.length ? { who, gm: Boolean(game.user?.isGM) } : null;
}

const row = (/** @type {any} */ actor, /** @type {string} */ as, /** @type {boolean} */ own) => `<div class="sots-same-row" data-who="${esc(actor.id)}"><img class="sots-same-face" src="${esc(actor.img)}" alt=""><b>${esc(actor.name)}</b><select name="as.${esc(actor.id)}" aria-label="${esc(actor.name)}">${KINDS.map((k) => `<option value="${k}" ${k === as ? "selected" : ""}>${esc(t(`Kind.${k}`))}</option>`).join("")}</select>${own ? "<span></span>" : `<button type="button" class="sots-remove" data-same-off aria-label="${esc(t("Off", { name: actor.name }))}"><i class="fa-solid fa-xmark"></i></button>`}</div>`;

/**
 * Keeps who is the same person as an actor, each with what they are; the ones left out are nobody else again.
 * @param {any} actor
 * @param {Record<string, string>} kinds by actor id
 */
async function keep(actor, kinds) {
  const id = selfOf(actor).id ?? foundry.utils.randomID();
  const gone = others(actor).filter((a) => !(a.id in kinds));
  const alone = Object.keys(kinds).length < 2;
  for (const a of alone ? [...gone, actor] : gone) if (selfOf(a).id) await a.unsetFlag(MODULE_ID, SELF);
  if (!alone) for (const [who, as] of Object.entries(kinds)) await /** @type {any} */ (game.actors?.get(who))?.setFlag(MODULE_ID, SELF, { id, as });
}

/**
 * The GM's window: who is the same person, what each one is, and a copy to begin another from.
 * @param {any} actor
 * @returns {Promise<void>}
 */
async function linkSame(actor) {
  const linked = [actor, ...others(actor)];
  const free = (game.actors?.filter((/** @type {any} */ a) => ["pc", "npc"].includes(a.type)) ?? []).sort((/** @type {any} */ a, /** @type {any} */ b) => a.name.localeCompare(b.name));
  const got = await ask(t("Title"), `${boardHead({ name: t("Title"), who: actor.name })}
<div data-same>${linked.map((a) => row(a, kindOf(a), a === actor)).join("")}</div>
<div class="form-group"><label>${esc(t("Add"))}</label><select data-same-add aria-label="${esc(t("Add"))}"><option value="">${esc(t("Pick"))}</option>${free.map((/** @type {any} */ a) => `<option value="${esc(a.id)}">${esc(a.name)}</option>`).join("")}</select></div><p class="hint">${esc(t("Hint"))}</p>`, t("Save"), { copy: t("Copy") }, {
    cls: "sots-same-board",
    width: WIDTHS.note,
    follow: (form) => {
      const rows = /** @type {HTMLElement} */ (form.querySelector("[data-same]"));
      const add = /** @type {HTMLSelectElement} */ (form.querySelector("[data-same-add]"));
      const show = () => {
        for (const o of add.options) o.hidden = Boolean(o.value && rows.querySelector(`[data-who="${CSS.escape(o.value)}"]`));
      };
      add.addEventListener("change", () => {
        const one = game.actors?.get(add.value);
        if (one) rows.insertAdjacentHTML("beforeend", row(one, kindOf(one), false));
        add.value = "";
        show();
      });
      rows.addEventListener("click", (event) => {
        const off = /** @type {HTMLElement} */ (event.target).closest("[data-same-off]");
        off?.closest("[data-who]")?.remove();
        show();
      });
      show();
    },
  });
  if (!got) return;
  const kinds = Object.fromEntries(Object.entries(got).filter(([k]) => k.startsWith("as.")).map(([k, as]) => [k.slice("as.".length), String(as)]));
  if (!got.copy) {
    await keep(actor, kinds);
    return;
  }
  // a copy is a ghost in nobody's body, whatever the first one is
  const first = actor.toObject();
  delete first._id;
  delete first.flags?.[MODULE_ID]?.ghost;
  delete first.flags?.[MODULE_ID]?.import;
  const made = /** @type {any} */ (await foundry.documents.Actor.create({ ...first, name: game.i18n?.format("DOCUMENT.CopyOf", { name: actor.name }) ?? actor.name }));
  if (!made) return;
  await keep(actor, { ...kinds, [made.id]: "form" });
  // what the copy is, is still to be said
  await linkSame(actor);
}

/** Opens the other one's sheet, from the line. */
export const openSame = (/** @type {PointerEvent} */ _event, /** @type {HTMLElement} */ target) => {
  void /** @type {any} */ (game.actors?.get(String(target.dataset.who)))?.sheet.render({ force: true });
};

/**
 * Opens the GM's window for the sheet it is pressed on.
 * @this {any}
 */
export function onLinkSame() {
  void linkSame(this.document);
}

export function registerSamePerson() {
  Hooks.on(/** @type {any} */ ("getHeaderControlsActorSheetV2"), (/** @type {any} */ app, /** @type {any[]} */ controls) => {
    if (game.user?.isGM && app.options.actions?.linkSame && !app.document.pack) controls.push({ icon: "fa-solid fa-link", label: "SOTS-EXTRAS.Same.Title", action: "linkSame" });
  });
  // the line stands on every one of their sheets: what changes one is drawn on the others
  const draw = (/** @type {string} */ id) => {
    for (const app of foundry.applications.instances.values()) {
      const { document: actor, options } = /** @type {any} */ (app);
      if (options.actions?.linkSame && actor && selfOf(actor).id === id) void app.render();
    }
  };
  /** @type {Map<string, string>} whose person each actor was, for one that is unlinked */
  const were = new Map();
  Hooks.on("preUpdateActor", (/** @type {any} */ actor) => {
    were.set(actor.id, selfOf(actor).id ?? "");
  });
  Hooks.on("updateActor", (/** @type {any} */ actor, /** @type {any} */ changes) => {
    const flags = changes.flags?.[MODULE_ID];
    if (!("name" in changes) && !(flags && (SELF in flags || `-=${SELF}` in flags))) return;
    for (const id of new Set([selfOf(actor).id, were.get(actor.id)])) if (id) draw(id);
  });
  Hooks.on("deleteActor", (/** @type {any} */ actor) => {
    const { id } = selfOf(actor);
    if (id) draw(id);
  });
}
