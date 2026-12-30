# The user guide's site

Published to GitHub Pages from `docs/guides/` and the README. Nothing is
written twice: `tools/site.mjs` stages copies here, which git ignores.

- **Write a guide** in `docs/guides/<name>.md`: a `#` title, an opening
  paragraph, and numbered steps in the forms of `tools/e2e/guide-steps.mjs`.
  Name it in the sidebar of `astro.config.ts`.
- **Walk it**: each section with steps gets a test in
  `tools/e2e/guides/`. A step the module no longer answers fails
  as `REWRITE <guide>#<section> step <n>`: rewrite the guide, unless the module
  is what broke. `npm run walk` here runs them all, against the server and seats
  `tools/e2e/seat.mjs` reads from the environment, with nobody else on that world:
  the module's settings are emptied for the walk and put back after. A run that
  was stopped partway leaves its Example scene, and the next walk puts the
  settings back from it first. Only the choice of what to put back is tested
  (`tests/guides.test.mjs`): no run has yet been stopped on a live world.
- **The import walk** (`import.spec.mjs`) needs `SOTS_PDF_LF`, the path of your own
  PDF, and a world without that book; otherwise it is skipped. It takes no pictures.
- **Take its pictures** by running that spec with `E2E_SHOTS=1`. A picture
  indented under a step is the window as the step leaves it, saved in
  `docs/guides/shots/`. The walk starts with no import, and refuses a picture
  that shows a world's image or one of the books' names ([IP](../docs/IP.md)).
- **Look at the site**: `npm ci` here once and in the repo’s own folder, then `npm run draft`. `npm run build`
  fails while a picture is missing.
- **The Reference pages** (Settings, Compendia, Module map, API) are read from
  `scripts/`, `lang/`, `module.json` and `packs/_source` by `tools/reference/`,
  and never written by hand. What it can't follow fails the build.
