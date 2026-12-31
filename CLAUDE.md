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

Never built (owner, 2026-12-25): a Discord bridge, generators beyond roll tables.

## Screens

Before any mockup or change to a sheet, card, window or style, read
[docs/guides/style-guide.md](docs/guides/style-guide.md) and build from the
shared parts it lists. It is the only style guide; a new rule goes there.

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
- An update keeps every world made since 2026.12.25 whole, with nothing to import
  again (owner, 2026-12-25): never drop or rename what a world stores
  (`tests/conventions/world.test.mjs`).
- One lang file per subsystem under `lang/en/`; Foundry merges every file a
  package lists for a language.
- Write JSON with node or the editor, never PowerShell.
- One build session per worktree; parallel work goes on its own branch.

## Budgets

- Docs under `docs/`: 1,000 lines in all, not counting pictures and the guide
  steps a Playwright test walks. When hit, delete finished material.
- One plan file per open feature, deleted when it lands.
- Changelog as fragments in `changelog.d/`, one per change.
- A fault known or suspected goes in `before-release.d/` at once; a tag waits for it.

## Checks

`npm run check` runs static analysis, the convention tests and the unit tests;
the pre-commit hook runs it on the staged files alone. A rule a machine can check goes in
`tests/conventions/`. `npm run smoke` presses every button of every window as
the GM and as a player, and passes only on two clean consoles (owner, 2026-12-29).
It, `npm run integration` and `npm run e2e` run the Playwright specs against the server `tools/e2e/env.mjs` reads from the environment;
server names and seats never go in the repo. A piece of work runs the live tests
`npm run live-for` names; the whole live suite runs once a release, on the final
build.

Work that adds or changes something people see or do also gets an antagonist, a
fresh agent that sees the ask, the book pages and the windows, never the code or
the tests. Each real flaw it finds is a failing test before it is a fix
([docs/DEVELOPMENT.md](docs/DEVELOPMENT.md)).

## Agent skills

For Matt Pocock's engineering skills (`mattpocock-skills`).

- Issue tracker: markdown files in the project's shared folder, never GitHub
  issues. See [.claude/skills-config/issue-tracker.md](.claude/skills-config/issue-tracker.md).
- Triage labels: the five defaults, as a ticket's status. See
  [.claude/skills-config/triage-labels.md](.claude/skills-config/triage-labels.md).
- Domain docs: single-context. See [.claude/skills-config/domain.md](.claude/skills-config/domain.md).
