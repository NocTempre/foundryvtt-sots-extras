// Finding things that may not be there: the element around an event's target, an actor by id.

/**
 * The nearest element around a target that matches. The target may be the document, a text node or an element of another window.
 * @param {EventTarget|null|undefined} target
 * @param {string} selector
 * @returns {HTMLElement|null}
 */
export function closestTo(target, selector) {
  return target && "closest" in target && typeof target.closest === "function" ? target.closest(selector) : null;
}

/**
 * The world's actor with an id, if it is still there.
 * @param {unknown} id
 * @returns {any}
 */
export const actorWith = (id) => game.actors?.get(String(id));

/**
 * The document a uuid names, or null once it is gone.
 * @param {any} uuid
 * @returns {any}
 */
export const docAt = (uuid) => foundry.utils.fromUuidSync(String(uuid ?? ""), { strict: false });

/**
 * The chat message with an id, if it is still there.
 * @param {unknown} id
 * @returns {any}
 */
export const messageAt = (id) => game.messages?.get(String(id));

/**
 * What an object holds under a key, or undefined: for a key that may be missing.
 * @template {object} T
 * @template {keyof T} K
 * @param {T} from
 * @param {K} key
 * @returns {T[K]|undefined}
 */
export const mayHold = (from, key) => from[key];

/** Which row of a list something happened on, as the list numbers them. */
export const rowAt = (/** @type {Event} */ event) => closestTo(event.target, "[data-does]")?.getAttribute("data-does") ?? null;
