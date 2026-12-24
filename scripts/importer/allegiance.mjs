/**
 * How an Allegiance's name is matched. Pure, so the unit tests check it
 * without Foundry.
 */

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
