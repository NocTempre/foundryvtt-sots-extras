/**
 * A chapter that describes one thing after another under headings (a book's
 * abilities, its factions) cut into those things, for an entry that reads the
 * text in full. Pure, so the unit tests check it without Foundry.
 */
import { chaptersOf, flowOf } from "./adventure.mjs";

/** @typedef {import("./register.mjs").Run} Run */
/** @typedef {import("./register.mjs").Box} Box */
/** @typedef {import("./adventure.mjs").Block} Block */
/**
 * @typedef {object} Sections how the chapter marks its things
 * @property {import("./adventure.mjs").Flow} flow how its pages are laid out
 * @property {string} [opens] the heading that stands straight under a thing's name, where the names are not known
 * @property {string} [ends] a pattern for headings that end a thing without starting one, such as a group's
 * @property {({page: number, section?: number} & Box)[]} [boxes] text set apart in a box: left out, or read at the end of the section it belongs to
 */

/**
 * @typedef {object} Entries how a chapter's entries (gear, a poison, a Sphere) give their fields
 * @property {import("./adventure.mjs").Flow} flow how its pages are laid out
 * @property {string} has a pattern some paragraph under an entry's name matches, so a heading over anything else is passed by
 * @property {Record<string, string>} [labelled] a field by the pattern its own paragraph opens with; what follows is its value, or the whole of a paragraph that is nothing else
 * @property {{field: string, from: string, pattern: string}} [tail] a field the page sets at the end of another one's line; group 1 is the value
 * @property {Record<string, string>} [tags] a weapon's tags by the pattern that gives each one's number, or a word that stands for none
 * @property {string} [weapon] the pattern that gives a weapon its damage modifier; an entry without it is no weapon
 * @property {Record<string, string[]>} [found] a field by patterns looked for in the entry's text, the first that matches; its groups are the value, a comma between two
 * @property {{from: string, fields: Record<string, string[]>}} [staged] fields that hold a number for each of the numbered ones (from1, from2...), by patterns looked for in each
 * @property {{names: string, found: Record<string, string[]>}[]} [shared] fields the text over a kind of entry gives for all of them, where an entry does not say itself; names: a pattern for theirs
 * @property {Record<string, string>} [marks] a yes or no, by a pattern looked for in the entry's first paragraph, which is then not text
 * @property {({page: number} & Box)[]} [boxes] text set apart in a box, left out
 */

const COUNTS = ["none", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
const TIMES = ["", "once", "twice", "thrice", "", "", "", "", "", "", ""];
const FOLD = ["", "", "doubled", "tripled", "", "", "", "", "", "", ""];

/**
 * A number as a page writes it, in figures or as a word ("five", "once", "doubled"); NaN for anything else.
 * @param {string} text
 */
export function numberOf(text) {
  const word = text.trim().toLowerCase();
  const n = word ? [COUNTS, TIMES, FOLD].map((list) => list.indexOf(word)).find((i) => i >= 0) : undefined;
  return word ? (n ?? Number(word)) : NaN;
}

/**
 * What the first pattern that matches finds: its groups, with commas between.
 * @param {string} text
 * @param {string[]} patterns
 */
const firstOf = (text, patterns) => patterns.map((p) => (text.match(new RegExp(p)) ?? []).slice(1).filter(Boolean).join(", ")).find(Boolean) ?? "";

/**
 * A chapter's entries, each with its fields and the HTML of the text that is none of them.
 * @param {Record<number, Run[]>} pages
 * @param {Entries} at
 * @returns {{name: string, page: number, fields: Record<string, string|boolean>, html: string, weapon?: {modifier: number, tags: string[], text: string}}[]}
 */
export function entriesOf(pages, at) {
  /** @type {Record<number, Box[]>} */
  const skip = {};
  for (const { page, ...box } of at.boxes ?? []) (skip[page] ??= []).push(box);
  /** @type {Block[][]} */
  const groups = [];
  for (const b of flowOf(pages, at.flow, skip)) {
    if (b.level) groups.push([b]);
    else groups.at(-1)?.push(b);
  }
  const has = new RegExp(at.has);
  // what stands over the entries of a kind
  const over = at.shared ? groups.filter((g) => !g.slice(1).some((b) => has.test(b.text))).flatMap((g) => g.slice(1).map((b) => b.text)).join(" ") : "";
  return groups.filter((g) => g.slice(1).some((b) => has.test(b.text))).map(([head, ...rest]) => {
    /** @type {Record<string, string|boolean>} */
    const fields = {};
    if (at.marks) {
      const first = rest.shift()?.text ?? "";
      for (const [field, pattern] of Object.entries(at.marks)) fields[field] = new RegExp(pattern).test(first);
    }
    const text = rest.filter((b) => {
      const hit = Object.entries(at.labelled ?? {}).find(([field, pattern]) => !(field in fields) && new RegExp(pattern).test(b.text));
      if (hit) fields[hit[0]] = b.text.replace(new RegExp(hit[1]), "").trim() || b.text;
      return !hit;
    });
    const tail = at.tail && !fields[at.tail.field] ? String(fields[at.tail.from] ?? "").match(new RegExp(at.tail.pattern)) : null;
    if (at.tail && tail) {
      fields[at.tail.field] = tail[1];
      fields[at.tail.from] = String(fields[at.tail.from]).slice(0, tail.index).trim();
    }
    const whole = rest.map((b) => b.text).join(" ");
    for (const [field, patterns] of Object.entries(at.found ?? {})) fields[field] = firstOf(whole, patterns);
    if (at.staged) {
      const { from } = at.staged;
      const steps = Object.keys(at.labelled ?? {}).filter((f) => f.startsWith(from)).map((_, i) => String(fields[`${from}${i + 1}`] ?? ""));
      for (const [field, patterns] of Object.entries(at.staged.fields)) {
        const each = steps.map((s) => firstOf(s, patterns) || "0");
        fields[field] = each.some((n) => n !== "0") ? each.join(", ") : "";
      }
    }
    for (const kind of at.shared ?? []) if (new RegExp(kind.names).test(head.text)) for (const [field, patterns] of Object.entries(kind.found)) fields[field] ||= firstOf(over, patterns);
    const modifier = at.weapon ? whole.match(new RegExp(at.weapon))?.[1] : undefined;
    const tags = Object.entries(at.tags ?? {}).flatMap(([tag, pattern]) => { const said = whole.match(new RegExp(pattern))?.[1]; return said ? [Number.isInteger(numberOf(said)) ? `${tag} ${numberOf(said)}` : tag] : []; });
    const weapon = modifier === undefined ? {} : { weapon: { modifier: Number(modifier), tags, text: text.map((b) => b.text).join("\n\n") } };
    return { name: head.text, page: head.page ?? 0, ...weapon, fields, html: chaptersOf(text, head.text)[0]?.html ?? "" };
  });
}

/**
 * The text as sections, each a name and the HTML under it, with the page it starts on.
 * @param {Record<number, Run[]>} pages
 * @param {Sections} at
 * @param {(name: string) => boolean} [isName] whether a heading names a thing, where the names are known
 * @returns {{name: string, html: string, page: number}[]}
 */
export function sectionsOf(pages, at, isName = () => false) {
  /** @type {Record<number, Box[]>} */
  const skip = {};
  for (const { page, x0, y0, x1, y1 } of at.boxes ?? []) (skip[page] ??= []).push({ x0, y0, x1, y1 });
  const ends = at.ends ? new RegExp(at.ends) : null;
  /** @type {Block[][]} */
  const out = [];
  let open = false;
  const blocks = flowOf(pages, at.flow, skip);
  blocks.forEach((b, i) => {
    const next = blocks[i + 1];
    if (b.level && (at.opens ? Boolean(next?.level) && next.text === at.opens : isName(b.text))) {
      out.push([{ ...b, level: 1 }]);
      open = true;
    } else if (b.level === 1 || (b.level && ends?.test(b.text))) open = false;
    // a heading inside a section stands under its name, whatever its size in the book
    else if (open) out[out.length - 1].push(b.level ? { ...b, level: 2 } : b);
  });
  for (const { page, section, x0, y0, x1, y1 } of at.boxes ?? []) {
    if (section === undefined) continue;
    const runs = (pages[page] ?? []).filter((r) => r.x >= x0 && r.x < x1 && r.y >= y0 && r.y <= y1);
    // a box is one column of its own, wherever it stands on the page
    const own = flowOf({ [page]: runs }, { ...at.flow, pages: [page, page], split: x1, omit: [] });
    out[section]?.push(...own.map((b) => (b.level ? { ...b, level: 3 } : b)));
  }
  return out.flatMap((section) => chaptersOf(section, "")).filter((s) => s.html);
}
