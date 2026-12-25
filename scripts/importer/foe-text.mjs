/**
 * A foe as the foe builder on the web writes it: lines of text, each after a
 * label. Its page gives nothing else, so this reads the labels, the one place
 * in the importer that does (the owner's choice, 2026-12-24). In a line the
 * values are found by their place between the commas and semicolons outside
 * brackets, and all of them can be changed on the foe's sheet. Pure.
 */
import { TRACKS } from "../sheet/layout.mjs";
import { opened } from "./foes.mjs";

/** @typedef {ReturnType<typeof import("./foes.mjs").foeAt>} Foe */
/** @typedef {{label: string, text: string}} Line */

/** The last word of each label the builder writes before a foe's words. */
const NUMBERS = ["health", "morale", "warfare", "sorcery", "sway", "abilities", "misc", "tokens"];
/** Those it writes after them. */
const WORDS = ["description", "variants"];
const ATTACKS = /** @type {const} */ (["warfare", "sorcery", "sway"]);
const SPECIALS = "specials";

/** The words the builder writes itself, and those for a track a foe has not: their loss is none. */
const OWN = new Set("health morale threshold armor grit per hero nil none n a warfare sorcery sway vs damage modifier fixed cost varies special abilities alertness stealth misc refresh tokens".split(" "));
const tokens = (/** @type {string} */ text) => text.toLowerCase().match(/\p{L}+|\d+/gu) ?? [];

/**
 * Every word and number a foe has, however deep.
 * @param {any} x
 * @returns {string[]}
 */
function saidIn(x) {
  if (x && typeof x === "object") return Object.values(x).flatMap(saidIn);
  return typeof x === "string" || typeof x === "number" ? tokens(String(x)) : [];
}

/**
 * A text cut at a sign, but not inside brackets.
 * @param {string} text
 * @param {string} sign
 */
function cut(text, sign) {
  const parts = [""];
  let deep = 0;
  for (const c of text) {
    if (c === "(") deep += 1;
    if (c === ")") deep = Math.max(0, deep - 1);
    if (c === sign && !deep) parts.push("");
    else parts[parts.length - 1] += c;
  }
  return parts.map((s) => s.trim());
}

/** What stands before the first bracket, and what is in it up to the last. */
function bracketed(/** @type {string} */ text) {
  const [from, to] = [text.indexOf("("), text.lastIndexOf(")")];
  return from < 0 || to < from ? { before: text.trim(), inside: "" } : { before: text.slice(0, from).trim(), inside: text.slice(from + 1, to).trim() };
}

/** The first whole number in a text, or null. */
function numberIn(/** @type {string} */ text) {
  const found = /[+-]?\d+/u.exec(text);
  return found ? Number(found[0]) : null;
}

/** Which of the builder's labels a line starts with, blank for none. */
function labelOf(/** @type {string} */ line) {
  const at = line.indexOf(":");
  const said = at < 0 ? [] : line.slice(0, at).toLowerCase().split(/[^\p{L}]+/u).filter(Boolean);
  const last = said.at(-1) ?? "";
  // two lines end in the same word; the longer label is the specials'
  if (last === "abilities" && said.length > 1) return SPECIALS;
  return said.length <= 2 && [...NUMBERS, ...WORDS].includes(last) ? last : "";
}

/**
 * The lines under their labels. A line without one goes on with the words
 * before it; after a foe's words have begun, only what follows them is a label.
 * @param {string[]} lines
 */
function sorted(lines) {
  /** @type {Map<string, string>} */
  const under = new Map();
  /** @type {Map<string, string>} the same lines whole, but for a foe's words */
  const whole = new Map();
  /** @type {string[]} */
  const loose = [];
  let last = "";
  for (const line of lines) {
    const label = labelOf(line);
    const worded = WORDS.includes(last);
    if (label && !under.has(label) && (!worded || WORDS.includes(label))) {
      last = label;
      under.set(label, line.slice(line.indexOf(":") + 1).trim());
      if (!WORDS.includes(label)) whole.set(label, line);
    } else loose.push(last ? line : `\t${line}`);
  }
  return { under, whole, loose };
}

/**
 * Health or Morale: its Threshold first, its size last, what soaks damage between.
 * @param {string|undefined} text
 */
function trackOf(text) {
  const parts = cut(text ?? "", ",");
  // the size has the track's name; what comes after it is none of the builder's
  const named = parts.findLastIndex((s, i) => i > 0 && TRACKS.some((x) => x.key === tokens(s)[0]));
  const at = named > 0 ? named : parts.length - 1;
  const [first, last] = [bracketed(parts[0]), at > 0 ? parts[at] : ""];
  const [n = null, other = null] = (first.before.match(/\d+/gu) ?? []).map(Number);
  const size = /\d+/u.exec(last);
  const middle = parts.slice(1, Math.max(1, at)).join(", ");
  const soak = bracketed(middle);
  // another number in the brackets, with when it holds
  const but = /^(?:\p{L}+ )?(?<n>\d+) (?<w>.+)$/u.exec(soak.inside)?.groups;
  return {
    track: {
      // said in the builder's own words to have none; other words where the numbers go are left to the GM
      none: Boolean(text) && n === null && !size && tokens(`${parts[0]} ${last}`).every((w) => OWN.has(w)),
      threshold: n,
      soak: numberIn(soak.before) ?? 0,
      max: size ? Number(size[0]) : null,
      perHero: Boolean(size && last.slice(size.index + size[0].length).trim()),
      alt: { threshold: other === null ? undefined : { n: other, when: first.inside }, soak: but ? { n: Number(but.n), when: but.w } : undefined },
    },
    note: soak.inside && !but ? middle : "",
  };
}

/**
 * An attack: its bonus, then its damage, which has a sign when it is added to a roll.
 * @param {typeof ATTACKS[number]} ability
 * @param {string} text
 */
function attackOf(ability, text) {
  const [bonus, ...rest] = cut(text, ";");
  const does = rest.join("; ");
  const n = /(?<s>[+-]?)\d+/u.exec(does);
  const after = n ? does.slice(n.index + n[0].length).trim() : does;
  const whole = bracketed(after);
  const against = bracketed(bonus).inside;
  const only = TRACKS.map((x) => x.key).filter((key) => against.toLowerCase().endsWith(` ${key}`) && against.split(" ").length === 2);
  return {
    ability,
    bonus: numberIn(bonus) ?? 0,
    modifier: n?.groups?.s ? Number(n[0]) : 0,
    fixed: n && !n.groups?.s ? Number(n[0]) : 0,
    ...(only.length ? { tracks: only } : {}),
    note: [only.length ? "" : against, !whole.before && after.endsWith(")") && cut(whole.inside, ")").length === 1 ? whole.inside : after].filter(Boolean).join("; "),
  };
}

/** A special: its name, and in brackets its cost, its note or both. */
function specialOf(/** @type {string} */ text) {
  const { before, inside } = bracketed(text);
  const [first, ...rest] = inside.split(" - ");
  const [word, price = "", ...more] = first.split(" ");
  const priced = word.toLowerCase() === "cost" && price !== "" && !more.length;
  const cost = priced ? numberIn(price) : null;
  return { name: opened(before), cost, note: priced ? rest.join(" - ") : inside, ...(priced && cost === null ? { asks: true } : {}) };
}

/**
 * The line of odds and ends: its two numbers, each with what a bracket adds, then anything.
 * @param {string} text
 */
function oddsOf(text) {
  const has = { alertness: 0, stealth: 0 };
  /** @type {string[]} */
  const notes = [];
  let rest = text;
  for (const key of /** @type {const} */ (["alertness", "stealth"])) {
    const at = rest.toLowerCase().startsWith(key) ? /^[^\d+-]*(?<n>[+-]?\d+)\s*(?<w>\([^)]*\))?[\s.,;]*/u.exec(rest) : null;
    if (!at?.groups) continue;
    has[key] = Number(at.groups.n);
    if (at.groups.w) notes.push(rest.slice(0, at[0].indexOf(")") + 1));
    rest = rest.slice(at[0].length);
  }
  return { ...has, note: [...notes, rest.replace(/[\s,;]+$/u, "")].filter(Boolean).join(". ") };
}

/**
 * The foe in a pasted text, or null when it holds none.
 * @param {string} text
 * @returns {Foe|null} an attack has tracks only where the text names one
 */
export function foeIn(text) {
  const [name = "", ...lines] = text.split(/\r?\n/u).map((s) => s.trim()).filter(Boolean);
  const { under, whole, loose } = sorted(lines);
  if (!name || labelOf(name) || !NUMBERS.some((key) => under.has(key))) return null;
  const [health, morale] = [trackOf(under.get("health")), trackOf(under.get("morale"))];
  const odds = oddsOf(under.get("misc") ?? "");
  const listed = (/** @type {string} */ key) => cut(under.get(key) ?? "", ",").filter(Boolean);
  const specials = listed(SPECIALS).map(specialOf);
  /** @type {string[]} */
  const more = [];
  // under the block, what a special does stands after its name
  for (const line of loose.filter((s) => !s.startsWith("\t"))) {
    const at = line.indexOf(":");
    const its = specials.find((s) => at > 0 && s.name.toLowerCase() === line.slice(0, at).trim().toLowerCase());
    if (its) its.note = [its.note, line.slice(at + 1).trim()].filter(Boolean).join(". ");
    else more.push(line);
  }
  const refresh = numberIn(under.get("tokens") ?? "");
  const foe = {
    name,
    called: name,
    guise: "",
    many: null,
    ends: null,
    vehicle: false,
    page: 0,
    tagline: loose.filter((s) => s.startsWith("\t")).map((s) => s.trim()).join(" "),
    health: health.track,
    morale: morale.track,
    attacks: /** @type {Foe["attacks"]} */ (ATTACKS.filter((key) => under.get(key)).map((key) => attackOf(key, under.get(key) ?? ""))),
    pools: listed("abilities").filter((s) => /\d/u.test(s)).map((s) => ({ name: s.slice(0, s.search(/[+-]?\d/u)).trim(), n: numberIn(s) ?? 0 })),
    specials,
    alertness: odds.alertness,
    stealth: odds.stealth,
    refresh,
    notes: [under.get("description") ?? "", ...more, health.note, morale.note, odds.note, under.get("variants") ?? ""].filter(Boolean),
    misses: /** @type {string[]} */ ([]),
  };
  // a line with anything in it that found no place is kept whole among the notes
  const has = new Set(saidIn(foe));
  foe.notes.push(...[...whole].filter(([label, line]) => tokens(line.slice(line.indexOf(":") + 1)).some((w) => !OWN.has(w) && !has.has(w) && !(label === "misc" && w === "0"))).map(([, line]) => line));
  return foe;
}
