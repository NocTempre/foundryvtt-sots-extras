/**
 * The name an adventure's scenes, clues and progress go by: its book's, or,
 * where a book holds more than one, the book's and its entry's. Pure, so the
 * unit tests check it without Foundry.
 */

/**
 * @param {{book: {id: string}, entries: Record<string, {kind: string}>}} reg
 * @param {string} key the adventure's entry
 */
export const scopeOf = (reg, key) => (Object.values(reg.entries).filter((e) => e.kind === "adventure").length > 1 ? `${reg.book.id}.${key}` : reg.book.id);

/** The book an adventure's name belongs to. */
export const bookIn = (/** @type {string|null|undefined} */ scope) => (scope ?? "").split(".")[0] ?? "";

/**
 * A scene's or clue's key in the review: a scene's number says which one only within its adventure.
 * @param {{book: {id: string}, entries: Record<string, {kind: string}>}} reg
 * @param {string} key the adventure's entry
 * @param {string} own `scene:<n>` or `clue:<key>`
 */
export const reviewKey = (reg, key, own) => (scopeOf(reg, key) === reg.book.id ? own : `${key}/${own}`);

/**
 * What the GM left unchecked in one adventure, by the keys its scenes and clues go by in it.
 * @param {{book: {id: string}, entries: Record<string, {kind: string}>}} reg
 * @param {string} key the adventure's entry
 * @param {Set<string>} unchecked
 */
export const leftIn = (reg, key, unchecked) => (scopeOf(reg, key) === reg.book.id ? unchecked : new Set([...unchecked].flatMap((k) => (k.startsWith(`${key}/`) ? [k.slice(key.length + 1)] : []))));
