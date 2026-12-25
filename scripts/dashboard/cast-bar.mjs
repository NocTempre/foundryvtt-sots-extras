/**
 * The scene screen's bar: everyone in the scene on one row of like cards, the
 * heroes first. The GM adds people with the plus or by a drop on the row,
 * takes them out with a card's cross, shows or hides them with its eye and
 * moves them by dragging. Who is in the scene is kept on the Scene itself:
 * its tokens (who.mjs), and the heroes it leaves out (party.mjs).
 */
import { bringIn, moveTo, peopleIn, setHidden, takeOut } from "../adventure/who.mjs";
import { moved } from "../adventure/who-math.mjs";
import { heroesHere, partyHeroes, setAway, setMember, setOrder, setUnseen } from "../party.mjs";
import { inTurn } from "../sheet/writes.mjs";
import { words } from "../text.mjs";
import { sideOf } from "./spirit.mjs";

const t = words("Dashboard.Cast");

/** @param {string} name */
export const initial = (name) => name.trim().charAt(0).toUpperCase();

/**
 * A picture of someone, or "" for the stand-in Foundry or the system gives
 * everyone, so their tile shows an initial instead.
 * @param {string|null|undefined} src
 */
export const art = (src) => (/^\/?(?:icons\/svg\/|systems\/)/u.test(src ?? "") ? "" : (src ?? ""));

/** What a card's cross and eye say. */
export const cardWords = (/** @type {string} */ name, /** @type {boolean} */ hidden) => ({ leave: t("Leave", { name }), eye: t(hidden ? "Reveal" : "Hide", { name }) });

/** The same for someone who can speak: one hidden speaks as "Hidden", unless the GM gives their name. */
const speakWords = (/** @type {string} */ name, /** @type {boolean} */ hidden, /** @type {boolean} */ speaking) => ({ ...cardWords(name, hidden), speaking, speak: t(hidden ? "SpeakHidden" : "Speak", { name }) });

/**
 * Whoever speaks, as this seat reads them: while their eye is shut the players
 * read "Hidden" and see a shape, unless the GM names them for the line.
 * @template {{uuid: string, name: string, img: string, named?: boolean}} S
 * @param {S|null|undefined} speaker
 * @param {any} scene
 * @returns {(S & {veiled?: boolean, as?: {hidden: boolean}})|null|undefined} veiled: drawn as a shape; as: what the GM picks between
 */
export function heardAs(speaker, scene) {
  if (!speaker || !peopleIn(scene).find((p) => p.uuid === speaker.uuid)?.hidden) return speaker;
  if (game.user?.isGM) return { ...speaker, as: { hidden: !speaker.named } };
  return speaker.named ? speaker : { ...speaker, name: t("Hidden"), img: "", veiled: true };
}

/**
 * The cards of everyone in a scene but the heroes.
 * @param {any} scene
 * @param {string|undefined} speaker who is speaking, by uuid
 * @param {boolean} gm whether the hidden are shown too
 */
export const castCards = (scene, speaker, gm) =>
  peopleIn(scene, gm).map(({ id, uuid, actor, name, hidden, foe, many }) => ({ id, uuid, name, img: art(actor.img), initial: initial(name), hidden, foe, many: many > 1 ? `×${many}` : "", ...speakWords(name, hidden, Boolean(speaker) && speaker === uuid), ...sideOf(actor) }));

/**
 * Whom the plus offers: everyone not in the scene, the adventure's own people and the heroes first, the party's before the others.
 * @param {any} scene
 * @param {string[]} own the adventure's people, by uuid
 */
export function offered(scene, own) {
  const here = new Set([...heroesHere(scene), ...peopleIn(scene).map((p) => p.actor)]);
  const party = partyHeroes();
  const rest = /** @type {any[]} */ (game.actors?.contents ?? []).filter((a) => a.type !== "party" && !here.has(a)).toSorted((a, b) => a.name.localeCompare(b.name));
  const groupOf = (/** @type {any} */ a) => {
    if (party.includes(a)) return "party";
    if (own.includes(a.uuid)) return "adventure";
    return a.type === "pc" ? "heroes" : "all";
  };
  return ["adventure", "party", "heroes", "all"]
    .map((key) => ({ label: t(`Group.${key}`), people: rest.filter((a) => groupOf(a) === key).map((a) => ({ uuid: String(a.uuid), name: String(a.name), img: art(a.img), initial: initial(a.name) })) }))
    .filter((g) => g.people.length);
}

/** An actor of the world: one from a compendium is imported, once. */
function inWorld(/** @type {any} */ actor) {
  if (!actor.pack) return actor;
  return game.actors?.find((/** @type {any} */ a) => a._stats?.compendiumSource === actor.uuid) ?? /** @type {any} */ (game.actors).importFromCompendium(game.packs?.get(actor.pack), actor.id);
}

/**
 * Puts someone in a scene, or moves whoever is in it. A hero from outside the party joins it.
 * @param {any} scene
 * @param {any} from their actor
 * @param {string} [before] whose card theirs goes before, by actor id; nobody's puts it last
 */
export const place = (scene, from, before) =>
  inTurn(scene, async () => {
    if (from?.documentName !== "Actor" || from.type === "party") return;
    const actor = await inWorld(from);
    const id = String(actor.id);
    if (actor.type === "pc") {
      if (!partyHeroes().includes(actor)) await setMember(id, true);
      if (!heroesHere(scene).includes(actor)) await setAway(scene, id, false);
      if (before !== undefined) await setOrder(moved(heroesHere(scene).map((a) => String(a.id)), id, before));
      return;
    }
    if (!peopleIn(scene).some((p) => p.id === id)) await bringIn(scene, [actor]);
    if (before !== undefined) await moveTo(scene, id, before);
  });

/** Takes someone out of a scene: a hero stays in the party, anyone else in the world. */
export const leave = (/** @type {any} */ scene, /** @type {any} */ actor) => inTurn(scene, () => (actor.type === "pc" ? setAway(scene, actor.id, true) : takeOut(scene, actor.id)));

/** Shows someone in a scene to the players, or hides them. */
export const turnEye = (/** @type {any} */ scene, /** @type {any} */ actor, /** @type {boolean} */ hidden) =>
  inTurn(scene, async () => {
    if (actor.type === "pc") await setUnseen(scene, actor.id, hidden);
    await setHidden(scene, actor.id, hidden);
  });

/**
 * The card one dropped at a point goes before: the first of its own kind whose middle is past it.
 * @param {HTMLElement} bar
 * @param {number} x
 * @param {boolean} hero
 */
const cardPast = (bar, x, hero) =>
  /** @type {HTMLElement[]} */ ([...bar.querySelectorAll(".sots-screen-tile")]).filter((el) => el.classList.contains("is-hero") === hero).find((el) => {
    const { left, width } = el.getBoundingClientRect();
    return x < left + width / 2;
  });

/**
 * Lets the row be dragged along and dropped on.
 * @param {HTMLElement} bar
 */
function wireDrags(bar) {
  const mark = (/** @type {HTMLElement|undefined} */ at) => {
    for (const el of bar.querySelectorAll(".is-before")) if (el !== at) el.classList.remove("is-before");
    at?.classList.add("is-before");
  };
  const clear = () => {
    bar.classList.remove("is-over");
    mark(undefined);
  };
  const cardAt = (/** @type {Event} */ event) => /** @type {HTMLElement} */ (event.target).closest(".sots-screen-tile");
  // on the canvas a card places a token, as one from the actors directory does
  bar.addEventListener("dragstart", (event) => {
    const card = cardAt(event);
    if (!card) return;
    card.classList.add("is-held");
    event.dataTransfer?.setData("text/plain", JSON.stringify({ type: "Actor", uuid: card.getAttribute("data-actor") }));
  });
  bar.addEventListener("dragend", (event) => {
    cardAt(event)?.classList.remove("is-held");
    clear();
  });
  bar.addEventListener("dragover", (event) => {
    event.preventDefault();
    const held = bar.querySelector(".is-held");
    if (held) mark(cardPast(bar, event.clientX, held.classList.contains("is-hero")));
    else bar.classList.add("is-over");
  });
  bar.addEventListener("dragleave", (event) => {
    if (!bar.contains(/** @type {Node|null} */ (event.relatedTarget))) clear();
  });
  bar.addEventListener("drop", (event) => {
    event.preventDefault();
    event.stopPropagation();
    clear();
    const data = /** @type {any} */ (foundry.applications.ux.TextEditor.implementation.getDragEventData(event));
    if (data?.type !== "Actor" || !data.uuid) return;
    const { clientX } = event;
    // read now: a bar that draws the same in another scene keeps its element, with that scene's id
    const scene = game.scenes?.get(bar.dataset.scene ?? "");
    void foundry.utils.fromUuid(data.uuid).then((/** @type {any} */ actor) => actor && place(scene, actor, cardPast(bar, clientX, actor.type === "pc")?.dataset.id ?? ""));
  });
}

/** What the plus shows while its list is open: the text to find people by. */
/** @typedef {{open: boolean, find: string}} Adding */

/**
 * Narrows the plus's list to the names typed, and adds the first with Enter.
 * @param {HTMLElement} list
 * @param {Adding} adding
 * @param {() => void} close
 */
function wireList(list, adding, close) {
  const input = /** @type {HTMLInputElement} */ (list.querySelector("input[name=who]"));
  const narrow = () => {
    const find = adding.find.trim().toLocaleLowerCase();
    for (const row of /** @type {NodeListOf<HTMLElement>} */ (list.querySelectorAll("[data-action=castAdd]"))) row.hidden = !row.querySelector(".sots-screen-add-name")?.textContent.toLocaleLowerCase().includes(find);
    for (const group of /** @type {NodeListOf<HTMLElement>} */ (list.querySelectorAll("section"))) group.hidden = !group.querySelector("[data-action=castAdd]:not([hidden])");
    /** @type {HTMLElement} */ (list.querySelector(".sots-screen-none")).hidden = Boolean(list.querySelector("section:not([hidden])"));
  };
  input.value = adding.find;
  narrow();
  input.addEventListener("input", () => {
    adding.find = input.value;
    narrow();
  });
  list.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      // Foundry's own Escape would open its menu
      event.stopPropagation();
      close();
    }
    if (event.key === "Enter" && event.target === input) {
      event.preventDefault();
      /** @type {HTMLElement|null} */ (list.querySelector("[data-action=castAdd]:not([hidden])"))?.click();
    }
  });
}

/**
 * Wires the GM's bar as it is drawn.
 * @param {HTMLElement} bar its part, whole
 * @param {Adding} adding
 * @param {() => void} close closes the plus's list
 */
export function wireBar(bar, adding, close) {
  // only the GM's names its Scene
  if (!bar.dataset.scene) return;
  wireDrags(bar);
  const list = /** @type {HTMLElement|null} */ (bar.querySelector(".sots-screen-add-list"));
  if (list) wireList(list, adding, close);
}
