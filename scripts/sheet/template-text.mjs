/**
 * A hero template's lists as ranks: "Juggling 2, Whistling 1" a name and a
 * number at a time. Pure, so the unit tests check it.
 */

/**
 * A list's names and ranks. The label a group opens with ("Loud Abilities:")
 * parts it from the group before; what stands in brackets after a rank is left out.
 * @param {unknown} text
 * @returns {{name: string, rank: number}[]}
 */
export const ranksIn = (text) =>
  String(text ?? "").replace(/\s+/g, " ").replace(/(?:[A-Z][\w'’-]* )?Abilities:|Allegiances:/g, ",").split(",").flatMap((part) => {
    const m = part.trim().match(/^(.+?) (\d+)(?: \(.*\))?$/);
    return m ? [{ name: String(m[1]), rank: Number(m[2]) }] : [];
  });

/**
 * A list of Allegiances, each for or against the hero.
 * @param {unknown} text
 * @returns {{name: string, side: "for"|"against", rating: number}[]}
 */
export const sidesIn = (text) => ranksIn(text).map(({ name, rank }) => ({ name: name.replace(/^(?:ally|enemy)\s*:\s*/i, ""), side: /^enemy\s*:/i.test(name) ? "against" : "for", rating: rank }));
