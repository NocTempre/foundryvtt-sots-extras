# sots-extras

## Goal

A Foundry VTT 14 module that makes Swords of the Serpentine playable on the
GUMSHOE system (`investigator`), with the least code of our own:

1. Features live at the lowest level feasible: Foundry, then the GUMSHOE
   system's own extension points (presets, themes, documents, pools), then
   this module. No upstream work and no patches to the system: the game's
   rules run in the module, from its own sheets (owner, 2026-12-17).
2. One module, subsystems inside it. The importer is a subsystem, never a
   second module.
3. Mechanics ship as code; book content comes from the user's own PDF or is
   typed by hand ([docs/IP.md](docs/IP.md)). Losing Face is the baseline
   import; every other source is optional and combinable.

Milestones are in [README.md](README.md). Not before Losing Face has been played
on the module: a Discord bridge, generators beyond roll tables.

## Rules

- A recurring mistake gets a gate or a fix, never a longer note.
- No core or system patches. One owner per wrapped method.
- Tables follow [docs/TABLES.md](docs/TABLES.md): schema first, stored values
  at rest, one keeper.
- A clean console (no warnings, no errors) is part of every pass. Offline
  green proves nothing about a Foundry surface; a Playwright spec against a
  live world does.
- Unit tests cover pure math only (`node:test`, no mocked Foundry globals). A
  check written to prove one change is run and deleted.
- One lang file per subsystem under `lang/en/`; Foundry merges every file a
  package lists for a language.
- Write JSON with node or the editor, never PowerShell.
- One build session per worktree; parallel work goes on its own branch.

## Budgets

- Docs under `docs/`: 1,000 lines in all. When hit, delete finished material.
- One plan file per open feature, deleted when it lands.
- Changelog as fragments in `changelog.d/`, one per change.

## Checks

`npm run check` runs ESLint, the type check, Stylelint, the validator and the
unit tests. The pre-commit hook runs it. `npm run e2e` runs the Playwright
specs against the server `tools/e2e/env.mjs` reads from the environment;
server names and seats never go in the repo.
