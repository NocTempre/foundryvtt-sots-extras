/**
 * A hero template's lists as ranks: "Juggling 2, Whistling 1" a name and a
 * number at a time. Pure, so the unit tests check it.
 */
import { textOf } from "../text.mjs";

/**
 * A list's names and ranks. The label a group opens with ("Loud Abilities:")
 * parts it from the group before; what stands in brackets after a rank is left out.
 * @param {unknown} text
 * @returns {{name: string, rank: number}[]}
 */
export const ranksIn = (text) =>
  textOf(text).replaceAll(/\s+/gu, " ").replaceAll(/(?:[A-Z][\w'’-]* )?Abilities:|Allegiances:/gu, ",").split(",").flatMap((part) => {
    const m = /^(?<name>.+?) (?<n>\d+)(?: \(.*\))?$/u.exec(part.trim());
    return m ? [{ name: String(m[1]), rank: Number(m[2]) }] : [];
  });

/**
 * A list of Allegiances, each for or against the hero.
 * @param {unknown} text
 * @returns {{name: string, side: "for"|"against", rating: number}[]}
 */
export const sidesIn = (text) => ranksIn(text).map(({ name, rank }) => ({ name: name.replace(/^(?:ally|enemy)\s*:\s*/iu, ""), side: /^enemy\s*:/iu.test(name) ? "against" : "for", rating: rank }));
