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
  const plain = name.toLowerCase().replace(/[\u2018\u2019]/gu, "'").replace(/\s+/gu, " ").trim();
  return ((plain.startsWith("the ") ? plain.slice("the ".length) : plain)).replace(/s$/u, "");
}
