/**
 * What the window that reads an official sheet shows: each thing the sheet
 * says and the hero has not, the doubtful ones first, then what is the same
 * on both, and what the sheet says nothing about. Pure.
 */
import { CIRCLES } from "../sheet/layout.mjs";
import { LINES, circlesFor, differences, fromSheet, same as sameName } from "./sheet-hero.mjs";

/** @typedef {import("./sheet-hero.mjs").SheetHero} SheetHero */
/** @typedef {import("./sheet-places.mjs").Layout} Layout */
/** @typedef {{key: string, was: any, now: any, on: boolean, doubt: boolean, choices: number[], place: string}} Row on: ticked; doubt: to be looked at; choices: the numbers it may be; place: where on the page it is said */
/** @typedef {{rows: Row[], same: {key: string, value: any}[], absent: string[]}} Review absent: what only the hero has, and no place here for it */

const TRACKS = ["health", "morale"];
/** What goes on the page after the sheet, where there is one. */
const AFTER = /** @type {const} */ (["languages", "changes", "owed", "others"]);
const EITHER = ["profession", "ancestry"];
/** Two marks of which the sheet has one: that one takes the other away. */
const PAIRS = new Map([["spheresHealth", "spheresMorale"], ["spheresMorale", "spheresHealth"], ["frailtyHealth", "frailtyMorale"], ["frailtyMorale", "frailtyHealth"]]);

/** Whether a value says anything. */
const says = (/** @type {any} */ v) => (Array.isArray(v) ? v.length > 0 : Boolean(v));

/** Where on the sheet a change's value stands, for one that has one place of its own. */
function placeOf(/** @type {string} */ key) {
  const [what, id = ""] = key.split(".");
  if (what === "ranks") return TRACKS.includes(id) ? id : `ability.${id}`;
  if (what === "pools") return TRACKS.includes(id) ? id : `pool.${id}`;
  return what === "said" ? id : what;
}

/**
 * An empty row of circles or an empty mark: as likely never filled in as meant.
 * @param {string} key
 * @param {SheetHero} hero what the sheet says
 */
function empty(key, hero) {
  const [what, id = ""] = key.split(".");
  if (what === "said") return hero.said[id] === false && hero.said[PAIRS.get(id) ?? ""] !== true;
  return (what === "ranks" || what === "pools") && !TRACKS.includes(id) && hero.ranks[id].rating === 0;
}

/**
 * A full row of circles says that many or more: the hero's own number stands where it is past them.
 * @param {SheetHero} has
 * @param {SheetHero} hero what the sheet says, set right in place
 */
function pastCircles(has, hero) {
  for (const [key, points] of Object.entries(hero.ranks)) {
    const mine = Object.hasOwn(has.ranks, key) ? has.ranks[key].rating : 0;
    if (!TRACKS.includes(key) && points.rating === circlesFor(key)) points.rating = Math.max(points.rating, mine);
  }
  for (const a of hero.allegiances) {
    const mine = has.allegiances.find((m) => m.side === a.side && sameName(m.name) === sameName(a.name));
    if (mine && a.rating === CIRCLES.allegiance) a.rating = Math.max(a.rating, mine.rating);
  }
}

/**
 * The hero a reading makes, with what it cannot say left as the hero has it.
 * @param {SheetHero} has
 * @param {import("./sheet-places.mjs").Reading["values"]} values
 * @param {boolean} drawn from a picture, which has no words
 * @param {(said: string) => boolean} isLevel
 */
function whole(has, values, drawn, isLevel) {
  const { hero, now, left } = fromSheet(values);
  pastCircles(has, hero);
  for (const list of [...LINES, ...AFTER, /** @type {const} */ ("allegiances")]) {
    const missing = AFTER.some((l) => l === list) && !says(values[`more.${list}`]);
    if (drawn || missing) Object.assign(hero, { [list]: has[list] });
  }
  // a Lifestyle the rules' table has no level for has no home on the hero
  if (hero.said.lifestyle && !isLevel(String(hero.said.lifestyle))) {
    delete hero.said.lifestyle;
    left.push("lifestyle");
  }
  // a hero has a Profession or an Ancestry
  const [own, other] = Object.hasOwn(has.said, "ancestry") ? EITHER.toReversed() : EITHER;
  if (hero.said[own] && hero.said[other]) {
    hero.said = Object.fromEntries(Object.entries(hero.said).filter(([key]) => key !== other));
    left.push(other);
  }
  return { hero, now, left };
}

/**
 * A line of What is Best in Life? the sheet has another in place of is one change, not two.
 * @param {import("./sheet-hero.mjs").Change[]} changes
 * @param {SheetHero} has
 * @param {SheetHero} hero
 */
function paired(changes, has, hero) {
  const out = [...changes];
  for (const [i, was] of has.best.entries()) {
    const gone = out.findIndex((c) => c.key === "best" && c.was === was && c.now === undefined);
    const come = out.findIndex((c) => c.key === "best" && c.was === undefined && c.now === hero.best[i]);
    if (gone < 0 || come < 0) continue;
    out[come] = { key: "best", was, now: hero.best[i] };
    out.splice(gone, 1);
  }
  return out;
}

/**
 * @param {SheetHero} has the hero
 * @param {import("./sheet-places.mjs").Reading} reading
 * @param {{layout: Layout, drawn: boolean, isLevel: (said: string) => boolean}} sheet drawn: read off a picture
 * @returns {Review}
 */
export function review(has, { values, unsure }, { layout, drawn, isLevel }) {
  const { hero, now, left } = whole(has, values, drawn, isLevel);
  const lines = { best: "best", allegiances: "allegiance" };
  /** A line past those the sheet prints, with no page after it to say it is gone. */
  const past = (/** @type {import("./sheet-hero.mjs").Change} */ { key, was, now: to }) => {
    if (to !== undefined || (key !== "best" && key !== "allegiances") || says(values[`more.${key}`])) return false;
    return !Object.hasOwn(layout.fields, `${lines[key]}${has[key].findIndex((e) => e === was) + 1}`);
  };
  const changes = paired(differences(has, hero, now), has, hero).filter((c) => !past(c));
  /** @type {Row[]} */
  const rows = changes.map(({ key, was, now: to }) => {
    const place = placeOf(key);
    const at = Object.hasOwn(layout.fields, place) ? layout.fields[place] : {};
    // a ring or a cross by hand is a guess on a picture
    const guess = drawn && ["track", "loop", "tick"].some((kind) => kind in at);
    const choices = Object.hasOwn(unsure, place) ? unsure[place] : [];
    const doubt = guess || choices.length > 1;
    return { key, was, now: to, on: to !== undefined && !(drawn && doubt) && !empty(key, hero), doubt, choices, place };
  });
  const seen = new Set(rows.map((r) => r.place));
  for (const [place, choices] of Object.entries(unsure)) {
    const key = place.startsWith("ability.") ? place.replace("ability", "ranks") : `ranks.${place}`;
    const id = key.slice("ranks.".length);
    const mine = Object.hasOwn(has.ranks, id) ? has.ranks[id].rating : null;
    if (!seen.has(place) && mine !== null) rows.push({ key, was: mine, now: mine, on: !drawn, doubt: true, choices, place });
  }
  const changed = new Set(rows.map((r) => r.key));
  const same = [
    ...Object.entries(hero.said).filter(([key, value]) => value !== false && !changed.has(`said.${key}`)).map(([key, value]) => ({ key: `said.${key}`, value })),
    ...Object.entries(hero.ranks).filter(([key]) => !changed.has(`ranks.${key}`)).map(([key, { rating }]) => ({ key: `ranks.${key}`, value: rating })),
  ];
  const lists = drawn ? [...LINES, ...AFTER, /** @type {const} */ ("allegiances")] : AFTER.filter((list) => !says(values[`more.${list}`]));
  const absent = [...new Set([...left, ...Object.keys(has.said).filter((key) => says(has.said[key]) && !Object.hasOwn(hero.said, key)), ...lists.filter((list) => has[list].length)])];
  return { rows: [...rows.filter((r) => r.doubt), ...rows.filter((r) => !r.doubt)], same, absent };
}
