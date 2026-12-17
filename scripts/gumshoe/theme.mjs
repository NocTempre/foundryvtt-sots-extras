/**
 * The Swords of the Serpentine look for GUMSHOE sheets, as a ThemeV2 for
 * CONFIG.Investigator.installTheme: plain data, built here and nowhere else.
 *
 * Taken from the books' design language, drawn in CSS of our own (no book
 * art ships): Eversink at night behind a character, marble pages for the
 * content, slate banners with pointed ends for tabs and headings, an uncial
 * name lit like the cover's title. Body and labels are a Garamond, as in the
 * books.
 *
 * Book art is used only from the user's own import: `art` is an image path
 * (the module's `themeArt` setting), shown behind a character's sheet under
 * the night wash. Without one, the night is a gradient.
 */

export const THEME_ID = "sotsExtrasTheme";

/** The palette, named for what it is in the books. */
export const INK = {
  night: "#18203f",
  dusk: "#2c2450",
  slate: "#232a36",
  rule: "#7c818b",
  marble: "#e9e8e4",
  vein: "#d6d4cd",
  lantern: "#e9a03b",
  serpent: "#8c2d25",
  text: "#22252b",
  cream: "#efe9dc",
};

const UNCIAL = "'Uncial Antiqua', 'EB Garamond', serif";

/** A banner's pointed ends, like the books' bracketed subhead banners. */
const pointedEnds = "polygon(0.55em 0, calc(100% - 0.55em) 0, 100% 50%, calc(100% - 0.55em) 100%, 0.55em 100%, 0 50%)";

/** A marble page: a pale ground with soft veins of a darker grey. */
const marble = {
  backgroundColor: INK.marble,
  backgroundImage: [
    `radial-gradient(ellipse 60% 40% at 15% 20%, ${INK.vein}99, transparent 70%)`,
    `radial-gradient(ellipse 50% 70% at 85% 75%, ${INK.vein}80, transparent 70%)`,
    `linear-gradient(115deg, transparent 40%, ${INK.vein}55 48%, transparent 56%)`,
  ].join(", "),
};

/** The night over Eversink: indigo above, a lantern glow along the rooftops. */
const nightWash = (alpha = "") =>
  [
    `radial-gradient(ellipse 120% 35% at 50% 105%, ${INK.lantern}${alpha ? "40" : "55"}, transparent 70%)`,
    `linear-gradient(180deg, ${INK.night}${alpha}, ${INK.dusk}${alpha})`,
  ].join(", ");

/**
 * @param {string} path an image path or URL
 * @returns {string} a CSS url() for it
 */
const cssUrl = (path) => `url("${path.replaceAll("\\", "/").replaceAll("\"", "%22")}")`;

/**
 * @param {{art?: string}} [options] `art`: an image from the user's import, for the backdrop
 * @returns {object} the theme, as ThemeV2 data
 */
export function sotsTheme({ art = "" } = {}) {
  const night = art
    ? {
        backgroundColor: INK.night,
        backgroundImage: `${nightWash("b3")}, ${cssUrl(art)}`,
        backgroundSize: "cover",
        backgroundPosition: "center 40%",
      }
    : { backgroundColor: INK.night, backgroundImage: nightWash() };

  return {
    schemaVersion: "v2",
    displayName: "Swords of the Serpentine (sots-extras)",
    layout: "full-frame",
    palette: {
      polarity: "light",
      wallpaper: INK.marble,
      surface: `${INK.marble}f0`,
      surfaceNested: "#dedcd5",
      surfaceSolid: INK.marble,
      surfaceNestedSolid: "#dedcd5",
      control: "#d2d0c8",
      text: INK.text,
      accent: INK.serpent,
      onAccent: "#fff",
      line: INK.rule,
      // a deeper lantern, so the focus ring reads on marble (3:1 or better)
      feedback: "#b0650a",
      danger: "#b3261e",
      warning: "#8a5a00",
      success: "#2f6b3a",
      info: "#2b5a9a",
      radius: "0.15em",
    },
    fonts: {
      baseSize: "16px",
      body: { family: "'EB Garamond', serif", scale: 1.1, lineHeight: "1.3" },
      display: { family: "'EB Garamond', serif", weight: 600 },
    },
    catalogue: {
      sheetRoot: {
        variants: {
          sheet: {
            // only regions, tabs, the portrait and the logo sit on it
            character: night,
            // text sits on these, so they are the page itself
            item: marble,
            freeform: marble,
          },
        },
      },
      appFrame: {
        base: { root: { boxShadow: `0 0 0 1px ${INK.slate}, 0 0.4em 1.2em #0009` } },
        compoundVariants: [
          // the strip runs over the page on the other kinds: slate ink on marble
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
      // the cover's title: uncial, lantern-lit, on the night
      logo: {
        base: {
          text: { fontFamily: UNCIAL, fontWeight: 400, fontVariantCaps: "normal", textTransform: "none" },
          front_wrapper: { color: INK.lantern },
          rear: { textShadow: "0 0.04em 0 #5b2a0c, 0 0 0.35em #000c" },
          front_sub: { fontFamily: "'EB Garamond', serif", fontStyle: "italic", color: INK.cream },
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
          selected: { tab: { background: INK.marble, color: INK.serpent } },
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
    },
  };
}
