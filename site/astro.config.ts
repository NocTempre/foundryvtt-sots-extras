import { defineConfig } from "astro/config";
import starlight from "@astrojs/starlight";
import mermaid from "astro-mermaid";

const REPO = "https://github.com/NocTempre/foundryvtt-sots-extras";

// The module map's boxes, arrows and words in the site's own colours (src/styles/site.css), light and dark.
const DRAWING = `
  .node rect.label-container { fill: var(--sots-box) !important; stroke: var(--sots-accent) !important; filter: none !important; }
  .cluster rect { fill: var(--sots-page-deep) !important; stroke: var(--sots-line) !important; filter: none !important; }
  .nodeLabel, .cluster-label, .cluster-label span { color: var(--sots-words); }
  .edgePath .path, .flowchart-link { stroke: var(--sots-quiet); }
  .marker, .marker path { fill: var(--sots-quiet); stroke: var(--sots-quiet); }
`;

// A project page: everything is served under the repo's name.
export default defineConfig({
  site: "https://noctempre.github.io",
  base: "/foundryvtt-sots-extras",
  trailingSlash: "always",
  integrations: [
    // draws the module map in the reader's browser; before Starlight, or its drawings are shown as code
    mermaid({ enableLog: false, mermaidConfig: { themeCSS: DRAWING, themeVariables: { fontFamily: "var(--sots-extras-serif)" } } }),
    starlight({
      title: "Swords of the Serpentine: Extras",
      description: "The user guide to Swords of the Serpentine: Extras, an unofficial Foundry VTT module on the GUMSHOE system.",
      logo: { src: "./src/assets/mark.svg", alt: "" },
      favicon: "/favicon.svg",
      social: [
        { icon: "github", label: "GitHub", href: REPO },
        { icon: "patreon", label: "Support on Patreon", href: "https://www.patreon.com/cw/NocTempre" },
      ],
      customCss: ["./src/styles/module/fonts.css", "./src/styles/module/colours.css", "./src/styles/site.css"],
      // the groups and their order are those of the acks-extras site
      sidebar: [
        {
          label: "Start here",
          items: [
            { label: "What this is", slug: "start/what-this-is" },
            { label: "Install", slug: "start/install" },
            { label: "Where to get the books", slug: "start/buying" },
          ],
        },
        { label: "Feature gallery", link: "/gallery/" },
        {
          label: "At the table",
          items: [
            { label: "Making a hero", slug: "guides/making-a-hero" },
            { label: "Running an adventure", slug: "guides/running-an-adventure" },
            { label: "Fights", slug: "guides/fights" },
            { label: "Contests and chases", slug: "guides/contests" },
            { label: "Injury and healing", slug: "guides/injury" },
            { label: "Sorcery and Corruption", slug: "guides/sorcery" },
            { label: "Rest and time between adventures", slug: "guides/between-adventures" },
          ],
        },
        {
          // one entry for each file in docs/guides: tools/site.mjs fails the build on a mismatch
          label: "Guides",
          items: [
            { label: "Importing from your books", slug: "guides/importer" },
            { label: "Scenes", slug: "guides/scenes" },
            { label: "Clues", slug: "guides/clues" },
            { label: "Hero sheets", slug: "guides/hero-sheets" },
            { label: "Official character sheets", slug: "guides/official-sheets" },
            { label: "Rolls", slug: "guides/rolls" },
            { label: "Buying effects", slug: "guides/buying-effects" },
            { label: "The party", slug: "guides/party" },
            { label: "Rules values", slug: "guides/rules-values" },
            { label: "Quick references", slug: "guides/quick-references" },
            { label: "Professions and Ancestries", slug: "guides/origins" },
            { label: "The Style window", slug: "guides/style-window" },
            { label: "Fonts", slug: "guides/fonts" },
          ],
        },
        {
          // written from the code by tools/reference
          label: "Reference",
          items: [
            { label: "Settings", slug: "reference/settings" },
            { label: "Compendia", slug: "reference/compendia" },
            { label: "Module map", slug: "reference/architecture" },
            { label: "API", slug: "reference/api" },
          ],
        },
        { label: "For contributors", items: [{ label: "Style guide", slug: "guides/style-guide" }] },
      ],
    }),
  ],
});
