/**
 * The designer's sums, pure: an origin as the window edits it and back again,
 * how it stands by the rules for making one, and the pieces the others lend.
 */

/** @typedef {"always"|"spend"|"gear"|"ally"|"swap"} PieceKind */
/** @typedef {{is: PieceKind, text: string, cost: number|null, abilities: string[], from: string}} Piece */
/** @typedef {{link: string, stands: string}} Grant */
/** @typedef {"profession"|"ancestry"} OriginKind */
/**
 * @typedef {object} Draft an origin while it is worked on
 * @property {string} name what it is called
 * @property {OriginKind} kind which of the two it is
 * @property {{link: string, name: string, stands: string}|null} own the ability an Ancestry has of its own
 * @property {Grant[]} grants the abilities it opens besides
 * @property {string[]} forbidden the abilities its heroes may not have
 * @property {string[]} attacks its natural weapons
 * @property {string[]} factions the journals of its allegiances
 * @property {string[]} social the Social abilities that suit it
 * @property {Piece[]} pieces what it brings, in words
 * @property {number} armor its natural Armor
 * @property {number} lifestyle the least Lifestyle it lives at
 * @property {string} note what else to know
 * @property {string} ref the page that describes it
 */
/** @typedef {{is: PieceKind|"social"|"attack"|"faction"|"forbid", text: string, cost: number|null, abilities: string[], from: string}} Offer a piece an example lends; what is no piece in words names its links in `abilities` */

/**
 * @param {string} name
 * @param {any} system an origin item's
 * @param {(link: string) => boolean} isPrinted whether a link is a printed ability's key
 * @param {(link: string) => string} nameOf
 * @returns {Draft}
 */
export function draftOf(name, system, isPrinted, nameOf) {
  const grants = system.abilities.map((/** @type {string} */ link, /** @type {number} */ i) => ({ link, stands: String(system.stands?.[i] ?? "") }));
  const at = system.kind === "ancestry" ? grants.findIndex((/** @type {Grant} */ g) => !isPrinted(g.link)) : -1;
  const [own] = at < 0 ? [] : grants.splice(at, 1);
  return {
    name,
    kind: system.kind,
    own: system.kind === "ancestry" ? { link: own?.link ?? "", name: own ? nameOf(own.link) : "", stands: own?.stands ?? "" } : null,
    grants,
    forbidden: [...system.forbidden],
    attacks: [...system.attacks],
    factions: [...system.factions],
    social: [...(system.social ?? [])],
    pieces: (system.pieces ?? []).map((/** @type {any} */ p) => ({ is: p.is, text: p.text, cost: p.cost, abilities: [...p.abilities], from: p.from ?? "" })),
    armor: system.armor,
    lifestyle: system.lifestyle,
    note: system.note,
    ref: system.ref,
  };
}

/** What an origin item stores of a draft; an Ancestry's own ability stands first, once it has an item, and a swap waits for both its abilities. */
export function systemOf(/** @type {Draft} */ draft) {
  const all = [...(draft.own?.link ? [draft.own] : []), ...draft.grants.filter((g) => g.link)];
  const { kind, forbidden, attacks, factions, social, armor, lifestyle, note, ref } = draft;
  return { kind, abilities: all.map((g) => g.link), stands: all.map((g) => g.stands), forbidden, attacks, factions, social, pieces: draft.pieces.map((p) => ({ ...p, abilities: p.abilities.every(Boolean) ? p.abilities : [] })), armor, lifestyle, note, ref };
}

/**
 * Another origin's draft under this one's name: its own ability is made anew.
 * @param {Draft} draft
 * @param {Draft} example
 * @param {string} uuid the example's
 * @returns {Draft}
 */
export const startedFrom = (draft, example, uuid) => ({ ...example, name: draft.name, own: example.own && { link: "", name: "", stands: example.own.stands }, pieces: example.pieces.map((p) => ({ ...p, from: p.from || uuid })) });

/** @typedef {{key: string, state: "ok"|"bad"|"ask"|"open", n?: number, groups?: number}} Check state: kept, not kept, a question for the table, or nothing to say yet */

/**
 * How a draft stands by the rules for making one. They advise: nothing is refused for them.
 * @param {Draft} draft
 * @param {{abilities?: number|null, least?: number|null, best?: number|null}} rules how many abilities it opens, and how many printed groups they come from; blank while not imported
 * @param {(link: string) => string} groupOf the group an ability is printed in
 * @returns {Check[]}
 */
export function checksOf(draft, rules, groupOf) {
  const links = draft.grants.map((g) => g.link).filter(Boolean);
  const n = links.length;
  // Social abilities are anyone's, and come from no profession
  const groups = new Set(links.map(groupOf).filter((g) => g && g !== "Social")).size;
  const kept = (/** @type {number|null|undefined} */ want, /** @type {boolean} */ is) => {
    // no number to go by until the article is imported
    if (!want) return "open";
    return is ? "ok" : "bad";
  };
  if (draft.kind === "profession") {
    return [
      { key: "Four", state: kept(rules.abilities, n === rules.abilities), n, groups },
      { key: "Bonus", state: "ok" },
      { key: "One", state: "ok" },
      { key: "NoOwn", state: "ok" },
    ];
  }
  return [
    { key: "Own", state: "ok" },
    { key: "Printed", state: kept(rules.abilities && rules.least, n === Number(rules.abilities) - 1 && groups >= Number(rules.least)), n, groups },
    { key: "Bonus", state: "ok" },
    { key: "OneAncestry", state: "ok" },
    { key: "Fits", state: "ask" },
    { key: "Allegiances", state: draft.factions.length || draft.pieces.some((p) => p.is === "ally") ? "ok" : "open" },
  ];
}

/**
 * What an example lends, piece by piece; one it borrowed itself is lent by its first home alone.
 * @param {{uuid: string, system: any}} example
 * @returns {Offer[]}
 */
export function offersOf({ uuid, system }) {
  const linked = (/** @type {Offer["is"]} */ is, /** @type {string[]|undefined} */ links) => (links ?? []).map((link) => ({ is, text: "", cost: 0, abilities: [link], from: uuid }));
  return [
    ...(system.pieces ?? []).filter((/** @type {Piece} */ p) => p.text && !p.from).map((/** @type {Piece} */ p) => ({ is: p.is, text: p.text, cost: p.cost, abilities: [...p.abilities], from: uuid })),
    ...(system.social?.length ? [{ is: /** @type {const} */ ("social"), text: "", cost: 0, abilities: [...system.social], from: uuid }] : []),
    ...linked("attack", system.attacks),
    ...linked("forbid", system.forbidden),
    ...linked("faction", system.factions),
  ];
}

/** The list of a draft that keeps what an offer names. */
const LIST = /** @type {Partial<Record<Offer["is"], "social"|"attacks"|"forbidden"|"factions">>} */ ({ social: "social", attack: "attacks", forbid: "forbidden", faction: "factions" });

/** Whether a draft has what an offer brings. */
export function holds(/** @type {Draft} */ draft, /** @type {Offer} */ offer) {
  const list = LIST[offer.is];
  if (list) return offer.abilities.every((link) => draft[list].includes(link));
  if (offer.is === "swap") return draft.grants.some((g) => g.link === offer.abilities[1]) && !draft.grants.some((g) => g.link === offer.abilities[0]);
  return draft.pieces.some((p) => p.is === offer.is && p.text === offer.text);
}

/** Whether an offer can join a draft: a swap needs the ability it gives up. */
export const fits = (/** @type {Draft} */ draft, /** @type {Offer} */ offer) => offer.is !== "swap" || draft.grants.some((g) => g.link === offer.abilities[0]);

/**
 * A draft with what an offer brings, or without it where it has it.
 * @param {Draft} draft
 * @param {Offer} offer
 * @returns {Draft}
 */
export function toggled(draft, offer) {
  const had = holds(draft, offer);
  const list = LIST[offer.is];
  if (list) {
    const rest = draft[list].filter((link) => !offer.abilities.includes(link));
    return { ...draft, [list]: had ? rest : [...rest, ...offer.abilities] };
  }
  if (offer.is === "swap") {
    const [gone, taken] = had ? [offer.abilities[1], offer.abilities[0]] : offer.abilities;
    if (draft.grants.some((g) => g.link === taken)) return draft;
    return { ...draft, grants: draft.grants.map((g) => (g.link === gone ? { link: taken, stands: "" } : g)) };
  }
  const { text, cost, abilities, from } = offer;
  const is = /** @type {PieceKind} */ (offer.is);
  return { ...draft, pieces: had ? draft.pieces.filter((p) => p.is !== is || p.text !== text) : [...draft.pieces, { is, text, cost, abilities, from }] };
}
