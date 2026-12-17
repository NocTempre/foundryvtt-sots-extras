/**
 * What a register's `abilities` entry (the book's lists of abilities) becomes:
 * one note an ability, named as the list names it, the rest of its item the
 * note. An item that names no ability (a sample spend, a Talent: the book
 * sets them off with a bullet of their own) belongs to the ability before it.
 * Pure, so the unit tests check it without Foundry.
 */

/**
 * @param {string[]} items the list's items, one a bullet
 * @param {(name: string) => boolean} isAbility whether a name is an ability's
 * @returns {{name: string, text: string, more: {label: string, text: string}[]}[]}
 */
export function abilityNotesOf(items, isAbility) {
  /** @type {{name: string, text: string, more: {label: string, text: string}[]}[]} */
  const notes = [];
  for (const item of items) {
    const colon = item.indexOf(":");
    const head = colon > 0 ? item.slice(0, colon).trim() : "";
    const text = item.slice(colon + 1).trim();
    if (head && isAbility(head)) notes.push({ name: head, text, more: [] });
    else if (notes.length && text) notes[notes.length - 1].more.push({ label: head, text });
  }
  return notes.filter((n) => n.text);
}
