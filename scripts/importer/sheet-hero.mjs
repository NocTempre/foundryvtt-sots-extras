/**
 * A hero as the official character sheet has them: plain values that go onto
 * a layout's places and come back off them, and what differs between two.
 * What the sheet prints no room for goes on a page after it, a line each.
 * Pure, so entry by hand and entry by sheet can be held side by side.
 */
/** @typedef {import("./sheet-places.mjs").Value} Value */
/** @typedef {{name: string, side: "for"|"against", rating: number, pool?: number}} Ally */
/** @typedef {{rating: number, pool: number}} Points */
/**
 * What is not said is not there: a blank box says nothing about the hero.
 * @typedef {object} SheetHero
 * @property {Record<string, string|number|boolean>} said the boxes with one value: name, profession, ancestry, adjectives, trueName, wealth, lifestyle, ap, hitThreshold, armor, moraleThreshold, grit, spheresHealth, spheresMorale, frailtyHealth, frailtyMorale
 * @property {Record<string, Points>} ranks each ability's rating and pool by its key, Health and Morale by theirs
 * @property {{name: string, rating: number}[]} others abilities the sheet does not print
 * @property {string[]} best What is Best in Life?
 * @property {Ally[]} allegiances each with its side and rank
 * @property {Ally[]} owed Favors and Grudges: points that come with no rank
 * @property {string[]} gear one item each
 * @property {string[]} spheres Sorcerous Spheres
 * @property {string[]} languages one each
 * @property {string[]} changes what Corruption changed
 */
/** @typedef {{values: Record<string, Value>, more: Record<string, string>, kept: Record<string, string>}} Written more: the page after the sheet, by its box; kept: what a sheet saved with points spent keeps out of sight, to be read back whole */

const TRACKS = ["health", "morale"];
/** The lines the sheet has for What is Best in Life? */
const BEST = ["best1", "best2", "best3"];
const SAID = ["name", "profession", "ancestry", "adjectives", "trueName", "wealth", "lifestyle", "ap", "hitThreshold", "armor", "moraleThreshold", "grit", "spheresHealth", "spheresMorale", "frailtyHealth", "frailtyMorale"];
const NUMBERS = ["wealth", "ap", "hitThreshold", "armor", "moraleThreshold", "grit"];
/** The lists that are a line of text each. */
export const LINES = /** @type {const} */ (["best", "gear", "spheres", "languages", "changes"]);

const linesOf = (/** @type {unknown} */ v) => (typeof v === "string" ? v : "").trim().split(/\s*\n\s*/u).filter(Boolean);
/** The gear box's items, parted by semicolons; one inside brackets is part of its item. */
const itemsOf = (/** @type {string} */ box) => (oneLine(box).match(/(?:\([^)]*\)|[^;])+/gu) ?? []).map((item) => item.trim()).filter(Boolean);
const oneLine = (/** @type {string} */ s) => s.replace(/\s*\n\s*/gu, " ").trim();
/** A line that ends in its number, as this module writes it. */
const counted = (/** @type {string} */ line) => {
  const { name = line, rating = "0" } = /^(?<name>.*?)\s+(?<rating>\d+)$/u.exec(line)?.groups ?? {};
  return { name, rating: Number(rating) };
};

/**
 * A hero's values by a layout's places.
 * @param {SheetHero} hero
 * @param {import("./sheet-places.mjs").Layout} layout
 * @param {boolean} [now] the points as they stand now, not as after a rest
 * @returns {Written}
 */
export function toSheet(hero, layout, now = false) {
  /** @type {Written} */
  const out = { values: {}, more: {}, kept: {} };
  const has = (/** @type {string} */ key) => Object.hasOwn(layout.fields, key);
  /** What a box takes, and the rest for the page after. */
  const put = (/** @type {string} */ key, /** @type {Value} */ value) => {
    if (has(key)) out.values[key] = value;
    else if (value !== "" && value !== 0 && value !== false) out.more[key] = String(value);
  };
  for (const key of SAID) if (Object.hasOwn(hero.said, key)) put(key, hero.said[key]);
  for (const [key, { rating, pool }] of Object.entries(hero.ranks)) {
    if (TRACKS.includes(key)) out.values[key] = now ? pool : rating;
    else out.values[`ability.${key}`] = rating;
    if (now && TRACKS.includes(key)) out.kept[key] = String(rating);
    if (now && has(`pool.${key}`)) out.values[`pool.${key}`] = String(pool);
  }
  if (now) out.kept.points = "now";
  const best = hero.best.map(oneLine);
  best.forEach((text, i) => {
    if (has(`best${i + 1}`)) out.values[`best${i + 1}`] = text;
  });
  const side = (/** @type {Ally} */ a, /** @type {[string, string]} */ [good, bad]) => `${a.side === "against" ? bad : good}: ${oneLine(a.name)}`;
  hero.allegiances.forEach((a, i) => {
    if (!has(`allegiance${i + 1}`)) return;
    out.values[`allegiance${i + 1}`] = side(a, ["Ally", "Enemy"]);
    out.values[`allegiance${i + 1}Rating`] = String(a.rating);
  });
  // the gear box is one run of words: a semicolon parts its items
  out.values.gear = hero.gear.map((g) => oneLine(g)).join("; ");
  out.values.spheres = hero.spheres.map(oneLine).join("\n");
  const rest = {
    best: best.filter((_, i) => !has(`best${i + 1}`)),
    allegiances: hero.allegiances.filter((_, i) => !has(`allegiance${i + 1}`)).map((a) => `${side(a, ["Ally", "Enemy"])} ${a.rating}`),
    owed: hero.owed.map((a) => `${side(a, ["Favor", "Grudge"])} ${a.rating}`),
    others: hero.others.map((o) => `${oneLine(o.name)} ${o.rating}`),
    languages: hero.languages.map(oneLine),
    changes: hero.changes.map(oneLine),
  };
  for (const [key, list] of Object.entries(rest)) if (list.length) out.more[key] = list.join("\n");
  return out;
}

/**
 * The hero a sheet's values make.
 * @param {Record<string, Value>} values by place, with `more.` and `kept.` before what stood off the sheet
 * @returns {{hero: SheetHero, now: boolean, left: string[]}} now: the sheet shows points spent; left: places with a value the hero has no home for
 */
export function fromSheet(values) {
  const read = Object.fromEntries(Object.entries(values).map(([k, v]) => [k.replace(/^more\.(?=ap$|ancestry$)/u, ""), v]));
  const now = read["kept.points"] === "now";
  const text = (/** @type {string} */ key) => String(read[key] ?? "");
  /** @type {SheetHero} */
  const hero = { said: {}, ranks: {}, others: [], best: BEST.map((key) => oneLine(text(key))).filter(Boolean).concat(linesOf(read["more.best"])), allegiances: [], owed: [], gear: itemsOf(text("gear")), spheres: linesOf(read.spheres), languages: linesOf(read["more.languages"]), changes: linesOf(read["more.changes"]) };
  for (const key of SAID) {
    const v = read[key];
    if (typeof v === "boolean") hero.said[key] = v;
    else if (NUMBERS.includes(key)) {
      const n = Number.parseInt(text(key), 10);
      if (Number.isFinite(n)) hero.said[key] = n;
    } else if (text(key)) hero.said[key] = oneLine(text(key));
  }
  for (const [place, value] of Object.entries(read)) {
    if (!place.startsWith("ability.") || value === null) continue;
    const key = place.slice("ability.".length);
    const rating = Number(value);
    const pool = Number.parseInt(text(`pool.${key}`), 10);
    hero.ranks[key] = { rating, pool: Number.isFinite(pool) ? pool : rating };
  }
  for (const key of TRACKS) {
    if (typeof read[key] !== "number") continue;
    const rating = Number.parseInt(text(`kept.${key}`), 10);
    hero.ranks[key] = { rating: now && Number.isFinite(rating) ? rating : read[key], pool: read[key] };
  }
  const sided = (/** @type {string} */ line, /** @type {RegExp} */ bad) => {
    const { name, rating } = counted(line);
    return { name: name.replace(/^(?:ally|enemy|favor|grudge)\s*:\s*/iu, ""), side: bad.test(name) ? /** @type {const} */ ("against") : /** @type {const} */ ("for"), rating };
  };
  for (const [place, value] of Object.entries(read)) if (/^allegiance\d+$/u.test(place) && value !== null) hero.allegiances.push(sided(`${oneLine(String(value))} ${Number(read[`${place}Rating`] ?? 0)}`, /^enemy\s*:/iu));
  hero.allegiances.push(...linesOf(read["more.allegiances"]).map((l) => sided(l, /^enemy:/iu)));
  hero.owed = linesOf(read["more.owed"]).map((l) => sided(l, /^grudge:/iu));
  hero.others = linesOf(read["more.others"]).map(counted);
  return { hero, now, left: text("ancestryRating") && text("ancestryRating") !== "0" ? ["ancestryRating"] : [] };
}

/** @typedef {{key: string, was: unknown, now: unknown}} Change key: `said.name`, `ranks.charm`, `gear` and so on; was: undefined for a new line; now: undefined for a line the sheet has not */

/** What makes two typed names one: letters alone, whatever the case. */
const same = (/** @type {string} */ s) => s.toLowerCase().replace(/\s+/gu, " ").trim();

/**
 * What a sheet says that the hero does not, and the lines only the hero has.
 * @param {SheetHero} has the hero
 * @param {SheetHero} says the sheet
 * @param {boolean} [now] whether the sheet's points are the hero's as they stand
 * @returns {Change[]}
 */
export function differences(has, says, now = false) {
  /** @type {Change[]} */
  const out = [];
  // a box the hero has nothing for counts as blank: no tick, 0, no words
  const blank = { boolean: false, number: 0, string: "" };
  for (const [key, value] of Object.entries(says.said)) if ((Object.hasOwn(has.said, key) ? has.said[key] : blank[/** @type {keyof typeof blank} */ (typeof value)]) !== value) out.push({ key: `said.${key}`, was: has.said[key], now: value });
  for (const [key, points] of Object.entries(says.ranks)) {
    const mine = has.ranks[key] ?? { rating: 0, pool: 0 };
    if (mine.rating !== points.rating) out.push({ key: `ranks.${key}`, was: mine.rating, now: points.rating });
    if (now && mine.pool !== points.pool) out.push({ key: `pools.${key}`, was: mine.pool, now: points.pool });
  }
  for (const list of LINES) {
    const [mine, theirs] = [has[list], says[list]].map((l) => new Set(l.map(same)));
    out.push(...says[list].filter((l) => !mine.has(same(l))).map((l) => ({ key: list, was: undefined, now: l })));
    out.push(...has[list].filter((l) => !theirs.has(same(l))).map((l) => ({ key: list, was: l, now: undefined })));
  }
  for (const list of /** @type {const} */ (["allegiances", "owed", "others"])) {
    const id = (/** @type {{name: string, side?: string}} */ e) => `${e.side ?? ""} ${same(e.name)}`;
    const mine = new Map(has[list].map((e) => /** @type {const} */ ([id(e), e])));
    const theirs = new Set(says[list].map(id));
    for (const e of says[list]) if (mine.get(id(e))?.rating !== e.rating) out.push({ key: list, was: mine.get(id(e)), now: e });
    out.push(...has[list].filter((e) => !theirs.has(id(e))).map((e) => ({ key: list, was: e, now: undefined })));
  }
  return out;
}
