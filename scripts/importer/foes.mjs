/**
 * A bestiary: a run of pages of stat blocks, read as many foes by the labels
 * the book prints, with no box per foe. What a line says that no field of the
 * foe sheet holds comes back in `left`, word for word, for the foe's notes.
 * Pure, so the unit tests check it without Foundry.
 */
import { isBullet, lineOf, rowsIn } from "./register.mjs";

/** @typedef {import("./register.mjs").Run} Run */
/**
 * @typedef {object} FoePages where the stat blocks stand
 * @property {[number, number][]} pages page ranges
 * @property {number} split where the right column starts
 * @property {Record<string, number>} [splits] another split for a page that needs one
 * @property {number} top the running header stands above it
 * @property {number} bottom the page number stands below it
 * @property {number} left a side tab stands before it
 * @property {number} right a side tab stands after it
 * @property {number} heading a name's smallest height
 * @property {[number, number, number, number, number][]} [areas] for pages that hold more than stat blocks, the parts that are: page, x0, x1, y0, y1
 * @property {boolean} [traps] the blocks are traps: no tracks of their own, what sets them off and what stops them
 */
/** @typedef {import("./register.mjs").Box} Box */
/** @typedef {{page: number, name: string, tagline: string, lines: [string, string][], boxes: (Box & {page: number})[], trap?: boolean}} Block a stat block's labels and what each says, and the parts of the pages it fills under its name */
/** @typedef {{none: boolean, threshold: number|null, soak: number, max: number|null, perHero: boolean, left: string, alt?: {threshold?: Alt, soak?: Alt}}} Track alt: the numbers it has only at times */
/** @typedef {{n: number, when: string}} Alt */
/** @typedef {{ability: string, bonus: number, modifier: number, fixed: number, tracks: string[], note: string}} Attack */

const LABEL = /^(Defense\s*\S{1,3}\s*(?:Health|Morale)|Offense\s*\S{1,3}\s*(?:Warfare|Sway|Sorcery)[^:]*|Special Abilities|Abilities|Misc|Refresh Tokens?|Description)\s*:\s*/;
/** What a trap's block prints besides. */
const TRAP_LABEL = /^(Trigger|Deactivation)\s*:\s*/;
/** A label the column broke after its first word or its dash. */
const BROKEN = /^(?:Special|(?:Defense|Offense)\s*\S{1,3})$/;
const SIGNED = "[+\\-–−]\\s?\\d+";

const num = (/** @type {string} */ s) => Number(s.replace(/[–−—]/g, "-").replace(/\s/g, ""));
const tidy = (/** @type {string|undefined} */ s) => (s ?? "").replace(/\s+/g, " ").trim();
/** Printed lines as one, a word the line broke made whole. */
const joined = (/** @type {string[]} */ lines) => tidy(lines.join(" ").replace(/(\p{L})- (?!and |or )(\p{Ll})/gu, "$1-$2"));

/**
 * @param {Record<number, Run[]>} pages
 * @param {FoePages} at
 * @returns {Block[]}
 */
export function foeBlocks(pages, at) {
  /** @type {{page: number, h: number, text: string, y: number, x0: number, x1: number, bullet: boolean}[]} */
  const rows = [];
  for (const [from, to] of at.pages) {
    for (let page = from; page <= to; page++) {
      const split = at.splits?.[page] ?? at.split;
      const areas = at.areas ? at.areas.filter(([on]) => on === page).map(([, ...area]) => area) : [[at.left, split, at.top, at.bottom], [split, at.right, at.top, at.bottom]];
      for (const [x0, x1, y0, y1] of areas) {
        for (const row of rowsIn(pages[page] ?? [], { x0, x1, y0, y1 })) rows.push({ page, h: Math.max(...row.map((r) => r.h)), text: lineOf(row).trim(), y: row[0].y, x0, x1, bullet: isBullet(row[0]) });
      }
    }
  }
  /** @type {(Omit<Block, "lines"> & {lines: [string, string[]][]})[]} */
  const blocks = [];
  /** @type {{i: number, h: number, text: string}[]} a name, which can wrap */
  let head = [];
  /** @type {(typeof blocks)[number]|null} */
  let block = null;
  /** the rows from one to another, as a box for each column they stand in */
  const boxesOf = (/** @type {number} */ from, /** @type {number} */ to) => {
    /** @type {Block["boxes"]} */
    const out = [];
    for (const { page, y, x0, x1 } of rows.slice(from, to)) {
      const last = out.at(-1);
      if (last?.page === page && last.x0 === x0) last.y1 = y + 2;
      else out.push({ page, x0, x1, y0: y - 2, y1: y + 2 });
    }
    return out;
  };
  let began = 0;
  const close = (/** @type {number} */ at) => {
    if (block) block.boxes = boxesOf(began, at);
  };
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    let { text } = row;
    const next = rows[i + 1]?.text ?? "";
    if (BROKEN.test(text) && LABEL.test(`${text} ${next}`)) {
      text = `${text} ${next}`;
      i++;
    }
    const label = text.match(LABEL) ?? (at.traps ? text.match(TRAP_LABEL) : null);
    // a bulleted list after the last label is the page's own text again, such as an adventure's clues
    if (row.bullet && block) {
      close(i);
      block = null;
    }
    if (!label && row.h >= at.heading && /^\w/.test(text)) {
      const last = head.at(-1);
      if (last?.i !== i - 1 || last.h !== row.h) head = [];
      head.push({ i, h: row.h, text });
      close(i);
      block = null;
      continue;
    }
    if (label && (at.traps ? !block && head.length : /^Defense.*Health$/.test(label[1]))) {
      const tagline = head.length ? rows.slice(head[head.length - 1].i + 1, i).map((r) => r.text).filter((t) => !BROKEN.test(t)) : [];
      close(i);
      began = head.length ? head[head.length - 1].i + 1 : i;
      block = { page: rows[head[0]?.i ?? i].page, boxes: [], name: joined(head.map((h) => h.text)), tagline: joined(tagline), lines: [], ...(at.traps ? { trap: true } : {}) };
      blocks.push(block);
    }
    if (label) block?.lines.push([tidy(label[1]), [text.slice(label[0].length)]]);
    else block?.lines.at(-1)?.[1].push(text);
  }
  close(rows.length);
  return blocks.map((b) => ({ ...b, lines: b.lines.map(([label, lines]) => [label, joined(lines)]) }));
}

/**
 * A list split at the commas and semicolons outside brackets.
 * @param {string} text
 */
function listed(text) {
  let depth = 0;
  let at = "";
  const out = [];
  for (const ch of text) {
    if (ch === "(") depth++;
    if (ch === ")") depth = Math.max(0, depth - 1);
    if ((ch === "," || ch === ";") && !depth) {
      out.push(at);
      at = "";
    } else at += ch;
  }
  return [...out, at].map(tidy).filter(Boolean);
}

/**
 * The number a line gives for some of the time, as "4 or 5 (shield)" or
 * "8 (0 vs. song)" does, and the words that say when; nothing in other words.
 * @param {string} line
 * @param {string} name Threshold, Armor or Grit
 * @returns {Alt|undefined}
 */
function altOf(line, name) {
  const m = line.match(new RegExp(`${name} \\d+ or (\\d+) \\(([^()]+)\\)`)) ?? line.match(new RegExp(`${name} \\d+ \\((?:${name} )?(\\d+),? ([^()]+)\\)`));
  return m ? { n: Number(m[1]), when: tidy(m[2]).replace(/^(?:vs\.?|versus|with an?) /i, "") } : undefined;
}

/**
 * One track's line. A foe can have no such track at all, which is not zero.
 * @param {string} line
 * @param {"health"|"morale"} track
 * @returns {Track}
 */
export function trackOf(line, track) {
  const [size, soak] = track === "health" ? ["Health", "Armor"] : ["Morale", "Grit"];
  if (/Threshold nil/i.test(line)) return { none: true, threshold: null, soak: 0, max: null, perHero: false, left: line };
  // a number in brackets is a condition, not the foe's own
  const bare = line.replace(/\([^)]*\)/g, "~");
  const find = (/** @type {string} */ pattern) => {
    const m = bare.match(new RegExp(pattern));
    return m ? num(m[1]) : null;
  };
  const rest = bare.replace(/\w+ Threshold \d+/, "").replace(new RegExp(`${soak} \\d+`), "").replace(new RegExp(`${size} \\d+( points)?( per Hero)?`), "").replace(/[,\s]/g, "");
  const [threshold, armor] = [altOf(line, "Threshold"), altOf(line, soak)];
  const alt = { ...(threshold ? { threshold } : {}), ...(armor ? { soak: armor } : {}) };
  return { none: false, threshold: find("Threshold (\\d+)"), soak: find(`${soak} (\\d+)`) ?? 0, max: find(`(?:^|, )\\s*${size} (\\d+)`), perHero: /per Hero/.test(bare), left: rest ? line : "", ...(threshold || armor ? { alt } : {}) };
}

/** What an attack says beside its numbers, without the list's own joints. */
const noteOf = (/** @type {string|undefined} */ s) =>
  tidy(tidy(s).replace(/^[\s,;]+|[\s,;]+$/g, "").replace(/[,;]?\s*\b(or|and)$/, "").replace(/^\(([^()]*)\)$/, "$1").replace(/[,;]+$/, ""));

/**
 * An offense line as attacks: one for each damage it prints, all with the
 * line's bonus. None when the line does not start with a bonus.
 * @param {string} label
 * @param {string} line
 * @returns {Attack[]}
 */
export function attacksOf(label, line) {
  const ability = (label.match(/Warfare|Sway|Sorcery/)?.[0] ?? "").toLowerCase();
  const form = tidy(label.match(/\(([^)]*)\)/)?.[1]);
  /** @type {Attack[]} */
  const out = [];
  for (const one of line.split(/;? and (?=[+–-]\d)/)) {
    const m = one.match(new RegExp(`^(${SIGNED})\\s*(.*)$`));
    if (!m) return [];
    // what the bonus says of itself ends at the first comma or semicolon outside brackets
    const [head, ...more] = listed(/^(?:\(|vs)/.test(m[2]) ? m[2] : `~${m[2]}`);
    const lead = tidy((head ?? "").replace(/^~/, "").replace(/^[;,]/, ""));
    const text = more.length ? one.slice(one.indexOf(more[0].slice(0, 12))) : "";
    const body = text || lead;
    const hits = [...body.matchAll(new RegExp(`(Damage Modifier|Fixed Damage|(?<=\\bor )(?=[+–-]\\d))\\s*(${SIGNED}|\\d+)`, "g"))];
    const health = /Health/.test(one);
    const morale = /Morale/.test(one);
    const tracks = ability === "warfare" ? ["health"] : ability === "sway" ? ["morale"] : health === morale ? ["health", "morale"] : [health ? "health" : "morale"];
    const said = [form, text ? noteOf(lead) : "", noteOf(hits.length ? body.slice(0, hits[0].index).replace(/^the /, "") : body)];
    const bonus = num(m[1]);
    if (!hits.length) out.push({ ability, bonus, modifier: 0, fixed: 0, tracks, note: said.filter(Boolean).join("; ") });
    const notes = hits.map((h, i) => noteOf(body.slice(h.index + h[0].length, hits[i + 1]?.index)));
    hits.forEach((h, i) => {
      const fixed = h[1] === "Fixed Damage";
      const own = notes[i] || notes.slice(i + 1).find(Boolean) || "";
      out.push({ ability, bonus, modifier: fixed ? 0 : num(h[2]), fixed: fixed ? num(h[2]) : 0, tracks, note: [...said, own].filter(Boolean).join("; ") });
    });
  }
  return out;
}

/**
 * The pool line: the foe's own pool, and any General ability it ranks.
 * @param {string} line
 */
export function poolsOf(line) {
  const named = line.replace(/\([^)]*\)/g, "~").matchAll(/([A-Z][a-z]+(?: [A-Z][a-z]+)?) (\d+)/g);
  return { pools: [...named].map((m) => ({ name: m[1], n: Number(m[2]) })), left: line.includes("(") ? line : "" };
}

/**
 * The specials line: each special's name, its cost when the book prints one
 * number for it, and what stands beside it.
 * @param {string} line
 */
export function specialsIn(line) {
  const left = [];
  /** @type {{name: string, cost: number|null, note: string}[]} */
  const specials = [];
  for (const item of listed(line.replace(/-\s(?=[A-Z])/g, "-"))) {
    const open = item.indexOf("(");
    const printed = tidy((open < 0 ? item : item.slice(0, open)).replace(/\.$/, ""));
    // "Change between two shapes" is a Change, and what it goes between is the foe's own
    const [name = "", between = ""] = printed.replace(/^possibly /, "").split(/ (?=between )/);
    if (!/^[A-Z]/.test(name) || (open < 0 && name.split(" ").length > 3)) {
      left.push(item);
      continue;
    }
    const inside = [...item.matchAll(/\(([^()]*(?:\([^()]*\)[^()]*)*)\)/g)].map((m) => tidy(m[1])).join("; ");
    const cost = inside.match(/cost:? (\d+)/i);
    const beside = cost ? tidy(inside.replace(cost[0], "").replace(/^[\s—–\-:;,]+/, "")) : inside;
    const note = [between, beside.replace(/[,;:\s—–]+$/, "").replace(/^(\w[^—]*?);? —\s*/, "$1; ").replace(/,; /, "; ")].filter(Boolean).join("; ");
    specials.push({ name, cost: cost ? Number(cost[1]) : null, note: [printed.startsWith("possibly ") ? "possibly" : "", note].filter(Boolean).join("; ") });
  }
  return { specials, left: left.join(", ") };
}

/**
 * The set number of points a foe's own special takes, where its block says so beside its other notes.
 * @param {string[]} notes
 * @returns {{damage: {modifier: number, fixed: number}, tracks: string[]}|null}
 */
export function lossIn(notes) {
  const m = tidy(notes.join(" ")).match(/\bspecial (?:\w+ )?ability\b[^.]*?\b(\d+) points? of (Health|Morale) damage\b/);
  return m && { damage: { modifier: 0, fixed: Number(m[1]) }, tracks: [m[2].toLowerCase()] };
}

/** Numbers in words, as a stat block counts uses. */
const COUNTS = ["", "one", "two", "three", "four", "five", "six"];
const count = (/** @type {string} */ word) => (/^\d+$/.test(word) ? Number(word) : COUNTS.indexOf(word));

/**
 * What stands beside a foe's special, read as what this foe's own does: how
 * often it can be used, what it heals by itself and how long it holds.
 * @param {string} name
 * @param {string} note
 * @param {{health: number|null, morale: number|null, modifier: number}} foe the most of its tracks, null for one it has none of, and what it adds to Warfare damage
 * @returns {{does?: Partial<import("../rules/does-math.mjs").Does>[], uses?: import("../rules/does-math.mjs").Allowed, lasts?: string, cost?: number, asks?: boolean, together?: number}}
 */
export function besideOf(name, note, foe) {
  const word = `(\\d+|${COUNTS.slice(1).join("|")})`;
  const often = /\btwice only\b/.test(note) ? 2 : count(note.match(new RegExp(`\\b${word} (?:uses?\\b|times only|times$)`))?.[1] ?? "");
  const some = note.match(/\b(\d+) (Health|Morale) per round\b/);
  const whole = /\bregenerates\b.*\bend of (?:each|a|the)? ?(round|scene)\b|^next (scene)$/.exec(note);
  /** @type {Partial<import("../rules/does-math.mjs").Does>[]} */
  const does = [];
  if (name === "Regenerate" && some) does.push({ stat: `heal${some[2]}`, n: Number(some[1]), lasts: "each" });
  else if (name === "Regenerate" && whole) {
    const only = note.match(/^(Health|Morale)\b/)?.[1];
    for (const [track, n] of /** @type {const} */ ([["Health", foe.health], ["Morale", foe.morale]])) if (n && (!only || only === track)) does.push({ stat: `heal${track}`, n, lasts: (whole[1] ?? whole[2]) === "round" ? "each" : "eachScene" });
  }
  if (/\bdouble Damage Modifier for 1 round\b/.test(note) && foe.modifier) does.push({ stat: "damage", n: foe.modifier, lasts: "round" });
  const test = note.match(/\bDifficulty (\d+) (Health|Morale) test\b/);
  if (test) {
    const out = /\bvs unconsciousness\b/.test(note);
    const rounds = note.match(/\beach round for (\d+) rounds\b/);
    does.push({ stat: `test${test[2]}`, n: Number(test[1]), lasts: out ? "once" : "scene" }, ...(rounds ? [{ stat: "testRounds", n: Number(rounds[1]) }] : []), ...(out ? [{ stat: "failOut" }] : []));
  }
  if (note === "Daze") does.push({ stat: "dazed", lasts: "removed" });
  const all = note.match(/\brequires (\d+) .+ each paying (\d+)\b/);
  return { ...(all ? { together: Number(all[1]), cost: Number(all[2]), asks: false } : {}), ...(does.length ? { does } : {}), ...(often > 0 ? { uses: { most: often, back: "hand" } } : {}), ...(!does.length && /\bfor (?:one|1) round\b/.test(note) ? { lasts: "round" } : {}) };
}

/**
 * What a block says a foe has at certain rolls, outside its list of specials:
 * a Maneuver of its own that is harder to resist, or a test it is worse at.
 * @param {string[]} says its attacks' notes, and its others
 * @returns {{name: string, does: Partial<import("../rules/does-math.mjs").Does>[]}[]}
 */
export const besidesOf = (says) =>
  says.flatMap((line) => {
    const maneuver = line.match(/\bthe (\p{Lu}\w+) Maneuver at \+(\d+) Difficulty\b/u);
    const test = line.match(/([–−-]\d+) penalty to (\w+) tests while (?:trying to )?(\w+)/u);
    return [
      ...(maneuver ? [{ name: maneuver[1], does: [{ stat: "maneuver", n: Number(maneuver[2]) }] }] : []),
      ...(test ? [{ name: `${test[3][0].toUpperCase()}${test[3].slice(1)}`, does: [{ stat: "test", n: num(test[1]), of: test[2].toLowerCase() }] }] : []),
    ];
  });

/**
 * The line of modifiers, and everything else it says.
 * @param {string} line
 */
export function modifiersOf(line) {
  const get = (/** @type {string} */ word) => {
    const m = line.match(new RegExp(`${word} Modifier (${SIGNED})`));
    return m ? num(m[1]) : 0;
  };
  const rest = line.replace(new RegExp(`(Alertness|Stealth) Modifier ${SIGNED}`, "g"), "").replace(/[\s,;.]/g, "");
  return { alertness: get("Alertness"), stealth: get("Stealth"), left: rest ? line : "" };
}

/**
 * A trap's offense line as a foe's: one that always strikes has no bonus, and
 * names its fixed damage by the track.
 * @param {string} line
 */
const trapLine = (line) => {
  const said = line
    .replace(/Fixed (?:Health|Morale) damage (\d+)/i, "Fixed Damage $1")
    .replace(/,? (?:automatically )?takes? (?:Health|Morale) damage with (?=Damage Modifier)/, ", ")
    .replace(/\.$/, "");
  return /^[+\-–−]\s?\d/.test(said) ? said : `+0, ${said}`;
};

/**
 * A stat block as the foe sheet's values.
 * @param {Block} block
 */
export function foeOf(block) {
  if (block.trap) block = { ...block, lines: block.lines.map(([l, text]) => [l, l.startsWith("Offense") ? trapLine(text) : text]) };
  const line = (/** @type {RegExp} */ label) => block.lines.find(([l]) => label.test(l)) ?? ["", ""];
  const [healthLabel, healthLine] = line(/^Defense.*Health/);
  const [moraleLabel, moraleLine] = line(/^Defense.*Morale/);
  const [poolLabel, poolLine] = line(/^Abilities/);
  const [specialLabel, specialLine] = line(/^Special/);
  const [miscLabel, miscLine] = line(/^Misc/);
  const [, refreshLine] = line(/^Refresh/);
  const none = { none: true, threshold: null, soak: 0, max: null, perHero: false, left: "" };
  const health = block.trap ? none : trackOf(healthLine, "health");
  const morale = block.trap ? none : trackOf(moraleLine, "morale");
  const { pools, left: poolLeft } = poolsOf(poolLine);
  const { specials, left: specialLeft } = specialsIn(specialLine);
  const { alertness, stealth, left: miscLeft } = modifiersOf(miscLine);
  const offense = block.lines.filter(([l]) => l.startsWith("Offense"));
  const refresh = refreshLine.match(/^(\d+)\s*(.*)$/);
  // a description with no label of its own follows the refresh line
  const said = line(/^Description/)[1] || (refresh?.[2] ?? "");
  const unread = offense.filter(([l, text]) => !attacksOf(l, text).length);
  // what a trap looks like stands over the line that says its kind
  const [, looks = "", kind = block.tagline] = (block.trap && block.tagline.match(/^(.*?)\s*((?:Obvious|Hidden)\b[^.]*)$/)) || [];
  const left = [...block.lines.filter(([l]) => TRAP_LABEL.test(`${l}:`)), [healthLabel, health.left], [moraleLabel, morale.left], ...unread, [poolLabel, poolLeft], [specialLabel, specialLeft], [miscLabel, miscLeft]];
  return {
    name: block.name,
    page: block.page,
    tagline: kind,
    health,
    morale,
    attacks: offense.flatMap(([l, text]) => attacksOf(l, text)),
    pools,
    specials,
    alertness,
    stealth,
    refresh: refresh ? Number(refresh[1]) : null,
    notes: [looks, said, ...left.filter(([, text]) => text).map(([label, text]) => `${label}: ${text}`)].filter(Boolean),
  };
}

/** A special's name without its ending: a book lists one as "Summoning" and gives a foe "Summon". */
const stemOf = (/** @type {string} */ name) => name.toLowerCase().replace(/(?:ing|ed|ion|e)$/, "");

/**
 * The bestiary's foes, each special under the name the book lists it by, or
 * the one it uses most, so foes that share a special share its item.
 * @param {ReturnType<typeof foeOf>[]} foes
 * @param {string[]} [listed] the names in the book's own list
 * @returns {ReturnType<typeof foeOf>[]}
 */
export function oneNameEach(foes, listed = []) {
  /** @type {Map<string, number>} */
  const uses = new Map();
  for (const { name } of foes.flatMap((f) => f.specials)) uses.set(name, (uses.get(name) ?? 0) + 1);
  /** @type {Map<string, string>} */
  const named = new Map();
  for (const [name, n] of uses) {
    const best = named.get(stemOf(name));
    if (!best || n > (uses.get(best) ?? 0)) named.set(stemOf(name), name);
  }
  for (const name of listed) named.set(stemOf(name), name);
  return foes.map((f) => ({ ...f, specials: f.specials.map((s) => ({ ...s, name: named.get(stemOf(s.name)) ?? s.name })) }));
}
