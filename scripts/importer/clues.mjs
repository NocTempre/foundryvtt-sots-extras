/**
 * The adventure as typed scenes and clues, for the GM dashboard: each scene's
 * beats, and in them every clue with the abilities or Allegiances that find
 * it, whether it is core, and the clues it opens. Each is a row of the
 * register, known by the spot its heading or paragraph stands at. Pure, so the
 * unit tests check it without Foundry.
 */
import { beatAsksFrom, gridFrom } from "./parts.mjs";
import { joined, stands } from "./register.mjs";

/** @typedef {import("./adventure.mjs").Block} Block */
/** @typedef {import("./register.mjs").Op} Op */
/**
 * @typedef {object} Row what a heading or paragraph of the adventure is
 * @property {string} key neutral, one of a kind in its book
 * @property {"scene"|"beat"|"clue"|"reveal"|"foe"|"skip"|"end"} is reveal: the paragraph that says what the scene reveals; foe: a stat block's heading; skip: a sidebar or a map's lettering, told in no beat; end: a chapter that is no scene
 * @property {number} page the page it starts on
 * @property {number} x where on it
 * @property {number} y and how far down
 * @property {string} [id] what an older release stamped it
 * @property {number} [n] a scene's number
 * @property {Op} [kind] a scene's type, as printed
 * @property {Op} [starts] what starts a scene no lead goes to
 * @property {string[]} [ins] the scenes before a scene; none where the book does not say
 * @property {string[]} [outs] and after it
 * @property {string[]} [foes] the foes a scene brings whose stat blocks stand elsewhere
 * @property {Record<string, {n: Op, perHero?: boolean}>} [many] how many of some of them it brings
 * @property {string[]} [tables] the tables to roll on in a scene or beat
 * @property {Op[][]} [grid] a printed table under a beat's heading, a row of cells each
 * @property {import("./parts.mjs").AskRow[]} [asks] what a beat asks of the heroes: tests or points
 * @property {boolean} [either] a beat that happens in place of the one before it, as another ending
 * @property {string} [foe] the stat block's own row
 * @property {boolean} [place] a room or the like, gone to in any order
 * @property {boolean} [montage] a beat or a scene told round the table
 * @property {Op} [name] a room's name, where its paragraph opens with it
 * @property {Op[]} [finders] who finds a clue: a name matched whole with the world's abilities, groups and Allegiances, or a pick of the sheet's own key
 * @property {boolean} [general] anyone finds it
 * @property {boolean} [together] the finders are used together, not any one of them
 * @property {Op} [core] the mark of a clue the adventure moves on through
 * @property {Op} [note] a condition on finding it, or what a room's paragraph says after its name
 * @property {Op} [text] what the finder learns
 * @property {Op[]} [gm] the book's notes for the GM
 * @property {string} [after] the clue it follows from
 * @property {string[]} [to] the scenes and beats it leads to
 * @property {string[]} [meant] the ready-made heroes it is for; anyone's where the book does not say
 * @property {{health?: Op, morale?: Op}} [costs] what finding it does to the finder, as dice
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
 * @property {string[]} [meant] the heroes it is for: by their entries' keys as read, by their actors' ids in the world; anyone's while unset
 * @property {string} [fact] a name shared by clues that teach the same thing: finding one settles the others
 * @property {number[]} [scenes] the scenes it leads to, by number
 * @property {string[]} [beats] the beats it leads to, by id
 * @property {{health: string, morale: string}} [costs] what finding it does to the finder, as dice
 * @property {boolean|null} [showSkills] whether players see what finds it; null goes by the table's setting
 * @property {boolean|null} [showCore] whether players see it is core; null goes by the table's setting
 */
/** @typedef {{title: string, clues: Clue[], note?: string, place?: boolean, montage?: boolean, tables?: string[], either?: boolean, asks?: import("../rules/group-ask-math.mjs").Ask[]}} Section a beat: its heading, its clues and the prose under it for the GM; place: a room or the like, gone to in any order; montage: told round the table; either: it happens in place of the beat before it; tables: those to roll on in it */
/**
 * @typedef {object} TypedScene
 * @property {number} n its number
 * @property {string} title as printed
 * @property {number} from its first page
 * @property {Section[]} sections its beats
 * @property {string} [revelation] what it reveals
 * @property {{title: string, foes: string[], many?: Record<string, import("../rules/muster-math.mjs").Many>}[]} fights the foes whose stat blocks stand in it, by the beat they stand in, and those it brings from elsewhere under its own title; each by its row's key
 * @property {number[]} ins the scenes before it
 * @property {number[]} outs and after it
 * @property {boolean} leads whether the book says which
 * @property {string} [kind] its type, as printed
 * @property {string} [starts] what starts it, where no lead goes to it
 * @property {boolean} [montage] told round the table
 */
/** @typedef {{key: string, name: string, group?: string}} Ability */

/** A note without the brackets the page sets round it. */
const inside = (/** @type {unknown} */ note) => String(/** @type {string|number|null|undefined} */ (note) ?? "").replace(/^[([](?<inside>.*)[)\]][.,;:]?$/u, "$1");

/**
 * Dice as Foundry rolls them, however the page spaced them ("1 d6").
 * @param {Op|undefined} op
 * @param {(op: Op) => any} read
 */
const diceOf = (op, read) => String((op && read(op)) ?? "").replace(/\s/gu, "");

/** A name as names are matched: whole, in any case, with any apostrophe, a possessive or not, "and" or "&". */
const plainName = (/** @type {string} */ name) => name.toLowerCase().replace(/['\u2018\u2019]s?(?!\p{L})/gu, "").replace(/&/gu, "and").replace(/s\b/gu, "").replace(/\s+/gu, " ").trim();

/**
 * Who finds a clue, by what its finders say: an ability, every ability of a group, or else an Allegiance.
 * @param {Row} row
 * @param {(op: Op) => any} read
 * @param {Ability[]} abilities
 * @returns {{abilities: string[], allegiances: string[]}}
 */
function findersOf(row, read, abilities) {
  /** @type {Set<string>} */
  const found = new Set();
  const allegiances = [];
  for (const op of row.finders ?? []) {
    // a dash that set the name off, as in "Enemies -Lamplighters", is not part of it
    const said = String(read(op) ?? "").replace(/^[-\u2013]\s*/u, "");
    const hits = abilities.filter((a) => (op.op === "pick" ? a.key === said : [a.name, a.group ?? ""].some((name) => plainName(name) === plainName(said))));
    for (const a of hits) found.add(a.key);
    if (said && !hits.length) allegiances.push(joined([said]));
  }
  return { abilities: [...found], allegiances };
}

/**
 * The scenes, their beats and their clues.
 * @param {Block[]} blocks the adventure's text
 * @param {Row[]} rows
 * @param {(row: Row, own: string) => (op: Op) => any} readerOf what reads a row's ops, own being its paragraph
 * @param {Ability[]} abilities the sheet's
 * @returns {TypedScene[]}
 */
export function typedScenes(blocks, rows, readerOf, abilities) {
  const number = new Map(rows.filter((r) => r.is === "scene").map((r) => [r.key, Number(r.n)]));
  const numbers = (/** @type {string[]|undefined} */ keys) => (keys ?? []).flatMap((key) => number.get(key) ?? []);
  /** @type {(TypedScene & {row: Row, beats: (Section & {key: string})[]})[]} */
  const scenes = [];
  /** @type {Map<string, Row>} each clue's row, by its id */
  const told = new Map();
  /** @type {Map<string, string>} each clue's id, by its row's key */
  const ids = new Map(rows.filter((r) => r.is === "clue").map((r) => [r.key, r.id ?? r.key]));
  let open = false;
  // inside a sidebar or a stat block, prose is not the beat's note
  let aside = false;
  for (const b of blocks) {
    const row = rows.find((r) => stands(b, r));
    if (row?.is === "scene") {
      const read = readerOf(row, b.text);
      const kind = row.kind ? String(read(row.kind) ?? "") : "";
      const starts = row.starts ? String(read(row.starts) ?? "") : "";
      scenes.push({ row, n: Number(row.n), title: b.text, from: b.page ?? 0, sections: [], beats: [{ key: row.key, title: b.text, clues: [], ...(row.tables ? { tables: row.tables } : {}) }], fights: [], ins: numbers(row.ins), outs: numbers(row.outs), leads: Boolean(row.ins) || Boolean(row.outs), ...(kind ? { kind } : {}), ...(starts ? { starts } : {}), ...(row.montage ? { montage: true } : {}) });
      open = true;
      aside = false;
      continue;
    }
    if (row?.is === "end") open = false;
    const scene = scenes.at(-1);
    if (!scene || !open) continue;
    const beat = scene.beats[scene.beats.length - 1];
    if (row?.is === "beat") {
      const read = readerOf(row, b.text);
      const note = [row.note ? String(read(row.note) ?? "") : "", row.grid ? gridFrom(row.grid, read).note : ""].filter(Boolean).join("\n\n");
      scene.beats.push({ key: row.key, title: row.name ? String(read(row.name) ?? "") : b.text, clues: [], ...(row.montage ? { montage: true } : {}), ...(note ? { note } : {}), ...(row.place ? { place: true } : {}), ...(row.either ? { either: true } : {}), ...(row.asks ? { asks: beatAsksFrom(row.asks, read) } : {}), ...(row.tables ? { tables: row.tables } : {}) });
      aside = false;
    } else if (row?.is === "reveal") scene.revelation = scene.revelation ? `${scene.revelation}\n${b.text}` : b.text;
    else if (row?.is === "foe" && row.foe) {
      const fight = scene.fights.find((f) => f.title === beat.title);
      if (fight) fight.foes.push(row.foe);
      else scene.fights.push({ title: beat.title, foes: [row.foe] });
      aside = true;
    } else if (row?.is === "skip") aside = true;
    else if (row?.is === "clue") {
      const read = readerOf(row, b.text);
      const gm = (row.gm ?? []).map((op) => inside(read(op))).filter(Boolean).join("; ");
      const id = /** @type {string} */ (ids.get(row.key));
      told.set(id, row);
      beat.clues.push({
        id,
        ...findersOf(row, read, abilities),
        general: Boolean(row.general),
        core: Boolean(row.core && read(row.core)),
        together: Boolean(row.together),
        text: String((row.text && read(row.text)) ?? ""),
        ...(gm ? { gm } : {}),
        ...(row.note ? { note: inside(read(row.note)) } : {}),
        ...(row.after ? { after: ids.get(row.after) ?? row.after } : {}),
        ...(row.meant ? { meant: row.meant } : {}),
        ...(row.costs ? { costs: { health: diceOf(row.costs.health, read), morale: diceOf(row.costs.morale, read) } } : {}),
      });
    } else if (!b.level && !b.bullet && !aside) beat.note = beat.note ? `${beat.note}\n\n${b.text}` : b.text;
  }
  /** @returns {{many?: Record<string, import("../rules/muster-math.mjs").Many>}} */
  const manyOf = (/** @type {Row} */ row) => (row.many ? { many: Object.fromEntries(Object.entries(row.many).map(([key, { n, perHero }]) => [key, { n: Number(readerOf(row, "")(n) ?? 1), perHero: Boolean(perHero) }])) } : {});
  return scenes.map(({ row, beats, ...scene }) => {
    const kept = beats.filter((x) => x.clues.length || x.note || x.tables);
    for (const clue of kept.flatMap((x) => x.clues)) {
      const to = told.get(clue.id)?.to ?? [];
      const at = kept.flatMap((x, i) => (to.includes(x.key) ? [beatId(i)] : []));
      if (numbers(to).length) clue.scenes = numbers(to);
      if (at.length) clue.beats = at;
    }
    const fights = row.foes?.length ? [...scene.fights, { title: scene.title, foes: row.foes, ...manyOf(row) }] : scene.fights;
    return { ...scene, fights, sections: kept.map(({ key: _, ...x }) => x) };
  });
}

/**
 * A beat's id as an import gives it: its place among the scene's beats.
 * @param {number} i
 */
export const beatId = (i) => `b${i + 1}`;

/**
 * A short, stable hash of a string (FNV-1a, in base 36).
 * @param {string} s
 */
export function hash(s) {
  let h = 0x81_1C_9D_C5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01_00_01_93) >>> 0;
  }
  return h.toString(36);
}

/**
 * A scene's fights as the module keeps them: the foes whose stat blocks one
 * beat prints stand together.
 * @param {TypedScene} scene
 * @param {Map<string, {uuid: string, name: string, many: import("../rules/muster-math.mjs").Many|null}>} foes the world's, by their rows' keys
 * @returns {import("../adventure/fights.mjs").Fight[]}
 */
export function fightsOf(scene, foes) {
  return scene.fights
    .map(({ title, foes: keys, many }) => ({
      key: `s${scene.n}-${hash(title)}`,
      name: title,
      // one with two blocks, such as a person and what they turn into, stands there once
      foes: [...new Set(keys)].flatMap((key) => {
        const foe = foes.get(key);
        return foe ? { ...foe, many: many?.[key] ?? foe.many } : [];
      }),
    }))
    .filter((f) => f.foes.length);
}
