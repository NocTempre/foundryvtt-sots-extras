/**
 * What a register's `allegiances` entry (the book's list of political
 * factions) becomes: one Allegiance each, named as the list names it, its
 * description the rest of its item. Pure, so the unit tests check it without
 * Foundry.
 */

/**
 * The factions in a list's items. A name ends at the item's colon, or at a
 * comma or bracket before it ("Beta House, keepers of ...").
 * @param {string[]} items
 * @returns {{name: string, text: string}[]}
 */
export function allegiancesOf(items) {
  return items.flatMap((item) => {
    const head = item.match(/^([^:,(]+)/)?.[1]?.trim();
    if (!head || !item.includes(":")) return [];
    const text = item.slice(head.length).replace(/^\s*:\s*/, "").replace(/^\s*,\s*/, "").trim();
    return [{ name: head, text }];
  });
}

/**
 * The key an Allegiance's name matches by, so a pregen's "Hidden Cabals"
 * finds the list's "The Hidden Cabal": case, a leading "The", a plural
 * and the kind of apostrophe do not count.
 * @param {string} name
 */
export function allegianceKey(name) {
  return name
    .toLowerCase()
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/^the\s+/, "")
    .replace(/s$/, "")
    .replace(/\s+/g, " ")
    .trim();
}
