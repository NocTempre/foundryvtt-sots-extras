/**
 * The adventure as typed scenes and clues, for the GM dashboard: each scene's
 * beats, and in them every clue with the abilities or Allegiances that find
 * it, whether it is core, and the clues it opens. Each is a row of the
 * register, known by the spot its heading or paragraph stands at. Pure, so the
 * unit tests check it without Foundry.
 */
import { mayHold } from "../find.mjs";
import { hash } from "../hash.mjs";
import { beatAsksFrom, gridFrom } from "./parts.mjs";
import { PARTY } from "../rules/group-ask-math.mjs";
import { joined, stands } from "./register.mjs";

/** @typedef {import("./adventure.mjs").Block} Block */
/** @typedef {import("./register.mjs").Op} Op */
/**
 * @typedef {object} Row what a heading or paragraph of the adventure is
 * @property {string} key neutral, one of a kind in its book
 * @property {"scene"|"beat"|"clue"|"reveal"|"foe"|"skip"|"text"|"end"} is reveal: the paragraph that says what the scene reveals; foe: a stat block's heading; skip: a sidebar or a map's lettering, told in no beat; text: the paragraph where the beat's prose goes on after one of those; end: a chapter that is no scene
 * @property {number} [takes] how many paragraphs after a stat block's or a sidebar's heading are its own, so that one more is noticed
 * @property {string} [back] the beat a text row goes on with, or whose fight a foe is of, where a beat of its own stands in between
 * @property {number} page the page it starts on
 * @property {number} x where on it
 * @property {number} y and how far down
 * @property {string} [under] in place of a spot, for a clue: the beat in whose list it stands
 * @property {number} [nth] and its place in that list, from 1
 * @property {string} [id] what an older release stamped it
 * @property {number} [n] a scene's number
 * @property {Op} [kind] a scene's type, as printed
 * @property {Op} [starts] what starts a scene no lead goes to
 * @property {string[]} [ins] the scenes before a scene; none where the book does not say
 * @property {string[]} [outs] and after it
 * @property {string[]} [foes] the foes a scene or a beat brings whose stat blocks stand elsewhere
 * @property {boolean} [waits] whether a foe comes into its fight later
 * @property {Record<string, {n: Op, perHero?: boolean}>} [many] how many of some of them it brings
 * @property {boolean} [apart] whether each of them comes alone, such as those of a table to roll on
 * @property {string[]} [tables] the tables to roll on in a scene or beat
 * @property {Op[][]} [grid] a printed table under a beat's heading, a row of cells each
 * @property {import("./parts.mjs").AskRow[]} [asks] what a beat asks of the heroes: tests or points
 * @property {boolean} [either] a beat that happens in place of the one before it, as another ending
 * @property {string} [foe] the stat block's own row
 * @property {boolean} [place] a room or the like, gone to in any order
 * @property {string} [montage] the kind of montage a beat or a scene is told as, a key of the montage table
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
 * @property {boolean} [adrift] nothing leads to it since the clue that did was deleted, so it waits
 * @property {string} [lead] what the table is told freely, that says there is something to ask about
 * @property {number} [rank] the rating an ability needs to find it; 1 while unset
 * @property {string[]} [meant] the heroes it is for: by their entries' keys as read, by their actors' ids in the world; anyone's while unset
 * @property {string} [fact] a name shared by clues that teach the same thing: finding one settles the others
 * @property {number[]} [scenes] the scenes it leads to, by number
 * @property {string[]} [beats] the beats it leads to, by id
 * @property {{health: string, morale: string}} [costs] what finding it does to the finder, as dice
 * @property {boolean|null} [showSkills] whether players see what finds it; null goes by the table's setting
 * @property {boolean|null} [showCore] whether players see it is core; null goes by the table's setting
 * @property {boolean|null} [showFound] whether players see it as soon as one of them finds it; null goes by the Adventure board's switch
 */
/** @typedef {{id?: string, title: string, clues: Clue[], n?: string, spot?: {x: number, y: number}, note?: string, place?: boolean, montage?: string, tables?: string[], either?: boolean, asks?: import("../rules/group-ask-math.mjs").Ask[]}} Section a beat: its heading, its clues and the prose under it for the GM; place: a room or the like, gone to in any order; montage: the kind it is told as round the table; either: it happens in place of the beat before it; tables: those to roll on in it */
/**
 * @typedef {object} TypedScene
 * @property {number} n its number
 * @property {string} title as printed
 * @property {number} from its first page
 * @property {Section[]} sections its beats
 * @property {{a: string, b: string, note: string, needs: string[]}[]} [ways] the paths between them, each needing clues by their ids
 * @property {string} [revelation] what it reveals
 * @property {{title: string, foes: string[], many?: Record<string, import("../rules/muster-math.mjs").Many>, waits?: string[], apart?: boolean}[]} fights the foes whose stat blocks stand in it, by the beat they stand in, with those the beat brings from elsewhere, and the scene's own under its title; each by its row's key; waits: those who come into it later; apart: each in a fight of its own
 * @property {number[]} ins the scenes before it
 * @property {number[]} outs and after it
 * @property {boolean} leads whether the book says which
 * @property {string} [kind] its type, as printed
 * @property {string} [starts] what starts it, where no lead goes to it
 * @property {string} [montage] the kind of montage it is told as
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

/** @typedef {TypedScene & {row: Row, beats: (Omit<Section, "id"> & {key: string})[]}} Reading a scene as it is read, with its row and its beats' keys */
/** @typedef {(op: Op) => any} Read */

/** What a row's own field says, "" where it has none. */
const sayOf = (/** @type {Op|undefined} */ op, /** @type {Read} */ read) => (op ? String(read(op) ?? "") : "");

/**
 * An object without the fields that say nothing.
 * @template {object} T
 * @param {T} from
 * @returns {{[K in keyof T]?: Exclude<T[K], undefined|false|"">}}
 */
const said = (from) => /** @type {any} */ (Object.fromEntries(Object.entries(/** @type {Record<string, unknown>} */ (from)).filter(([, v]) => v !== undefined && v !== false && v !== "")));

/**
 * A scene as its heading opens it, with no beat yet but the one it starts with.
 * @param {Row} row
 * @param {Block} b its heading
 * @param {Read} read
 * @param {(keys: string[]|undefined) => number[]} numbers the numbers of the scenes some keys name
 * @returns {Reading}
 */
const sceneAt = (row, b, read, numbers) => ({
  row, n: Number(row.n), title: b.text, from: b.page ?? 0, sections: [],
  beats: [{ key: row.key, title: b.text, clues: [], ...said({ tables: row.tables }) }],
  fights: [], ins: numbers(row.ins), outs: numbers(row.outs), leads: Boolean(row.ins) || Boolean(row.outs),
  ...said({ kind: sayOf(row.kind, read), starts: sayOf(row.starts, read), montage: row.montage }),
});

/**
 * A beat as its row opens it.
 * @param {Row} row
 * @param {Block} b its heading
 * @param {Read} read
 * @returns {Omit<Section, "id"> & {key: string}}
 */
const beatAt = (row, b, read) => ({
  key: row.key, title: row.name ? sayOf(row.name, read) : b.text, clues: [],
  ...said({
    montage: row.montage,
    note: [sayOf(row.note, read), row.grid ? gridFrom(row.grid, read).note : ""].filter(Boolean).join("\n\n"),
    place: Boolean(row.place), either: Boolean(row.either),
    tables: row.tables,
  }),
  ...(row.asks ? { asks: beatAsksFrom(row.asks, read) } : {}),
});

/**
 * A clue, by its row.
 * @param {Row} row
 * @param {Read} read
 * @param {Ability[]} abilities
 * @param {Map<string, string>} ids each clue's id, by its row's key
 * @returns {Clue}
 */
const clueAt = (row, read, abilities, ids) => ({
  id: String(ids.get(row.key)),
  ...findersOf(row, read, abilities),
  general: Boolean(row.general),
  core: Boolean(row.core && read(row.core)),
  together: Boolean(row.together),
  text: sayOf(row.text, read),
  ...said({ gm: (row.gm ?? []).map((op) => inside(read(op))).filter(Boolean).join("; ") }),
  ...(row.note ? { note: inside(read(row.note)) } : {}),
  ...(row.after ? { after: ids.get(row.after) ?? row.after } : {}),
  ...(row.meant ? { meant: row.meant } : {}),
  ...(row.costs ? { costs: { health: diceOf(row.costs.health, read), morale: diceOf(row.costs.morale, read) } } : {}),
});

/** The beat of a key, the last one where there is none. */
const beatOr = (/** @type {Reading} */ scene, /** @type {string|undefined} */ key) => scene.beats.find((x) => x.key === key) ?? scene.beats[scene.beats.length - 1];

/** A foe of a beat's fight: one fight for each heading. */
function addFoe(/** @type {Reading} */ scene, /** @type {string} */ title, /** @type {string} */ foe, waits = false) {
  let fight = scene.fights.find((f) => f.title === title);
  if (!fight) scene.fights.push(fight = { title, foes: [] });
  fight.foes.push(foe);
  if (waits) fight.waits = [...(fight.waits ?? []), foe];
}

/**
 * The row each heading or paragraph is: the one that stands there, or the one
 * that counts it in its beat's list.
 * @template {Block} T
 * @param {T[]} blocks
 * @param {Row[]} rows
 * @returns {Map<T, Row>}
 */
export function rowsAt(blocks, rows) {
  const at = new Map();
  const list = { beat: "", nth: 0 };
  const isAt = (/** @type {T} */ b) => (/** @type {Row} */ r) => (r.under ? Boolean(b.bullet) && r.under === list.beat && r.nth === list.nth : stands(b, r));
  for (const b of blocks) {
    if (b.bullet) list.nth++;
    const row = rows.find(isAt(b));
    if (!row) continue;
    at.set(b, row);
    if (row.is === "scene" || row.is === "beat") Object.assign(list, { beat: row.key, nth: 0 });
  }
  return at;
}

/** The rows after which prose is not the beat's note, a sidebar's or a stat block's, and those after which it is again. */
const ASIDE = /** @type {Partial<Record<string, boolean>>} */ ({ scene: false, beat: false, clue: false, text: false, foe: true, skip: true });

/**
 * The keys of the sidebars and stat blocks that take more or fewer paragraphs
 * than their rows say: prose of the scene may have gone with them.
 * @param {Block[]} blocks
 * @param {Row[]} rows
 * @returns {string[]}
 */
export function overrun(blocks, rows) {
  const rowOf = rowsAt(blocks, rows);
  /** @type {Map<string, number>} */
  const took = new Map();
  let aside = "";
  // before the first scene and after an end nothing is any beat's to lose
  let open = false;
  for (const b of blocks) {
    const row = rowOf.get(b);
    if (row?.is === "scene" || row?.is === "end") open = row.is === "scene";
    if (!open) aside = "";
    else if (row && mayHold(ASIDE, row.is) !== undefined) {
      aside = ASIDE[row.is] ? row.key : "";
      if (aside) took.set(aside, 0);
    } else if (aside && !row && !b.level) took.set(aside, (took.get(aside) ?? 0) + 1);
  }
  return rows.filter((r) => took.has(r.key) && took.get(r.key) !== (r.takes ?? 0)).map((r) => r.key);
}

/**
 * The scenes, their beats and their clues.
 * @param {Block[]} blocks the adventure's text
 * @param {Row[]} rows
 * @param {(row: Row, own: string) => Read} readerOf what reads a row's ops, own being its paragraph
 * @param {Ability[]} abilities the sheet's
 * @returns {TypedScene[]}
 */
export function typedScenes(blocks, rows, readerOf, abilities) {
  const number = new Map(rows.filter((r) => r.is === "scene").map((r) => [r.key, Number(r.n)]));
  const numbers = (/** @type {string[]|undefined} */ keys) => (keys ?? []).flatMap((key) => number.get(key) ?? []);
  /** @type {Reading[]} */
  const scenes = [];
  /** @type {Map<string, Row>} each clue's row, by its id */
  const told = new Map();
  /** @type {Map<string, string>} each clue's id, by its row's key */
  const ids = new Map(rows.filter((r) => r.is === "clue").map((r) => [r.key, r.id ?? r.key]));
  let open = false;
  let aside = false;
  /** the beat the prose went back to, none when it is the last one */
  let going = "";
  /** @returns {{many?: Record<string, import("../rules/muster-math.mjs").Many>}} */
  const manyOf = (/** @type {Row} */ row) => (row.many ? { many: Object.fromEntries(Object.entries(row.many).map(([key, { n, perHero }]) => [key, { n: Number(readerOf(row, "")(n) ?? 1), perHero: Boolean(perHero) }])) } : {});
  /** The fight with the foes a scene or a beat brings from elsewhere. */
  const fightOf = (/** @type {Row} */ row, /** @type {string} */ title) => (row.foes?.length ? [{ title, foes: [...row.foes], ...manyOf(row), ...said({ apart: Boolean(row.apart) }) }] : []);
  /** Reads a block of the scene being read. */
  const inScene = (/** @type {Reading} */ scene, /** @type {Block} */ b, /** @type {Row|undefined} */ row) => {
    if (row?.is === "beat") going = "";
    if (row?.is === "text" && row.back) going = row.back;
    const beat = beatOr(scene, going);
    switch (row?.is) {
      case "beat": {
        const opened = beatAt(row, b, readerOf(row, b.text));
        scene.beats.push(opened);
        scene.fights.push(...fightOf(row, opened.title));
        break;
      }
      case "reveal":
        scene.revelation = scene.revelation ? `${scene.revelation}\n${b.text}` : b.text;
        break;
      case "clue": {
        const clue = clueAt(row, readerOf(row, b.text), abilities, ids);
        told.set(clue.id, row);
        beat.clues.push(clue);
        break;
      }
      case "skip":
        break;
      default:
        if (row?.is === "foe" && row.foe) addFoe(scene, beatOr(scene, row.back).title, row.foe, row.waits);
        else if (!b.level && (!aside || row?.is === "text")) beat.note = [beat.note, b.bullet ? `\u2022 ${b.text}` : b.text].filter(Boolean).join("\n\n");
    }
  };
  const rowOf = rowsAt(blocks, rows);
  for (const b of blocks) {
    const row = rowOf.get(b);
    if (row?.is === "end") open = false;
    if (row?.is === "scene") {
      scenes.push(sceneAt(row, b, readerOf(row, b.text), numbers));
      open = true;
    } else {
      const scene = scenes.at(-1);
      if (!scene || !open) continue;
      inScene(scene, b, row);
    }
    if (row && (row.is !== "foe" || row.foe)) aside = mayHold(ASIDE, row.is) ?? aside;
  }
  return scenes.map(({ row, beats, ...scene }) => {
    const kept = beats.filter((x) => x.clues.length || x.note || x.tables);
    for (const clue of kept.flatMap((x) => x.clues)) {
      const to = told.get(clue.id)?.to ?? [];
      const at = kept.flatMap((x) => (to.includes(x.key) ? [x.key] : []));
      if (numbers(to).length) clue.scenes = numbers(to);
      if (at.length) clue.beats = at;
    }
    // those whose blocks stand under the scene's own heading fight beside those it brings from elsewhere
    const own = scene.fights.find((f) => f.title === scene.title);
    const brought = fightOf(row, scene.title).at(0);
    const fights = brought ? [...scene.fights.filter((f) => f !== own), { ...brought, foes: [...(own?.foes ?? []), ...brought.foes] }] : scene.fights;
    return { ...scene, fights, sections: kept.map(({ key, ...x }) => ({ id: key, ...x })) };
  });
}

/**
 * A scene's beats, an effect they ask for against a foe and a chase naming the foes themselves.
 * @template {{asks?: import("../rules/group-ask-math.mjs").Ask[]}} T
 * @param {T[]} sections
 * @param {Map<string, {uuid: string}>} foes the world's, by their rows' keys
 * @returns {T[]}
 */
export const asksNaming = (sections, foes) => {
  const at = (/** @type {string} */ key) => foes.get(key)?.uuid ?? "";
  // one the import left out is in no chase
  const named = (/** @type {import("../rules/group-ask-math.mjs").ChaseAsk} */ chase) => ({ ...chase, people: chase.people.flatMap((p) => (p.who === PARTY || at(p.who) ? [{ ...p, who: p.who === PARTY ? PARTY : at(p.who) }] : [])) });
  return sections.map((s) => (s.asks ? { ...s, asks: s.asks.map((a) => ({ ...a, against: at(a.against), ...(a.chase ? { chase: named(a.chase) } : {}) })) } : s));
};

/**
 * A scene's fights as the module keeps them: the foes whose stat blocks one
 * beat prints stand together.
 * @param {TypedScene} scene
 * @param {Map<string, {uuid: string, name: string, many: import("../rules/muster-math.mjs").Many|null}>} foes the world's, by their rows' keys
 * @returns {import("./fights.mjs").Fight[]}
 */
export function fightsOf(scene, foes) {
  return scene.fights
    .flatMap(({ title, foes: keys, many, waits, apart }) => {
      // one with two blocks, such as a person and what they turn into, stands there once
      const all = [...new Set(keys)].flatMap((key) => {
        const foe = foes.get(key);
        return foe ? [{ key, foe: { ...foe, many: many?.[key] ?? foe.many, ...(waits?.includes(key) ? { waits: true } : {}) } }] : [];
      });
      return apart ? all.map(({ key, foe }) => ({ id: `${title} ${key}`, name: foe.name, foes: [foe] })) : [{ id: title, name: title, foes: all.map((x) => x.foe) }];
    })
    .map(({ id, ...fight }) => ({ key: `s${scene.n}-${hash(id)}`, ...fight }))
    .filter((f) => f.foes.length);
}
