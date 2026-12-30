/**
 * The optional rules: which there are, where each comes from, and whether the
 * GM has it on. What they change in play is in options.mjs.
 */
import { MODULE_ID } from "../sheet/pack.mjs";

/** @typedef {"maneuverTest"|"pointsAfter"|"mooksGuard"|"noMelee"|"lowMagic"|"firearms"|"ancestries"|"sanctum"|"moreDice"|"ownProfessions"|"divineMagic"|"noSorcery"|"sightSpheres"|"dangerSense"|"otherTalents"|"bestReroll"|"raiseLowest"|"noBandTest"|"healSame"|"moreTokens"|"roadWealth"|"rareGoods"} Option */
/** @typedef {{key: string, book: string, article?: string, options: Option[]}} From where rules come from: the book or the site an import is noted under, and the article there */

/** Every optional rule, under the book or the online article that brings it. */
export const FROM = /** @type {From[]} */ ([
  { key: "core", book: "core", options: ["maneuverTest", "pointsAfter", "mooksGuard", "noMelee", "lowMagic", "firearms"] },
  { key: "ancestries", book: "web-pelgrane", article: "article29", options: ["ancestries"] },
  { key: "sanctum", book: "web-pelgrane", article: "article30", options: ["sanctum"] },
  { key: "bigger", book: "web-pelgrane", article: "article32", options: ["moreDice"] },
  { key: "fantasy", book: "web-pelgrane", article: "article31", options: ["ownProfessions", "divineMagic", "noSorcery", "sightSpheres", "dangerSense", "otherTalents", "bestReroll", "raiseLowest", "noBandTest", "healSame", "moreTokens", "roadWealth", "rareGoods"] },
]);
/**
 * The journal an article came in as.
 * @param {From} from
 */
export const journalOf = ({ book, article }) => (article ? game.journal?.find((/** @type {any} */ j) => j.getFlag(MODULE_ID, "import")?.id === `${book}.${article}`) : null);
/** Called with a switch's key once it is turned, on every seat. */
export const OPTION_HOOK = `${MODULE_ID}.option`;

/** Whether the GM has turned an optional rule on. */
export const optionOn = (/** @type {Option} */ key) => Boolean(game.settings?.get(MODULE_ID, /** @type {any} */ (key)));
