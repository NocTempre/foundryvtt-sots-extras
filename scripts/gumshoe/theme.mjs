/**
 * The Swords of the Serpentine look for GUMSHOE sheets, as a ThemeV2 for
 * CONFIG.Investigator.installTheme: plain data, built here and nowhere else.
 *
 * Taken from the books' design language, drawn in CSS of our own (no book
 * art ships): a night city behind a character, flat pale pages for the
 * content, slate banners with pointed ends for tabs and headings, a
 * name lit like the cover's title. The faces are the books' uncial and Garamond,
 * or Foundry's own font where a user picks it (scripts/fonts.mjs).
 *
 * Book art is used only from the user's own import: `art` is an image path
 * (the `themeArt` setting, picked in the Style window), shown behind a character's sheet under
 * the night wash. Without one, the night is a gradient.
 */

export const THEME_ID = "sotsExtrasTheme";

/**
 * The theme's colours, each the module's own for the same thing, so the
 * system's sheets follow the Style window too.
 * @param {(key: string) => string} color a palette row's or the page's colour, by its key
 */
const inkOf = (color) => ({
  night: color("night"),
  dusk: color("night-soft"),
  slate: color("bar"),
  rule: color("quiet"),
  page: color("paper"),
  deep: color("paper-deep"),
  lantern: color("title"),
  serpent: color("ink"),
  text: color("text"),
  cream: color("cream"),
  focus: color("focus"),
  danger: color("health"),
  good: color("good"),
  link: color("link"),
});

/** The module's two faces (scripts/fonts.mjs): the books', or Foundry's font where the user picks it. */
const DISPLAY = "var(--sots-extras-display)";
const TEXT = "var(--sots-extras-serif)";

/** A banner's pointed ends, like the books' bracketed subhead banners. */
const pointedEnds = "polygon(0.55em 0, calc(100% - 0.55em) 0, 100% 50%, calc(100% - 0.55em) 100%, 0.55em 100%, 0 50%)";

/**
 * @param {string} path an image path or URL
 * @returns {string} a CSS url() for it
 */
const cssUrl = (path) => `url("${path.replaceAll("\\", "/").replaceAll("\"", "%22")}")`;

/** @typedef {ReturnType<typeof inkOf>} Ink */

/** The night behind a character: over the city, or over the user's own picture. */
function nightOf(/** @type {Ink} */ INK, /** @type {string} */ art) {
  /** A night over the city: dark above, a lantern glow along the rooftops. */
  const nightWash = (alpha = "") =>
    [
      `radial-gradient(ellipse 120% 35% at 50% 105%, ${INK.lantern}${alpha ? "40" : "55"}, transparent 70%)`,
      `linear-gradient(180deg, ${INK.night}${alpha}, ${INK.dusk}${alpha})`,
    ].join(", ");
  return art
    ? {
        backgroundColor: INK.night,
        backgroundImage: `${nightWash("b3")}, ${cssUrl(art)}`,
        backgroundSize: "cover",
        backgroundPosition: "center 40%",
      }
    : { backgroundColor: INK.night, backgroundImage: nightWash() };
}

const paletteOf = (/** @type {Ink} */ INK) => ({
  polarity: "light",
  wallpaper: INK.page,
  surface: `${INK.page}f0`,
  surfaceNested: INK.deep,
  surfaceSolid: INK.page,
  surfaceNestedSolid: INK.deep,
  control: INK.deep,
  text: INK.text,
  accent: INK.serpent,
  onAccent: INK.cream,
  line: INK.rule,
  feedback: INK.focus,
  danger: INK.danger,
  warning: INK.focus,
  success: INK.good,
  info: INK.link,
  radius: "0.15em",
});

/** The sheets' own ground and frame. */
function groundOf(/** @type {Ink} */ INK, /** @type {string} */ art) {
  /** A page: one flat pale colour. The books' stone texture is art, so it arrives only by import. */
  const page = { backgroundColor: INK.page, backgroundImage: "none" };
  return {
    sheetRoot: {
      variants: {
        sheet: {
          // only regions, tabs, the portrait and the logo sit on it
          character: nightOf(INK, art),
          // text sits on these, so they are the page itself
          item: page,
          freeform: page,
        },
      },
    },
    appFrame: {
      base: { root: { boxShadow: `0 0 0 1px ${INK.slate}, 0 0.4em 1.2em #0009` } },
      compoundVariants: [
        // the strip runs over the page on the other kinds: slate ink on the page
        ...["item", "freeform"].map((sheet) => ({
          layout: "full-frame",
          sheet,
          css: { header: { "--inv-titlebar-ink": INK.slate } },
        })),
        {
          layout: "full-frame",
          sheet: "character",
          css: { header: { "--inv-titlebar-ink": INK.cream } },
        },
      ],
    },
  };
}

/** What stands on it: the title, the portrait, the tabs and the headings. */
const partsOf = (/** @type {Ink} */ INK) => ({
  // the cover's title: uncial, lantern-lit, on the night
  logo: {
    base: {
      text: { fontFamily: DISPLAY, fontWeight: 400, fontVariantCaps: "normal", textTransform: "none" },
      front_wrapper: { color: INK.lantern },
      rear: { textShadow: `0 0.04em 0 ${INK.serpent}, 0 0 0.35em #000c` },
      front_sub: { fontFamily: TEXT, fontStyle: "italic", color: INK.cream },
      rear_sub: { textShadow: "0 0 0.4em #000" },
    },
  },
  portrait: {
    base: { boxShadow: `0 0 0 3px ${INK.slate}, 0 0 0 4px ${INK.rule}, 0 0.3em 0.8em #0008` },
  },
  // slate banners with pointed ends; the selected one turns to the page
  // it opens, in the accent's ink
  tabs: {
    base: {
      tab: {
        background: INK.slate,
        color: INK.cream,
        clipPath: pointedEnds,
        paddingInline: "0.9em",
      },
    },
    states: {
      selected: { tab: { background: INK.page, color: INK.serpent } },
      hoverFeedback: { tab: { boxShadow: "none", color: INK.lantern } },
    },
  },
  // the books' section bars: slate, a light face, a grey rule beneath
  sectionHeading: {
    variants: {
      centered: {
        true: {
          background: INK.slate,
          color: INK.cream,
          borderBottom: `3px solid ${INK.rule}`,
          paddingBlock: "0.15em",
          backgroundImage: "none",
        },
      },
    },
    base: { borderBottomWidth: "2px", borderBottomColor: INK.slate },
  },
});

/**
 * @param {{art?: string, color: (key: string) => string}} options `art`: an image from the user's import, for the backdrop; `color`: a colour of the world's style, by its key
 * @returns {object} the theme, as ThemeV2 data
 */
export function sotsTheme({ art = "", color }) {
  const INK = inkOf(color);
  return {
    schemaVersion: "v2",
    displayName: "Swords of the Serpentine (sots-extras)",
    layout: "full-frame",
    palette: paletteOf(INK),
    fonts: {
      baseSize: "16px",
      body: { family: TEXT, scale: 1.1, lineHeight: "1.3" },
      display: { family: TEXT, weight: 600 },
    },
    catalogue: { ...groundOf(INK, art), ...partsOf(INK) },
  };
}
