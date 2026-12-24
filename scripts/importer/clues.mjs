/**
 * The adventure as typed scenes and clues, for the GM dashboard: each scene's
 * sections, and in them every clue with the abilities or Allegiances that
 * find it, whether it is core, and the follow-up clues it opens. Read from
 * the blocks the adventure flow gives, so it needs no page positions of its
 * own. Pure, so the unit tests check it without Foundry.
 */
import { countIn, perHeroIn } from "../rules/muster-math.mjs";

/** @typedef {import("./adventure.mjs").Block} Block */
/**
 * @typedef {object} CluePatterns how the book writes a clue's head
 * @property {string} scene a chapter heading that opens a scene, its number in group 1
 * @property {string} general a lead anyone finds
 * @property {string} core the tag that marks a core clue; a condition printed inside it is group 1
 * @property {string} ally an Allegiance that finds a clue, before its name
 * @property {string} [follow] the bullet glyph of a follow-up clue, where the book prints one of its own
 * @property {string} [path] how a GM note says where a clue leads: the scene's number in group 1, and in group 2 the number of a beat in it
 * @property {string} any every ability of a group finds it, the group's name in group 1
 * @property {Record<string, string>} [aliases] other names the book prints for an ability, each with the sheet's name
 * @property {string[]} [wild] abilities, by name, that find a core clue in any scene
 * @property {string} [revelation] a section heading whose first paragraph says what the scene reveals
 * @property {{within: string, next: string, name: string}} [places] where a scene goes round a building: the heading its rooms are told under, the heading that ends them, and how a paragraph names the room it opens, in group 1
 */
/**
 * @typedef {object} Clue
 * @property {string} id stable within its book: its scene and a hash of who finds it and what they learn, so a better reading of the page elsewhere does not move it
 * @property {string[]} abilities the sheet keys of the abilities that find it
 * @property {string[]} allegiances the Allegiances that find it, by name
 * @property {boolean} general anyone finds it
 * @property {boolean} core the adventure moves on through it
 * @property {boolean} together the abilities are used together, not any one of them
 * @property {string} text what the finder learns, as players may see it
 * @property {string} [gm] the book's notes for the GM, kept out of what players see
 * @property {string} [note] a condition the book puts on finding it
 * @property {string} [after] the clue it follows from
 * @property {string[]} [also] other clues that open it too
 * @property {string[]} [must] those of `after` and `also` that are mandatory
 * @property {number} [need] how many of the others open it; 1 while unset
 * @property {string} [lead] what the table is told freely, that says there is something to ask about
 * @property {number} [rank] the rating an ability needs to find it; 1 while unset
 * @property {string[]} [meant] the heroes it is for, by actor id; anyone's while unset
 * @property {string} [fact] a name shared by clues that teach the same thing: finding one settles the others
 * @property {number[]} [scenes] the scenes it leads to, by number
 * @property {string[]} [beats] the beats it leads to, by id
 * @property {boolean|null} [showSkills] whether players see what finds it; null goes by the table's setting
 * @property {boolean|null} [showCore] whether players see it is core; null goes by the table's setting
 */
/** @typedef {{title: string, clues: Clue[], note?: string, place?: boolean, montage?: boolean}} Section a beat: its heading, its clues and the prose under it for the GM; place: a room or the like, gone to in any order; montage: told round the table */
/** @typedef {{n: number, title: string, from: number, sections: Section[], revelation?: string, fights?: {title: string, foes: string[]}[]}} TypedScene the scene's number, title, first page, clues and what it reveals, and the foes whose stat blocks stand in it, by the beat they stand in */

/**
 * An ability's name as a pattern: case, the kind of apostrophe, a dropped
 * possessive and "and" for "&" do not count, as books spell them more than
 * one way.
 * @param {string} name
 */
const namePattern = (name) =>
  new RegExp(
    "^" +
      name
        .replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
        .replace(/['‘’]s\b/g, "(?:['‘’]s)?")
        .replace(/&/g, "(?:&|and)"),
    "i",
  );

/**
 * A clue's text without the book's bracketed notes for the GM, and those notes.
 * @param {string} text
 * @returns {{text: string, gm?: string}}
 */
function split(text) {
  const notes = [...text.matchAll(/\[([^\]]*)\]/g)].map((m) => m[1].trim()).filter(Boolean);
  const plain = text.replace(/\s*\[[^\]]*\]/g, "").replace(/\s+([.,;:])/g, "$1").trim();
  return notes.length ? { text: plain, gm: notes.join("; ") } : { text: plain };
}

/**
 * A clue's head, read against the sheet's ability names: who finds it, and
 * whether it is core. Null when the line is not a clue.
 * @param {string} line
 * @param {{key: string, name: string, group?: string}[]} abilities
 * @param {CluePatterns} patterns
 * @returns {{abilities: string[], allegiances: string[], general: boolean, core: boolean, together: boolean, text: string, gm?: string, note?: string}|null}
 */
export function clueHead(line, abilities, patterns) {
  const general = line.match(new RegExp(`^(?:${patterns.general})`));
  if (general) {
    const rest = line.slice(general[0].length);
    const core = rest.match(new RegExp(`^\\s*${patterns.core}`));
    const after = core ? rest.slice(core[0].length) : rest;
    if (!/^\s*:/.test(after)) return null;
    return { abilities: [], allegiances: [], general: true, core: Boolean(core), together: false, ...split(after.replace(/^\s*:\s*/, "")) };
  }
  // longest names first, so "Know Monstrosities" is not read as a shorter one
  const also = Object.entries(patterns.aliases ?? {}).flatMap(([name, of]) => abilities.filter((a) => a.name === of).map((a) => ({ ...a, name })));
  const names = [...abilities, ...also].sort((a, b) => b.name.length - a.name.length).map((a) => ({ ...a, re: namePattern(a.name) }));
  /** @type {string[]} */
  const found = [];
  /** @type {string[]} */
  const allies = [];
  let rest = line;
  let together = false;
  for (;;) {
    const ally = rest.match(new RegExp(`^${patterns.ally}\\s*:\\s*`));
    if (ally) {
      // an Allegiance's name runs to the next "or", comma, tag, bracket or colon
      const name = rest.slice(ally[0].length).match(/^(.+?)(?=\s+or\s+|,|\s*\[|\s*\(|\s*:)/);
      if (!name) return null;
      allies.push(name[1].trim());
      rest = rest.slice(ally[0].length + name[1].length);
    } else {
      const group = rest.match(new RegExp(`^${patterns.any}`, "i"));
      if (group) {
        const members = abilities.filter((a) => a.group?.toLowerCase() === group[1].toLowerCase());
        if (!members.length) return null;
        found.push(...members.map((a) => a.key));
        rest = rest.slice(group[0].length);
      } else {
        const hit = names.map((a) => ({ a, m: rest.match(a.re) })).find((x) => x.m);
        if (!hit?.m) break;
        found.push(hit.a.key);
        rest = rest.slice(hit.m[0].length);
      }
    }
    const sep = rest.match(/^\s*(?:,\s*or|,|or|and)\s+/);
    if (!sep) break;
    if (/and/.test(sep[0])) together = true;
    rest = rest.slice(sep[0].length);
  }
  if (!found.length && !allies.length) return null;
  const tag = () => {
    const m = rest.match(new RegExp(`^\\s*${patterns.core}`));
    if (m) rest = rest.slice(m[0].length);
    return m;
  };
  // the core tag first: a book may print it in brackets, as it does a condition
  const early = tag();
  // a condition in brackets, such as only when the Heroes ask
  const note = early?.[1] ? early : rest.match(/^\s*\(([^)]*)\)/);
  if (note && note !== early) rest = rest.slice(note[0].length);
  const core = early ?? tag();
  if (!/^\s*:/.test(rest)) return null;
  const clue = { abilities: [...new Set(found)], allegiances: allies, general: false, core: Boolean(core), together, ...split(rest.replace(/^\s*:\s*/, "")) };
  return note ? { ...clue, note: note[1].trim() } : clue;
}

/**
 * The scenes and their clues. A clue is a bulleted line whose head names who
 * finds it; a follow-up bullet belongs to the clue above it.
 * @param {Block[]} blocks
 * @param {{key: string, name: string, group?: string}[]} abilities
 * @param {CluePatterns} patterns
 * @param {string[]} [foes] names of foes whose statblock headings sit in a section without starting one
 * @returns {TypedScene[]}
 */
export function typedScenes(blocks, abilities, patterns, foes = []) {
  const scene = new RegExp(patterns.scene);
  /** @type {TypedScene[]} */
  const scenes = [];
  const revelation = patterns.revelation ? new RegExp(patterns.revelation) : null;
  /** @type {Clue|null} */
  let parent = null;
  // after the revelation's heading, its first paragraph is what the scene reveals
  let reveal = false;
  // inside a sidebar or a statblock, prose is not the beat's note
  let aside = false;
  const places = patterns.places ? { within: new RegExp(patterns.places.within), next: new RegExp(patterns.places.next), name: new RegExp(patterns.places.name, "u") } : null;
  // among the rooms a map's headings and key interrupt the text; a statblock ends it
  let among = false;
  for (const b of blocks) {
    if (b.level === 1) {
      const m = b.text.match(scene);
      if (m) scenes.push({ n: Number(m[1]), title: b.text, from: b.page ?? 0, sections: [{ title: b.text, clues: [] }] });
      else if (scenes.length) scenes.push({ n: -1, title: b.text, from: b.page ?? 0, sections: [] });
      parent = null;
      continue;
    }
    const current = scenes.at(-1);
    if (!current || current.n < 0) continue;
    // a sidebar's heading (below a section's level) does not split the section's clues
    if (b.level > 2 || foes.some((f) => b.text.startsWith(f))) {
      const foe = foes.find((f) => f === b.text);
      const title = current.sections.at(-1)?.title ?? current.title;
      const fight = current.fights?.find((f) => f.title === title);
      if (foe && fight) fight.foes.push(foe);
      else if (foe) (current.fights ??= []).push({ title, foes: [foe] });
      aside = true;
      among &&= b.level > 2;
      continue;
    }
    if (b.level > 0 && among && !places?.next.test(b.text)) {
      aside = true;
      continue;
    }
    if (b.level > 0) {
      among = Boolean(places?.within.test(b.text));
      current.sections.push({ title: b.text, clues: [], ...(/\bmontage\b/i.test(b.text) ? { montage: true } : {}) });
      parent = null;
      aside = false;
      reveal = Boolean(revelation?.test(b.text));
      continue;
    }
    if (reveal && !b.bullet) {
      current.revelation = b.text;
      reveal = false;
      continue;
    }
    const room = among && !b.bullet ? places?.name.exec(b.text) : null;
    if (room) {
      current.sections.push({ title: room[1], clues: [], note: b.text.slice(room[0].length), place: true });
      parent = null;
      aside = false;
      continue;
    }
    if (!b.bullet) {
      const beat = /** @type {Section} */ (current.sections.at(-1));
      if (!aside) beat.note = beat.note ? `${beat.note}\n\n${b.text}` : b.text;
      continue;
    }
    const head = clueHead(b.text, abilities, patterns);
    if (!head) continue;
    const section = /** @type {Section} */ (current.sections.at(-1));
    const follows = patterns.follow && b.bullet === patterns.follow && parent;
    const id = `s${current.n}.${current.sections.length - 1}.${section.clues.length}`;
    /** @type {Clue} */
    const clue = { id, ...head };
    if (follows && parent) clue.after = parent.id;
    else parent = clue;
    section.clues.push(clue);
  }
  const kept = scenes.filter((s) => s.n >= 0).map((s) => ({ ...s, sections: s.sections.filter((x) => x.clues.length || x.note) }));
  // ids from content, and follow-ups pointed at their clue's new id
  /** @type {Map<string, string>} */
  const ids = new Map();
  /** @type {Set<string>} */
  const taken = new Set();
  for (const s of kept) {
    for (const x of s.sections) {
      for (const clue of x.clues) {
        const base = `s${s.n}-${hash([clue.general ? "*" : "", ...clue.abilities, ...clue.allegiances, clue.text].join("|"))}`;
        let id = base;
        for (let i = 2; taken.has(id); i++) id = `${base}-${i}`;
        taken.add(id);
        ids.set(clue.id, id);
        clue.id = id;
      }
    }
  }
  for (const s of kept) for (const x of s.sections) for (const clue of x.clues) if (clue.after) clue.after = ids.get(clue.after) ?? clue.after;
  const { path } = patterns;
  if (path) for (const s of kept) for (const x of s.sections) for (const clue of x.clues) Object.assign(clue, pathsOf(clue, s, kept, path));
  return kept;
}

/**
 * A beat's id as an import gives it: its place among the scene's beats.
 * @param {number} i
 */
export const beatId = (i) => `b${i + 1}`;

/**
 * Where a clue's GM note says it leads, for the clue to hold as links the GM
 * may change: another scene the book has, or a beat of the clue's own scene.
 * @param {Clue} clue
 * @param {TypedScene} scene the clue's scene
 * @param {TypedScene[]} scenes
 * @param {string} path the book's pattern
 * @returns {{scenes?: number[], beats?: string[]}}
 */
function pathsOf(clue, scene, scenes, path) {
  const said = [...(clue.gm ?? "").matchAll(new RegExp(path, "gi"))].map((m) => ({ n: Number(m[1]), beat: m[2] }));
  const to = [...new Set(said.map((x) => x.n))].filter((n) => n !== scene.n && scenes.some((s) => s.n === n));
  const at = said.filter((x) => x.n === scene.n && x.beat).map((x) => scene.sections.findIndex((y) => y.title.split(" ")[0] === `${x.n}.${x.beat}`)).filter((i) => i >= 0);
  return { ...(to.length ? { scenes: to } : {}), ...(at.length ? { beats: [...new Set(at)].map(beatId) } : {}) };
}

/**
 * A short, stable hash of a string (FNV-1a, in base 36).
 * @param {string} s
 */
export function hash(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36);
}

/** A foe the scene's own prose names this often is in the scene; its GM notes and clues name people who are elsewhere. */
const NAMED = 5;

/**
 * What each scene's own prose says, without its clues and the GM's notes.
 * @param {Block[]} blocks the adventure's text
 * @param {RegExp} sceneHead a chapter heading that opens a scene
 * @returns {Record<number, string>} by scene number
 */
export function proseOf(blocks, sceneHead) {
  /** @type {Record<number, string>} */
  const text = {};
  let n = -1;
  for (const b of blocks) {
    if (b.level === 1) n = Number(b.text.match(sceneHead)?.[1] ?? -1);
    else if (n >= 0 && !b.bullet) text[n] = `${text[n] ?? ""} ${b.text.replace(/\[[^\]]*\]/g, "")}`;
  }
  return text;
}

/**
 * A scene's fights: the foes whose stat blocks one beat prints stand
 * together, and any others the scene brings have a fight of the scene's own.
 * @param {TypedScene} scene
 * @param {{uuid: string, name: string}[]} foes the scene's, by their printed names
 * @param {string} text the scene's prose, which may say how many come for each hero
 * @returns {import("../adventure/fights.mjs").Fight[]}
 */
export function fightsOf(scene, foes, text) {
  const left = new Set(foes);
  const groups = [];
  for (const { title, foes: names } of scene.fights ?? []) {
    const here = foes.filter((f) => left.has(f) && names.includes(f.name));
    for (const f of here) left.delete(f);
    if (here.length) groups.push({ title, here });
  }
  if (left.size) groups.push({ title: scene.title, here: [...left] });
  return groups.map(({ title, here }) => ({
    key: `s${scene.n}-${hash(title)}`,
    name: title,
    foes: here.map((f) => {
      const { many, name } = countIn(f.name);
      return { uuid: f.uuid, name, many: many ?? perHeroIn(text, f.name) };
    }),
  }));
}

/**
 * The foes each scene brings: those whose statblock is printed within the
 * scene's pages, which run to the page the next chapter starts on, and those
 * its prose keeps naming, whose statblock is printed elsewhere.
 * @param {TypedScene[]} scenes
 * @param {{id: string, page: number, name: string}[]} foes the name as the text calls the foe
 * @param {number} end the last page the adventure runs to
 * @param {Block[]} blocks the adventure's text
 * @param {RegExp} sceneHead a chapter heading that opens a scene
 * @returns {Record<number, string[]>} foe ids by scene number
 */
export function foesByScene(scenes, foes, end, blocks, sceneHead) {
  const text = proseOf(blocks, sceneHead);
  /** @type {Record<number, string[]>} */
  const out = {};
  scenes.forEach((s, i) => {
    const until = scenes[i + 1]?.from ?? end + 1;
    const named = (/** @type {string} */ name) => (text[s.n]?.match(new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "g")) ?? []).length >= NAMED;
    out[s.n] = foes.filter((f) => (f.page >= s.from && f.page < until) || named(f.name)).map((f) => f.id);
  });
  return out;
}
