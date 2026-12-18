/**
 * The values an adventure scene keeps in its Scene's flag, as data: the
 * scenes it leads to and comes from are whole numbers, its type a trimmed
 * name, and its sections list the keys of the clues found in it. Pure, so
 * the unit tests check it without Foundry.
 */

/**
 * Scene numbers as stored: whole numbers above zero, each once, in the order
 * given. A form hands them over as strings; a flag written before links were
 * lists holds them as text ("2, 3"), read the same way until its next save.
 * @param {unknown} v
 * @returns {number[]}
 */
export function links(v) {
  const list = Array.isArray(v) ? v : typeof v === "string" ? v.split(/[^0-9]+/) : v == null ? [] : [v];
  return [...new Set(list.map(Number).filter((n) => Number.isInteger(n) && n > 0))];
}

/**
 * A scene type as stored: the name, trimmed and single-spaced.
 * @param {unknown} v
 */
export const kindOf = (v) => String(v ?? "").replace(/\s+/g, " ").trim();

/**
 * An update to a scene's flag, made data: links become lists of numbers and
 * the type a trimmed name. Links that change mark them as given, so the map
 * stops guessing them from book order, unless the update itself says
 * whether they were. Only the keys the update names change, whether it gives
 * the flag as an object or as `adventure.outs`-style paths.
 * @param {Record<string, unknown>} flag the module's flags in the update
 * @param {{outs?: unknown, ins?: unknown}} [before] the scene's flag as it was
 * @returns {Record<string, unknown>} the same object, tidied
 */
export function tidy(flag, before = {}) {
  const nested = /** @type {Record<string, unknown>|undefined} */ (flag.adventure && typeof flag.adventure === "object" ? flag.adventure : undefined);
  const same = (/** @type {number[]} */ a, /** @type {unknown} */ b) => String([...a].sort()) === String(links(b).sort());
  let changed = false;
  for (const k of /** @type {const} */ (["outs", "ins"])) {
    if (nested && k in nested) {
      nested[k] = links(nested[k]);
      changed ||= !same(/** @type {number[]} */ (nested[k]), before[k]);
    }
    if (`adventure.${k}` in flag) {
      flag[`adventure.${k}`] = links(flag[`adventure.${k}`]);
      changed ||= !same(/** @type {number[]} */ (flag[`adventure.${k}`]), before[k]);
    }
  }
  if (changed && nested && !("leads" in nested)) nested.leads = true;
  else if (changed && !nested && !("adventure.leads" in flag)) flag["adventure.leads"] = true;
  if (nested && "kind" in nested) nested.kind = kindOf(nested.kind);
  if ("adventure.kind" in flag) flag["adventure.kind"] = kindOf(flag["adventure.kind"]);
  return flag;
}

/**
 * The scene types an adventure uses, each once, sorted.
 * @param {{kind?: string}[]} scenes
 */
export const kindsOf = (scenes) => [...new Set(scenes.map((s) => kindOf(s.kind)).filter(Boolean))].sort((a, b) => a.localeCompare(b));

/** @typedef {{title: string, clues: string[], note?: string}} Section a scene's section (a beat), its clues' keys in the book's order, and whatever else it holds, kept as it is */

/**
 * A scene's sections with a clue's key taken out of every one.
 * @param {Section[]} sections
 * @param {string} key
 * @returns {Section[]}
 */
export const withoutClue = (sections, key) => sections.map((s) => ({ ...s, clues: s.clues.filter((k) => k !== key) }));

/**
 * A scene's sections with a clue's key added once: to the section of the
 * title the clue names, else to the first, else to a new section titled as
 * the scene.
 * @param {Section[]} sections
 * @param {string} key
 * @param {string} section the clue's section title
 * @param {string} scene the scene's title
 * @returns {Section[]}
 */
export function withClue(sections, key, section, scene) {
  const out = sections.map((s) => ({ ...s, clues: [...s.clues] }));
  if (out.some((s) => s.clues.includes(key))) return out;
  const home = out.find((s) => s.title === section) ?? out[0];
  if (home) home.clues.push(key);
  else out.push({ title: scene, clues: [key] });
  return out;
}
